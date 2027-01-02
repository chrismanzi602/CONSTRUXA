import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../core/errors';
import { assertProjectInScope, clientAuditContext, getProjectScope, roundMoney, shortCode, todayIsoDate } from '../../core/helpers';
import { sendSuccess } from '../../core/response';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountTypes, requireAnyPermission } from '../../middleware/authorize';
import { requireCompanyTenant } from '../../middleware/tenantScope';
import { validateRequest } from '../../middleware/validate';
import { getRepositories, getUnitOfWork } from '../../repositories/registry';
import { recordAuditEvent } from '../audit/audit.service';

export const procurementRouter = Router();
export const suppliersRouter = Router();

const createRequestSchema = z.object({
  projectId: z.string().trim().min(1).max(120),
  materialName: z.string().trim().min(2).max(160),
  specification: z.string().trim().max(500).optional().default('Standard'),
  quantity: z.number().positive().max(1e9),
  unit: z.string().trim().min(1).max(40),
  neededBy: z.string().trim().min(4).max(30).optional(),
  estimatedTotal: z.number().min(0).max(1e12).optional().default(0),
  notes: z.string().trim().max(1000).optional().default(''),
});

const createRfqSchema = z.object({
  requestId: z.string().trim().min(1).max(120),
  dueDate: z.string().trim().min(4).max(30),
  supplierIds: z.array(z.string().trim().min(1)).max(50).optional().default([]),
});

const createQuotationSchema = z.object({
  companyId: z.string().trim().min(1).max(120).optional(),
  requestId: z.string().trim().min(1).max(120),
  supplierId: z.string().trim().min(1).max(120).optional(),
  supplierName: z.string().trim().min(1).max(160).optional(),
  materialName: z.string().trim().min(2).max(160),
  specificationMatch: z.enum(['exact', 'equivalent', 'partial_diff']).optional().default('exact'),
  specNotes: z.string().trim().max(500).optional().default(''),
  quantity: z.number().positive().max(1e9),
  unit: z.string().trim().min(1).max(40),
  unitPrice: z.number().positive().max(1e9),
  deliveryCost: z.number().min(0).max(1e9).optional().default(0),
  deliveryDays: z.number().int().min(0).max(365).optional().default(7),
  availability: z.enum(['in_stock', 'limited', 'backorder']).optional().default('in_stock'),
  validUntil: z.string().trim().min(4).max(30).optional(),
  qualityCertification: z.string().trim().max(200).optional().default('Standard ISO'),
});

const createPoSchema = z.object({
  requestId: z.string().trim().min(1).max(120).optional().default(''),
  projectId: z.string().trim().min(1).max(120),
  supplierId: z.string().trim().min(1).max(120).optional().default(''),
  supplierName: z.string().trim().min(2).max(160),
  materialSummary: z.string().trim().min(2).max(300),
  quantity: z.number().positive().max(1e9),
  unit: z.string().trim().min(1).max(40),
  unitPrice: z.number().positive().max(1e9),
  deliveryCost: z.number().min(0).max(1e9).optional().default(0),
  deliveryLocation: z.string().trim().max(200).optional().default('Site Yard'),
  expectedDelivery: z.string().trim().min(4).max(30).optional(),
});

const updateDeliverySchema = z.object({
  status: z.enum(['draft', 'pending_approval', 'approved', 'dispatched', 'in_transit', 'delivered', 'changes_requested']),
  progress: z.number().min(0).max(100),
});

const addProductSchema = z.object({
  id: z.string().trim().optional(),
  name: z.string().trim().min(2).max(160),
  specification: z.string().trim().max(400).optional().default(''),
  unit: z.string().trim().min(1).max(40),
  indicativePrice: z.number().positive().max(1e9),
  stockStatus: z.enum(['in_stock', 'made_to_order', 'limited']).optional().default('in_stock'),
});

// ========================
// /api/v1/procurement/*
// ========================
procurementRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);

procurementRouter.get('/requests', requireAnyPermission('procurement.view', 'procurement.request_material'), async (req, res, next) => {
  try {
    const items = await getRepositories().procurement.listRequests(req.auth!.companyId!, getProjectScope(req));
    sendSuccess(res, items, 'Material requests retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

procurementRouter.post(
  '/requests',
  requireAnyPermission('procurement.request_material'),
  validateRequest({ body: createRequestSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof createRequestSchema>;
      const companyId = req.auth!.companyId!;
      const project = await assertProjectInScope(companyId, body.projectId, req);

      const created = await getRepositories().procurement.createRequest(companyId, {
        code: shortCode('MRQ'),
        projectId: project.id,
        projectName: project.name,
        requestedBy: req.auth!.user.name,
        materialName: body.materialName,
        specification: body.specification,
        quantity: body.quantity,
        unit: body.unit,
        neededBy: body.neededBy || todayIsoDate(),
        estimatedTotal: roundMoney(body.estimatedTotal),
        stage: 'requested',
        notes: body.notes,
      });

      await recordAuditEvent({
        ...clientAuditContext(req),
        module: 'procurement',
        action: 'MATERIAL_REQUEST_CREATED',
        targetType: 'material_request',
        targetId: created.id,
        severity: 'info',
      });

      sendSuccess(res, created, 'Material request created successfully.', 201);
    } catch (err) {
      next(err);
    }
  }
);

procurementRouter.post(
  '/rfq',
  requireAnyPermission('procurement.manage_rfq'),
  validateRequest({ body: createRfqSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof createRfqSchema>;
      const companyId = req.auth!.companyId!;
      const rfq = await getUnitOfWork().withTransaction(async (tx) => {
        const request = await tx.procurement.findRequestById(companyId, body.requestId);
        if (!request) {
          throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Material request not found.' });
        }
        const created = await tx.procurement.createRfq(companyId, {
          rfqNumber: shortCode('RFQ'),
          requestId: request.id,
          materialName: request.materialName,
          specification: request.specification,
          quantity: request.quantity,
          unit: request.unit,
          dueDate: body.dueDate,
          supplierIds: body.supplierIds,
          status: 'open',
          createdBy: req.auth!.user.name,
        });
        await tx.procurement.updateRequestStage(companyId, request.id, 'rfq_sent');
        return created;
      });
      sendSuccess(res, rfq, 'RFQ issued successfully.', 201);
    } catch (err) {
      next(err);
    }
  }
);

procurementRouter.get('/quotations', requireAnyPermission('procurement.view', 'procurement.manage_rfq'), async (req, res, next) => {
  try {
    const items = await getRepositories().procurement.listQuotations(req.auth!.companyId!);
    sendSuccess(res, items, 'Quotations retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

procurementRouter.get('/purchase-orders', requireAnyPermission('procurement.view', 'procurement.create_po'), async (req, res, next) => {
  try {
    const items = await getRepositories().procurement.listPurchaseOrders(req.auth!.companyId!, getProjectScope(req));
    sendSuccess(res, items, 'Purchase orders retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// Server-computed totalAmount = quantity * unitPrice + deliveryCost
procurementRouter.post(
  '/purchase-orders',
  requireAnyPermission('procurement.create_po'),
  validateRequest({ body: createPoSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof createPoSchema>;
      const companyId = req.auth!.companyId!;
      const project = await assertProjectInScope(companyId, body.projectId, req);
      const totalAmount = roundMoney(body.quantity * body.unitPrice + body.deliveryCost);
      const poNumber = shortCode('PO');

      const po = await getUnitOfWork().withTransaction(async (tx) => {
        const created = await tx.procurement.createPurchaseOrder(companyId, {
          poNumber,
          requestId: body.requestId,
          projectId: project.id,
          projectName: project.name,
          supplierId: body.supplierId,
          supplierName: body.supplierName,
          materialSummary: body.materialSummary,
          quantity: body.quantity,
          unit: body.unit,
          unitPrice: roundMoney(body.unitPrice),
          deliveryCost: roundMoney(body.deliveryCost),
          totalAmount,
          deliveryLocation: body.deliveryLocation,
          expectedDelivery: body.expectedDelivery || todayIsoDate(),
          status: 'pending_approval',
          deliveryProgress: 0,
          createdBy: req.auth!.user.name,
        });

        await tx.approvals.create(companyId, {
          reference: shortCode('APR'),
          type: 'purchase_order',
          title: `Purchase Order Approval: ${poNumber}`,
          description: `${body.materialSummary} (${body.quantity} ${body.unit}) from ${body.supplierName}`,
          requester: req.auth!.user.name,
          projectId: project.id,
          projectName: project.name,
          amount: totalAmount,
          supportingDocs: [],
          requiredApproverRole: 'ceo',
          status: 'pending',
          linkedEntityId: created.id,
          history: [
            {
              actor: req.auth!.user.name,
              action: 'submitted',
              comment: 'Purchase order submitted for executive approval.',
              timestamp: new Date().toISOString(),
            },
          ],
        });

        await tx.audit.record({
          ...clientAuditContext(req),
          module: 'procurement',
          action: 'PURCHASE_ORDER_CREATED',
          targetType: 'purchase_order',
          targetId: created.id,
          severity: 'info',
          metadata: { poNumber, totalAmount },
        });

        return created;
      });

      sendSuccess(res, po, 'Purchase order created and submitted for approval.', 201);
    } catch (err) {
      next(err);
    }
  }
);

procurementRouter.patch(
  '/purchase-orders/:id/delivery',
  requireAnyPermission('procurement.create_po', 'procurement.approve_po', 'materials.manage_stock'),
  validateRequest({ body: updateDeliverySchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof updateDeliverySchema>;
      const companyId = req.auth!.companyId!;
      const existing = await getRepositories().procurement.findPurchaseOrderById(companyId, req.params.id);
      if (!existing) {
        throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Purchase order not found.' });
      }
      await assertProjectInScope(companyId, existing.projectId, req);
      const updated = await getRepositories().procurement.updatePurchaseOrderDelivery(
        companyId,
        existing.id,
        body.status,
        body.progress
      );
      sendSuccess(res, updated, 'Purchase order delivery updated.');
    } catch (err) {
      next(err);
    }
  }
);

// ========================
// /api/v1/suppliers/*
// ========================
suppliersRouter.use(authenticate);

// GET /api/v1/suppliers (company directory)
suppliersRouter.get('/', requireAccountTypes('company'), requireCompanyTenant, requireAnyPermission('suppliers.view', 'procurement.view'), async (_req, res, next) => {
  try {
    const items = await getRepositories().procurement.listSuppliers();
    sendSuccess(res, items, 'Suppliers retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/suppliers/quotations (company procurement officer OR supplier submitting quote)
// Server ALWAYS computes totalPrice = quantity * unitPrice + deliveryCost
suppliersRouter.post(
  '/quotations',
  requireAnyPermission('suppliers.manage_own', 'procurement.manage_rfq'),
  validateRequest({ body: createQuotationSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof createQuotationSchema>;
      if (
        req.auth!.accountType === 'company' &&
        body.companyId &&
        body.companyId !== req.auth!.companyId
      ) {
        throw new AppError({
          statusCode: 403,
          code: 'FORBIDDEN',
          message: 'Cross-company quotation submission is forbidden.',
        });
      }

      const targetCompanyId = req.auth!.accountType === 'company' ? req.auth!.companyId! : body.companyId;
      if (!targetCompanyId) {
        throw new AppError({
          statusCode: 422,
          code: 'VALIDATION_ERROR',
          message: 'companyId is required when submitting a supplier quotation.',
          fieldErrors: { companyId: 'Target company identifier is required.' },
        });
      }

      const repos = getRepositories();
      let supplierId = body.supplierId || req.auth!.userId;
      let supplierName = body.supplierName || req.auth!.user.name;

      if (req.auth!.accountType === 'supplier') {
        const ownSupplier = await repos.procurement.findSupplierByUserId(req.auth!.userId);
        if (!ownSupplier) {
          throw new AppError({
            statusCode: 404,
            code: 'NOT_FOUND',
            message: 'Supplier profile not found.',
          });
        }
        const invitedRfqs = await repos.procurement.listRfqsForSupplier(ownSupplier.id);
        const matchingRfq = invitedRfqs.find(
          (rfq) => rfq.companyId === targetCompanyId && rfq.requestId === body.requestId && rfq.status === 'open'
        );
        if (!matchingRfq) {
          throw new AppError({
            statusCode: 403,
            code: 'FORBIDDEN',
            message: 'You are not invited to submit a quotation for this company request.',
          });
        }
        supplierId = ownSupplier.id;
        supplierName = ownSupplier.businessName;
      }

      const totalPrice = roundMoney(body.quantity * body.unitPrice + body.deliveryCost);
      const created = await repos.procurement.createQuotation(targetCompanyId, {
        requestId: body.requestId,
        supplierId,
        supplierName,
        materialName: body.materialName,
        specificationMatch: body.specificationMatch,
        specNotes: body.specNotes,
        quantity: body.quantity,
        unit: body.unit,
        unitPrice: roundMoney(body.unitPrice),
        deliveryCost: roundMoney(body.deliveryCost),
        totalPrice,
        deliveryDays: body.deliveryDays,
        availability: body.availability,
        validUntil: body.validUntil || todayIsoDate(),
        qualityCertification: body.qualityCertification,
        status: 'submitted',
      });

      sendSuccess(res, created, 'Quotation submitted successfully.', 201);
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/suppliers/me/products
suppliersRouter.post(
  '/me/products',
  requireAccountTypes('supplier'),
  requireAnyPermission('suppliers.manage_own'),
  validateRequest({ body: addProductSchema }),
  async (req, res, next) => {
    try {
      const repos = getRepositories();
      const supplier = await repos.procurement.findSupplierByUserId(req.auth!.userId);
      if (!supplier) {
        throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Supplier profile not found.' });
      }
      const body = req.body as z.infer<typeof addProductSchema>;
      const updated = await repos.procurement.addSupplierProduct(supplier.id, {
        id: body.id || shortCode('PRD'),
        name: body.name,
        specification: body.specification,
        unit: body.unit,
        indicativePrice: roundMoney(body.indicativePrice),
        stockStatus: body.stockStatus,
      });
      sendSuccess(res, updated, 'Product added to supplier catalog.', 201);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/suppliers/me/rfqs
suppliersRouter.get(
  '/me/rfqs',
  requireAccountTypes('supplier'),
  requireAnyPermission('suppliers.manage_own'),
  async (req, res, next) => {
    try {
      const repos = getRepositories();
      const supplier = await repos.procurement.findSupplierByUserId(req.auth!.userId);
      if (!supplier) {
        throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Supplier profile not found.' });
      }
      const rfqs = await repos.procurement.listRfqsForSupplier(supplier.id);
      sendSuccess(res, rfqs, 'Assigned RFQs retrieved successfully.');
    } catch (err) {
      next(err);
    }
  }
);
