import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../core/errors';
import { clientAuditContext } from '../../core/helpers';
import { sendSuccess } from '../../core/response';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountTypes, requireAnyPermission } from '../../middleware/authorize';
import { requireCompanyTenant } from '../../middleware/tenantScope';
import { validateRequest } from '../../middleware/validate';
import { getRepositories } from '../../repositories/registry';
import { recordAuditEvent } from '../audit/audit.service';

export const companyRouter = Router();

companyRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);

const departmentSchema = z.object({
  id: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(100),
  headName: z.string().trim().max(120),
  headRole: z.string().trim().max(80),
  budgetAllocation: z.number().min(0).max(1e12),
  memberCount: z.number().int().min(0).max(100000),
});

const updateCompanySchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  registrationNumber: z.string().trim().max(80).optional(),
  companyType: z.string().trim().max(80).optional(),
  industry: z.string().trim().max(80).optional(),
  location: z.string().trim().max(120).optional(),
  country: z.string().trim().max(80).optional(),
  email: z.string().trim().email().max(180).optional(),
  phone: z.string().trim().max(40).optional(),
  website: z.string().trim().max(200).optional(),
  description: z.string().trim().max(1000).optional(),
  size: z.string().trim().max(40).optional(),
  currency: z.string().trim().length(3).optional(),
  dateFormat: z.string().trim().max(30).optional(),
  language: z.string().trim().max(40).optional(),
  fiscalYearStart: z.string().trim().max(20).optional(),
  logoText: z.string().trim().min(1).max(6).optional(),
  departments: z.array(departmentSchema).max(50).optional(),
  onboardingComplete: z.boolean().optional(),
});

// GET /api/v1/company
companyRouter.get('/', async (req, res, next) => {
  try {
    const company = await getRepositories().companies.findById(req.auth!.companyId!);
    if (!company) {
      throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Company profile not found.' });
    }
    sendSuccess(res, company, 'Company profile retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// PATCH /api/v1/company
companyRouter.patch(
  '/',
  requireAnyPermission('settings.company'),
  validateRequest({ body: updateCompanySchema }),
  async (req, res, next) => {
    try {
      const companyId = req.auth!.companyId!;
      const updated = await getRepositories().companies.update(companyId, req.body);
      if (!updated) {
        throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Company profile not found.' });
      }
      await recordAuditEvent({
        ...clientAuditContext(req),
        module: 'company',
        action: 'COMPANY_PROFILE_UPDATED',
        targetType: 'company',
        targetId: companyId,
        severity: 'info',
        metadata: { fields: Object.keys(req.body) },
      });
      sendSuccess(res, updated, 'Company profile updated successfully.');
    } catch (err) {
      next(err);
    }
  }
);
