import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../core/errors';
import { assertProjectInScope, clientAuditContext, getProjectScope, todayIsoDate } from '../../core/helpers';
import { sendSuccess } from '../../core/response';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountTypes, requireAnyPermission } from '../../middleware/authorize';
import { requireCompanyTenant } from '../../middleware/tenantScope';
import { validateRequest } from '../../middleware/validate';
import { getRepositories } from '../../repositories/registry';
import { recordAuditEvent } from '../audit/audit.service';

export const documentsRouter = Router();

documentsRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'application/octet-stream',
]);

const createDocumentSchema = z.object({
  title: z.string().trim().min(2).max(200),
  category: z.enum([
    'Contracts',
    'Drawings',
    'Technical Specifications',
    'Invoices',
    'Purchase Orders',
    'Receipts',
    'Site Reports',
    'Employee Documents',
    'Project Documents',
    'Supplier Documents',
    'Financial Reports',
    'BOQ & Valuations',
  ]),
  projectId: z.string().trim().max(120).optional(),
  version: z.string().trim().min(1).max(20).optional().default('v1.0'),
  size: z.string().trim().max(40).optional().default('Pending upload'),
  sizeBytes: z.number().int().min(0).max(50 * 1024 * 1024).optional(),
  mimeType: z.string().trim().max(120).optional(),
  storageKey: z.string().trim().max(300).optional(),
  accessLevel: z.enum(['Executive', 'Project Team', 'Finance Only', 'Public Client']).optional().default('Project Team'),
  fileType: z.string().trim().max(20).optional().default('PDF'),
});

// Reject path traversal sequences in storage keys
function validateStorageKey(key?: string): string | undefined {
  if (!key) return undefined;
  if (key.includes('..') || key.startsWith('/') || key.includes('\\') || /[\0-\x1f]/.test(key)) {
    throw new AppError({
      statusCode: 422,
      code: 'VALIDATION_ERROR',
      message: 'Invalid document storage key.',
      fieldErrors: { storageKey: 'Storage key must be a safe relative object identifier.' },
    });
  }
  return key;
}

documentsRouter.get('/', requireAnyPermission('documents.view', 'documents.upload'), async (req, res, next) => {
  try {
    const items = await getRepositories().documents.list(req.auth!.companyId!, getProjectScope(req));
    // Enforce access-level filtering so non-finance/non-exec roles cannot read restricted docs
    const perms = req.auth!.permissions;
    const filtered = items.filter((doc) => {
      if (doc.accessLevel === 'Executive') return perms.has('settings.company') || perms.has('audit.view');
      if (doc.accessLevel === 'Finance Only') return perms.has('finance.view');
      return true;
    });
    sendSuccess(res, filtered, 'Documents retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

documentsRouter.post(
  '/',
  requireAnyPermission('documents.upload'),
  validateRequest({ body: createDocumentSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof createDocumentSchema>;
      if (body.mimeType && !ALLOWED_MIME_TYPES.has(body.mimeType)) {
        throw new AppError({
          statusCode: 422,
          code: 'VALIDATION_ERROR',
          message: 'Unsupported document MIME type.',
          fieldErrors: { mimeType: 'File type is not permitted.' },
        });
      }
      const safeKey = validateStorageKey(body.storageKey);
      const companyId = req.auth!.companyId!;
      let projectName: string | undefined;
      if (body.projectId) {
        const project = await assertProjectInScope(companyId, body.projectId, req);
        projectName = project.name;
      }

      const today = todayIsoDate();
      const created = await getRepositories().documents.create(companyId, {
        title: body.title,
        category: body.category,
        projectId: body.projectId,
        projectName,
        version: body.version,
        uploadedBy: req.auth!.user.name,
        updatedAt: today,
        size: body.size,
        sizeBytes: body.sizeBytes,
        mimeType: body.mimeType,
        storageKey: safeKey,
        accessLevel: body.accessLevel,
        approvalStatus: 'pending_review',
        fileType: body.fileType,
        versions: [
          {
            version: body.version,
            date: today,
            author: req.auth!.user.name,
            note: 'Initial metadata registration',
          },
        ],
      });

      await recordAuditEvent({
        ...clientAuditContext(req),
        module: 'documents',
        action: 'DOCUMENT_REGISTERED',
        targetType: 'document',
        targetId: created.id,
        severity: 'info',
        metadata: { category: created.category, accessLevel: created.accessLevel },
      });

      sendSuccess(res, created, 'Document registered successfully.', 201);
    } catch (err) {
      next(err);
    }
  }
);
