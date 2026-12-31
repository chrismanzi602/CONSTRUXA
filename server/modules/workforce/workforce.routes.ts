import { Router } from 'express';
import { z } from 'zod';
import { generateOpaqueToken, hashPassword, hashToken } from '../../core/crypto';
import { AppError } from '../../core/errors';
import { clientAuditContext, shortCode, todayIsoDate } from '../../core/helpers';
import { sendSuccess } from '../../core/response';
import { computeInitials } from '../../core/roles';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountTypes, requireAnyPermission } from '../../middleware/authorize';
import { requireCompanyTenant } from '../../middleware/tenantScope';
import { validateRequest } from '../../middleware/validate';
import { getRepositories, getUnitOfWork } from '../../repositories/registry';
import { recordAuditEvent } from '../audit/audit.service';

export const employeesRouter = Router();
export const leaveRouter = Router();
export const hrRouter = Router();

employeesRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);
leaveRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);
hrRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);

const inviteEmployeeSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180).transform((v) => v.toLowerCase()),
  phone: z.string().trim().max(40).optional().default(''),
  position: z.string().trim().min(2).max(120),
  department: z.string().trim().min(1).max(80).default('Operations'),
  roleIds: z.array(z.string().trim().min(1)).min(1).max(10).default(['employee']),
  assignedProjectIds: z.array(z.string().trim().min(1)).max(100).optional().default([]),
  shift: z.string().trim().max(40).optional().default('Day Shift'),
  monthlySalary: z.number().min(0).max(1e9).optional(),
});

const employeeStatusSchema = z.object({
  status: z.enum(['active', 'on_leave', 'invited', 'inactive']),
});

const createLeaveSchema = z.object({
  employeeId: z.string().trim().max(120).optional(),
  employeeName: z.string().trim().max(120).optional(),
  department: z.string().trim().max(80).optional(),
  type: z.enum(['Annual', 'Sick', 'Emergency', 'Unpaid']),
  startDate: z.string().trim().min(4).max(30),
  endDate: z.string().trim().min(4).max(30),
  days: z.number().int().positive().max(365),
  reason: z.string().trim().min(2).max(1000),
});

const leaveDecisionSchema = z.object({
  status: z.enum(['approved', 'rejected']),
});

const candidateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  roleApplied: z.string().trim().min(2).max(120),
  department: z.string().trim().min(1).max(80).default('Operations'),
  experienceYears: z.number().min(0).max(60).default(0),
  email: z.string().trim().email().max(180).transform((v) => v.toLowerCase()),
});

const candidateStageSchema = z.object({
  stage: z.enum(['applied', 'screening', 'interview', 'offer', 'hired']),
});

const payrollStatusSchema = z.object({
  status: z.enum(['draft', 'hr_prepared', 'finance_approved', 'paid']),
});

// ========================
// /api/v1/employees/*
// ========================
employeesRouter.get('/', requireAnyPermission('workforce.view', 'workforce.manage'), async (req, res, next) => {
  try {
    const items = await getRepositories().workforce.listEmployees(req.auth!.companyId!);
    sendSuccess(res, items, 'Employees retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// Atomic invite: creates employee record + invited user + single-use activation token hash (never returns raw token).
employeesRouter.post(
  '/invite',
  requireAnyPermission('workforce.manage'),
  validateRequest({ body: inviteEmployeeSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof inviteEmployeeSchema>;
      const companyId = req.auth!.companyId!;
      const repos = getRepositories();

      const existing = await repos.users.findByEmail(body.email);
      if (existing) {
        throw new AppError({ statusCode: 409, code: 'CONFLICT', message: 'A user with this email already exists.' });
      }

      // Prevent privilege escalation on role assignment
      const targetRoles = await repos.roles.findByIds(companyId, body.roleIds);
      for (const r of targetRoles) {
        const excess = r.permissions.filter((p) => !req.auth!.permissions.has(p));
        if (excess.length > 0) {
          throw new AppError({
            statusCode: 403,
            code: 'FORBIDDEN',
            message: `Cannot invite user with elevated role "${r.name}".`,
          });
        }
      }

      const placeholderPasswordHash = await hashPassword(generateOpaqueToken(24));
      const activationTokenHash = hashToken(generateOpaqueToken(32));

      const employee = await getUnitOfWork().withTransaction(async (tx) => {
        const createdUser = await tx.users.create({
          name: body.name,
          email: body.email,
          phone: body.phone,
          passwordHash: placeholderPasswordHash,
          title: body.position,
          accountType: 'company',
          department: body.department,
          companyId,
          roleIds: body.roleIds,
          assignedProjectIds: body.assignedProjectIds,
          avatarInitials: computeInitials(body.name),
          status: 'invited',
          emailVerified: false,
        });

        await tx.actionTokens.create({
          userId: createdUser.id,
          purpose: 'account_activate',
          tokenHash: activationTokenHash,
          expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
        });

        const createdEmployee = await tx.workforce.createEmployee(companyId, {
          employeeCode: shortCode('EMP'),
          name: body.name,
          email: body.email,
          phone: body.phone,
          position: body.position,
          department: body.department,
          roleIds: body.roleIds,
          assignedProjectIds: body.assignedProjectIds,
          status: 'invited',
          attendanceRate: 100,
          shift: body.shift,
          joinDate: todayIsoDate(),
          documents: [],
          monthlySalary: body.monthlySalary,
        });

        await tx.audit.record({
          ...clientAuditContext(req),
          module: 'workforce',
          action: 'EMPLOYEE_INVITED',
          targetType: 'employee',
          targetId: createdEmployee.id,
          severity: 'info',
          metadata: { email: body.email, roles: body.roleIds },
        });

        return createdEmployee;
      });

      sendSuccess(res, employee, 'Employee invitation created and queued.', 201);
    } catch (err) {
      next(err);
    }
  }
);

employeesRouter.patch(
  '/:id/status',
  requireAnyPermission('workforce.manage'),
  validateRequest({ body: employeeStatusSchema }),
  async (req, res, next) => {
    try {
      const { status } = req.body as z.infer<typeof employeeStatusSchema>;
      const updated = await getRepositories().workforce.updateEmployeeStatus(req.auth!.companyId!, req.params.id, status);
      if (!updated) {
        throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Employee not found.' });
      }
      await recordAuditEvent({
        ...clientAuditContext(req),
        module: 'workforce',
        action: 'EMPLOYEE_STATUS_UPDATED',
        targetType: 'employee',
        targetId: updated.id,
        severity: 'warning',
        metadata: { status },
      });
      sendSuccess(res, updated, 'Employee status updated.');
    } catch (err) {
      next(err);
    }
  }
);

// ========================
// /api/v1/leave/*
// ========================
leaveRouter.get('/', requireAnyPermission('workforce.view', 'workforce.approve_leave', 'tasks.update_own'), async (req, res, next) => {
  try {
    const items = await getRepositories().workforce.listLeaveRequests(req.auth!.companyId!);
    sendSuccess(res, items, 'Leave requests retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

leaveRouter.post('/', validateRequest({ body: createLeaveSchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof createLeaveSchema>;
    const companyId = req.auth!.companyId!;
    const created = await getRepositories().workforce.createLeaveRequest(companyId, {
      employeeId: body.employeeId || req.auth!.userId,
      employeeName: body.employeeName || req.auth!.user.name,
      department: body.department || req.auth!.user.department,
      type: body.type,
      startDate: body.startDate,
      endDate: body.endDate,
      days: body.days,
      reason: body.reason,
      status: 'pending',
    });
    sendSuccess(res, created, 'Leave request submitted.', 201);
  } catch (err) {
    next(err);
  }
});

leaveRouter.post(
  '/:id/decision',
  requireAnyPermission('workforce.approve_leave'),
  validateRequest({ body: leaveDecisionSchema }),
  async (req, res, next) => {
    try {
      const { status } = req.body as z.infer<typeof leaveDecisionSchema>;
      const updated = await getRepositories().workforce.updateLeaveStatus(req.auth!.companyId!, req.params.id, status);
      if (!updated) {
        throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Leave request not found.' });
      }
      sendSuccess(res, updated, `Leave request ${status}.`);
    } catch (err) {
      next(err);
    }
  }
);

// ========================
// /api/v1/hr/*
// ========================
hrRouter.get('/recruitment', requireAnyPermission('hr.recruitment', 'workforce.view'), async (req, res, next) => {
  try {
    const items = await getRepositories().workforce.listCandidates(req.auth!.companyId!);
    sendSuccess(res, items, 'Recruitment candidates retrieved.');
  } catch (err) {
    next(err);
  }
});

hrRouter.post(
  '/recruitment',
  requireAnyPermission('hr.recruitment'),
  validateRequest({ body: candidateSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof candidateSchema>;
      const created = await getRepositories().workforce.createCandidate(req.auth!.companyId!, {
        name: body.name,
        roleApplied: body.roleApplied,
        department: body.department,
        stage: 'applied',
        experienceYears: body.experienceYears,
        email: body.email,
        submittedDate: todayIsoDate(),
      });
      sendSuccess(res, created, 'Candidate added to recruitment pipeline.', 201);
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.patch(
  '/recruitment/:id',
  requireAnyPermission('hr.recruitment'),
  validateRequest({ body: candidateStageSchema }),
  async (req, res, next) => {
    try {
      const { stage } = req.body as z.infer<typeof candidateStageSchema>;
      const updated = await getRepositories().workforce.updateCandidateStage(req.auth!.companyId!, req.params.id, stage);
      if (!updated) {
        throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Candidate not found.' });
      }
      sendSuccess(res, updated, 'Candidate stage updated.');
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.get('/performance', requireAnyPermission('hr.performance', 'workforce.view'), async (req, res, next) => {
  try {
    const items = await getRepositories().workforce.listPerformanceReviews(req.auth!.companyId!);
    sendSuccess(res, items, 'Performance reviews retrieved.');
  } catch (err) {
    next(err);
  }
});

hrRouter.get('/training', requireAnyPermission('hr.performance', 'workforce.view'), async (req, res, next) => {
  try {
    const items = await getRepositories().workforce.listTrainingRecords(req.auth!.companyId!);
    sendSuccess(res, items, 'Training records retrieved.');
  } catch (err) {
    next(err);
  }
});

hrRouter.get('/payroll', requireAnyPermission('hr.payroll', 'finance.payroll'), async (req, res, next) => {
  try {
    const items = await getRepositories().workforce.listPayrollRecords(req.auth!.companyId!);
    sendSuccess(res, items, 'Payroll records retrieved.');
  } catch (err) {
    next(err);
  }
});

hrRouter.patch(
  '/payroll/:id',
  requireAnyPermission('hr.payroll', 'finance.payroll'),
  validateRequest({ body: payrollStatusSchema }),
  async (req, res, next) => {
    try {
      const { status } = req.body as z.infer<typeof payrollStatusSchema>;
      if ((status === 'finance_approved' || status === 'paid') && !req.auth!.permissions.has('finance.payroll')) {
        throw new AppError({
          statusCode: 403,
          code: 'FORBIDDEN',
          message: 'Finance payroll permission is required to approve or mark payroll as paid.',
        });
      }
      const updated = await getRepositories().workforce.updatePayrollStatus(req.auth!.companyId!, req.params.id, status);
      if (!updated) {
        throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Payroll record not found.' });
      }
      await recordAuditEvent({
        ...clientAuditContext(req),
        module: 'hr',
        action: 'PAYROLL_STATUS_UPDATED',
        targetType: 'payroll',
        targetId: updated.id,
        severity: 'warning',
        metadata: { status },
      });
      sendSuccess(res, updated, 'Payroll status updated.');
    } catch (err) {
      next(err);
    }
  }
);
