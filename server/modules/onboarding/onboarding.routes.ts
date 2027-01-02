import { Router } from 'express';
import { z } from 'zod';
import { envConfig } from '../../config/env';
import { generateOpaqueToken, hashPassword, hashToken, newUuid } from '../../core/crypto';
import { AppError } from '../../core/errors';
import { clientMetaFromRequest } from '../../core/helpers';
import { assertPasswordNotCompromised, strongPasswordSchema } from '../../core/passwordPolicy';
import { sendSuccess } from '../../core/response';
import { computeInitials, sanitizeUserAccount } from '../../core/roles';
import { setRefreshCookie, signAccessToken } from '../../core/tokens';
import { runWithDbContext } from '../../db/context';
import { authRateLimiter } from '../../middleware/rateLimit';
import { validateRequest } from '../../middleware/validate';
import { getRepositories, getUnitOfWork } from '../../repositories/registry';

export const onboardingRouter = Router();

const strongPassword = strongPasswordSchema;

const companyOnboardingSchema = z.object({
  companyName: z.string().trim().min(2).max(160),
  registrationNumber: z.string().trim().max(80).optional().default(''),
  companyType: z.string().trim().max(80).optional().default('General Contractor'),
  industry: z.string().trim().max(80).optional().default('Construction'),
  location: z.string().trim().max(120).optional().default(''),
  country: z.string().trim().max(80).optional().default(''),
  size: z.string().trim().max(40).optional().default(''),
  currency: z.string().trim().length(3).optional().default('USD'),
  website: z.string().trim().max(200).optional().default(''),
  description: z.string().trim().max(1000).optional().default(''),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180).transform((v) => v.toLowerCase()),
  phone: z.string().trim().min(5).max(40).optional().default(''),
  password: strongPassword,
  title: z.string().trim().max(100).optional().default('Chief Executive Officer'),
});

const professionalOnboardingSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180).transform((v) => v.toLowerCase()),
  phone: z.string().trim().min(5).max(40).optional().default(''),
  password: strongPassword,
  title: z.string().trim().max(100).optional().default('Independent Engineer'),
});

const supplierOnboardingSchema = z.object({
  businessName: z.string().trim().min(2).max(160),
  registrationNumber: z.string().trim().max(80).optional().default(''),
  location: z.string().trim().max(120).optional().default(''),
  categories: z.array(z.string().trim().min(1).max(60)).max(15).optional().default([]),
  deliveryCapability: z.string().trim().max(300).optional().default('Regional delivery'),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180).transform((v) => v.toLowerCase()),
  phone: z.string().trim().min(5).max(40).optional().default(''),
  password: strongPassword,
});

function refreshExpiryIso(): string {
  return new Date(Date.now() + envConfig.refreshTokenTtlDays * 24 * 60 * 60 * 1000).toISOString();
}

// POST /api/v1/onboarding/company (atomic creation: company + CEO user + subscription + session + audit)
onboardingRouter.post('/company', authRateLimiter, validateRequest({ body: companyOnboardingSchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof companyOnboardingSchema>;
    await assertPasswordNotCompromised(body.password, { email: body.email, name: body.name });
    const passwordHash = await hashPassword(body.password);
    const rawRefresh = generateOpaqueToken(48);
    const refreshHash = hashToken(rawRefresh);
    const expiresAt = refreshExpiryIso();
    const meta = clientMetaFromRequest(req);

    const result = await runWithDbContext(
      { mode: 'auth_lookup', requestId: req.requestId ?? null },
      async () => {
        const repos = getRepositories();
        const uow = getUnitOfWork();
        const existing = await repos.users.findByEmail(body.email);
        if (existing) {
          throw new AppError({
            statusCode: 409,
            code: 'CONFLICT',
            message: 'An account with this email address already exists.',
            fieldErrors: { email: 'Email is already registered.' },
          });
        }

        const { company, user, session } = await uow.withTransaction(async (tx) => {
          const createdCompany = await tx.companies.create({
            name: body.companyName,
            registrationNumber: body.registrationNumber,
            companyType: body.companyType,
            industry: body.industry,
            location: body.location,
            country: body.country,
            email: body.email,
            phone: body.phone,
            website: body.website,
            description: body.description,
            size: body.size,
            currency: body.currency.toUpperCase(),
            logoText: computeInitials(body.companyName),
            onboardingComplete: false,
            onboardingChecklist: {
              profileComplete: true,
              departmentsSetup: false,
              employeesInvited: false,
              configComplete: false,
              firstProjectCreated: false,
            },
          });

          const createdUser = await tx.users.create({
            name: body.name,
            email: body.email,
            phone: body.phone,
            passwordHash,
            title: body.title,
            accountType: 'company',
            department: 'Executive',
            companyId: createdCompany.id,
            roleIds: ['ceo'],
            assignedProjectIds: [],
            avatarInitials: computeInitials(body.name),
            status: 'active',
            emailVerified: false,
          });

          await tx.companies.saveSubscription(createdCompany.id, {
            planId: 'starter',
            planName: 'Starter',
            status: 'trial_demo',
            billingCycle: 'monthly',
            renewalDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
            seatsUsed: 1,
            seatsLimit: 10,
            projectsUsed: 0,
            projectsLimit: 5,
            storageUsedGb: 0,
            storageLimitGb: 25,
          });

          const createdSession = await tx.sessions.create({
            id: newUuid(),
            userId: createdUser.id,
            companyId: createdCompany.id,
            refreshTokenHash: refreshHash,
            tokenFamilyId: newUuid(),
            previousTokenHash: null,
            device: meta.device,
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            expiresAt,
          });

          await tx.audit.record({
            companyId: createdCompany.id,
            actorUserId: createdUser.id,
            actorEmail: createdUser.email,
            actorRoleSnapshot: 'ceo',
            module: 'onboarding',
            action: 'COMPANY_REGISTERED',
            targetType: 'company',
            targetId: createdCompany.id,
            severity: 'info',
            ipAddress: meta.ipAddress,
            requestId: meta.requestId,
          });

          return { company: createdCompany, user: createdUser, session: createdSession };
        });

        const roles = await repos.roles.findByIds(company.id, user.roleIds);
        return { company, user, session, roles };
      }
    );

    const signed = signAccessToken({
      userId: result.user.id,
      sessionId: result.session.id,
      companyId: result.company.id,
      accountType: result.user.accountType,
      roleIds: result.user.roleIds,
    });

    setRefreshCookie(res, rawRefresh, expiresAt);
    sendSuccess(
      res,
      {
        accessToken: signed.token,
        expiresIn: signed.expiresIn,
        user: sanitizeUserAccount(result.user),
        company: result.company,
        roles: result.roles,
      },
      'Company workspace registered successfully.',
      201
    );
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/onboarding/professional
onboardingRouter.post('/professional', authRateLimiter, validateRequest({ body: professionalOnboardingSchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof professionalOnboardingSchema>;
    await assertPasswordNotCompromised(body.password, { email: body.email, name: body.name });
    const passwordHash = await hashPassword(body.password);
    const rawRefresh = generateOpaqueToken(48);
    const refreshHash = hashToken(rawRefresh);
    const expiresAt = refreshExpiryIso();
    const meta = clientMetaFromRequest(req);

    const result = await runWithDbContext(
      { mode: 'auth_lookup', requestId: req.requestId ?? null },
      async () => {
        const repos = getRepositories();
        const uow = getUnitOfWork();
        const existing = await repos.users.findByEmail(body.email);
        if (existing) {
          throw new AppError({
            statusCode: 409,
            code: 'CONFLICT',
            message: 'An account with this email address already exists.',
            fieldErrors: { email: 'Email is already registered.' },
          });
        }

        const { user, session } = await uow.withTransaction(async (tx) => {
          const createdUser = await tx.users.create({
            name: body.name,
            email: body.email,
            phone: body.phone,
            passwordHash,
            title: body.title,
            accountType: 'professional',
            department: 'Independent Practice',
            companyId: null,
            roleIds: ['private_engineer'],
            assignedProjectIds: [],
            avatarInitials: computeInitials(body.name),
            status: 'active',
            emailVerified: false,
          });

          const createdSession = await tx.sessions.create({
            id: newUuid(),
            userId: createdUser.id,
            companyId: null,
            refreshTokenHash: refreshHash,
            tokenFamilyId: newUuid(),
            previousTokenHash: null,
            device: meta.device,
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            expiresAt,
          });

          await tx.audit.record({
            companyId: null,
            actorUserId: createdUser.id,
            actorEmail: createdUser.email,
            actorRoleSnapshot: 'private_engineer',
            module: 'onboarding',
            action: 'PROFESSIONAL_REGISTERED',
            targetType: 'user',
            targetId: createdUser.id,
            severity: 'info',
            ipAddress: meta.ipAddress,
            requestId: meta.requestId,
          });

          return { user: createdUser, session: createdSession };
        });

        const roles = await repos.roles.findByIds(null, user.roleIds);
        return { user, session, roles };
      }
    );

    const signed = signAccessToken({
      userId: result.user.id,
      sessionId: result.session.id,
      companyId: null,
      accountType: result.user.accountType,
      roleIds: result.user.roleIds,
    });

    setRefreshCookie(res, rawRefresh, expiresAt);
    sendSuccess(
      res,
      {
        accessToken: signed.token,
        expiresIn: signed.expiresIn,
        user: sanitizeUserAccount(result.user),
        company: null,
        roles: result.roles,
      },
      'Professional account registered successfully.',
      201
    );
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/onboarding/supplier
onboardingRouter.post('/supplier', authRateLimiter, validateRequest({ body: supplierOnboardingSchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof supplierOnboardingSchema>;
    await assertPasswordNotCompromised(body.password, { email: body.email, name: body.name });
    const passwordHash = await hashPassword(body.password);
    const rawRefresh = generateOpaqueToken(48);
    const refreshHash = hashToken(rawRefresh);
    const expiresAt = refreshExpiryIso();
    const meta = clientMetaFromRequest(req);

    const result = await runWithDbContext(
      { mode: 'auth_lookup', requestId: req.requestId ?? null },
      async () => {
        const repos = getRepositories();
        const uow = getUnitOfWork();
        const existing = await repos.users.findByEmail(body.email);
        if (existing) {
          throw new AppError({
            statusCode: 409,
            code: 'CONFLICT',
            message: 'An account with this email address already exists.',
            fieldErrors: { email: 'Email is already registered.' },
          });
        }

        const { user, session, supplier } = await uow.withTransaction(async (tx) => {
          const createdUser = await tx.users.create({
            name: body.name,
            email: body.email,
            phone: body.phone,
            passwordHash,
            title: 'Supplier Representative',
            accountType: 'supplier',
            department: 'External Supplier',
            companyId: null,
            roleIds: ['supplier'],
            assignedProjectIds: [],
            avatarInitials: computeInitials(body.name),
            status: 'active',
            emailVerified: false,
          });

          const createdSupplier = await tx.procurement.createSupplier(createdUser.id, {
            businessName: body.businessName,
            registrationNumber: body.registrationNumber,
            location: body.location,
            contactName: body.name,
            email: body.email,
            phone: body.phone,
            categories: body.categories,
            deliveryCapability: body.deliveryCapability,
            verificationStatus: 'pending_review',
            products: [],
            documents: [],
          });

          const createdSession = await tx.sessions.create({
            id: newUuid(),
            userId: createdUser.id,
            companyId: null,
            refreshTokenHash: refreshHash,
            tokenFamilyId: newUuid(),
            previousTokenHash: null,
            device: meta.device,
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            expiresAt,
          });

          await tx.audit.record({
            companyId: null,
            actorUserId: createdUser.id,
            actorEmail: createdUser.email,
            actorRoleSnapshot: 'supplier',
            module: 'onboarding',
            action: 'SUPPLIER_REGISTERED',
            targetType: 'supplier',
            targetId: createdSupplier.id,
            severity: 'info',
            ipAddress: meta.ipAddress,
            requestId: meta.requestId,
          });

          return { user: createdUser, session: createdSession, supplier: createdSupplier };
        });

        const roles = await repos.roles.findByIds(null, user.roleIds);
        return { user, session, supplier, roles };
      }
    );

    const signed = signAccessToken({
      userId: result.user.id,
      sessionId: result.session.id,
      companyId: null,
      accountType: result.user.accountType,
      roleIds: result.user.roleIds,
    });

    setRefreshCookie(res, rawRefresh, expiresAt);
    sendSuccess(
      res,
      {
        accessToken: signed.token,
        expiresIn: signed.expiresIn,
        user: sanitizeUserAccount(result.user),
        company: null,
        supplier: result.supplier,
        roles: result.roles,
      },
      'Supplier account registered successfully.',
      201
    );
  } catch (err) {
    next(err);
  }
});
