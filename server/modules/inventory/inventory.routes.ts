import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../core/errors';
import { clientAuditContext, roundMoney, shortCode, todayIsoDate } from '../../core/helpers';
import { sendSuccess } from '../../core/response';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountTypes, requireAnyPermission } from '../../middleware/authorize';
import { requireCompanyTenant } from '../../middleware/tenantScope';
import { validateRequest } from '../../middleware/validate';
import { getRepositories, getUnitOfWork } from '../../repositories/registry';

export const inventoryRouter = Router();

inventoryRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);

const createMaterialSchema = z.object({
  sku: z.string().trim().min(2).max(60).optional(),
  name: z.string().trim().min(2).max(160),
  category: z.string().trim().min(1).max(80).default('General'),
  specification: z.string().trim().max(300).optional().default('Standard'),
  unit: z.string().trim().min(1).max(40),
  availableQty: z.number().min(0).max(1e10).default(0),
  requiredQty: z.number().min(0).max(1e10).default(0),
  reorderLevel: z.number().min(0).max(1e10).default(10),
  unitEstimate: z.number().min(0).max(1e9).default(0),
  location: z.string().trim().max(160).optional().default('Main Yard'),
  warehouseId: z.string().trim().max(120).optional(),
});

const createMovementSchema = z.object({
  materialId: z.string().trim().min(1).max(120),
  type: z.enum(['receipt', 'issuance', 'transfer', 'consumption']),
  quantity: z.number().positive().max(1e9),
  projectName: z.string().trim().max(160).optional().default('General Stock'),
  fromLocation: z.string().trim().max(160).optional(),
  toLocation: z.string().trim().max(160).optional(),
  date: z.string().trim().min(4).max(30).optional(),
  reference: z.string().trim().max(100).optional(),
});

const createDamagedSchema = z.object({
  materialName: z.string().trim().min(2).max(160),
  sku: z.string().trim().min(1).max(60).optional().default('N/A'),
  quantity: z.number().positive().max(1e9),
  unit: z.string().trim().min(1).max(40),
  warehouseName: z.string().trim().min(1).max(160).optional().default('Main Yard'),
  cause: z.string().trim().min(2).max(500),
  status: z.enum(['quarantined', 'written_off', 'claim_pending']).optional().default('quarantined'),
});

// GET /api/v1/inventory/materials
inventoryRouter.get('/materials', requireAnyPermission('materials.manage_stock', 'warehouse.manage', 'procurement.view'), async (req, res, next) => {
  try {
    const items = await getRepositories().inventory.listMaterials(req.auth!.companyId!);
    sendSuccess(res, items, 'Materials retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/inventory/materials
inventoryRouter.post(
  '/materials',
  requireAnyPermission('materials.manage_stock', 'warehouse.manage'),
  validateRequest({ body: createMaterialSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof createMaterialSchema>;
      const created = await getRepositories().inventory.createMaterial(req.auth!.companyId!, {
        sku: body.sku || shortCode('MAT'),
        name: body.name,
        category: body.category,
        specification: body.specification,
        unit: body.unit,
        availableQty: body.availableQty,
        requiredQty: body.requiredQty,
        reorderLevel: body.reorderLevel,
        unitEstimate: roundMoney(body.unitEstimate),
        location: body.location,
        warehouseId: body.warehouseId,
      });
      sendSuccess(res, created, 'Material added to inventory.', 201);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/inventory/warehouses
inventoryRouter.get('/warehouses', requireAnyPermission('materials.manage_stock', 'warehouse.manage'), async (req, res, next) => {
  try {
    const items = await getRepositories().inventory.listWarehouses(req.auth!.companyId!);
    sendSuccess(res, items, 'Warehouses retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/inventory/movements
inventoryRouter.get('/movements', requireAnyPermission('materials.manage_stock', 'warehouse.manage'), async (req, res, next) => {
  try {
    const items = await getRepositories().inventory.listMovements(req.auth!.companyId!);
    sendSuccess(res, items, 'Stock movements retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/inventory/movements
// Atomic stock update inside UnitOfWork; rejects negative stock on issuance/consumption and emits reorder alert.
inventoryRouter.post(
  '/movements',
  requireAnyPermission('materials.manage_stock', 'warehouse.manage'),
  validateRequest({ body: createMovementSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof createMovementSchema>;
      const companyId = req.auth!.companyId!;

      const outcome = await getUnitOfWork().withTransaction(async (tx) => {
        const material = await tx.inventory.findMaterialById(companyId, body.materialId);
        if (!material) {
          return {
            ok: false as const,
            error: new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Material not found in inventory.' }),
          };
        }

        let newQty = material.availableQty;
        if (body.type === 'receipt') {
          newQty = roundMoney(material.availableQty + body.quantity);
        } else if (body.type === 'issuance' || body.type === 'consumption') {
          if (material.availableQty < body.quantity) {
            return {
              ok: false as const,
              error: new AppError({
                statusCode: 409,
                code: 'CONFLICT',
                message: `Insufficient stock for ${material.name}. Available: ${material.availableQty} ${material.unit}, requested: ${body.quantity} ${material.unit}.`,
              }),
            };
          }
          newQty = roundMoney(material.availableQty - body.quantity);
        }

        const movementDate = body.date || todayIsoDate();
        await tx.inventory.adjustMaterialQty(companyId, material.id, newQty, movementDate);

        const movement = await tx.inventory.createMovement(companyId, {
          materialId: material.id,
          materialName: material.name,
          type: body.type,
          quantity: body.quantity,
          unit: material.unit,
          projectName: body.projectName,
          fromLocation: body.fromLocation,
          toLocation: body.toLocation,
          date: movementDate,
          recordedBy: req.auth!.user.name,
          reference: body.reference || shortCode('MOV'),
        });

        if (newQty <= material.reorderLevel) {
          await tx.notifications.create(companyId, null, {
            title: `Reorder Alert: ${material.name}`,
            message: `${material.name} (${material.sku}) dropped to ${newQty} ${material.unit}, at or below reorder level (${material.reorderLevel}).`,
            category: 'inventory',
            targetRoute: '/app/inventory',
          });
        }

        await tx.audit.record({
          ...clientAuditContext(req),
          module: 'inventory',
          action: 'STOCK_MOVEMENT_RECORDED',
          targetType: 'material',
          targetId: material.id,
          severity: newQty <= material.reorderLevel ? 'warning' : 'info',
          metadata: { type: body.type, quantity: body.quantity, newQty },
        });

        return { ok: true as const, data: movement };
      });

      if (!outcome.ok) throw outcome.error;
      sendSuccess(res, outcome.data, 'Stock movement recorded successfully.', 201);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/inventory/damaged
inventoryRouter.get('/damaged', requireAnyPermission('materials.manage_stock', 'warehouse.manage'), async (req, res, next) => {
  try {
    const items = await getRepositories().inventory.listDamaged(req.auth!.companyId!);
    sendSuccess(res, items, 'Damaged materials retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/inventory/damaged
inventoryRouter.post(
  '/damaged',
  requireAnyPermission('materials.manage_stock', 'warehouse.manage'),
  validateRequest({ body: createDamagedSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof createDamagedSchema>;
      const created = await getRepositories().inventory.createDamaged(req.auth!.companyId!, {
        materialName: body.materialName,
        sku: body.sku,
        quantity: body.quantity,
        unit: body.unit,
        warehouseName: body.warehouseName,
        cause: body.cause,
        reportedDate: todayIsoDate(),
        reportedBy: req.auth!.user.name,
        status: body.status,
      });
      sendSuccess(res, created, 'Damaged material report recorded.', 201);
    } catch (err) {
      next(err);
    }
  }
);
