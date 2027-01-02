/**
 * CONSTRUXA — PostgreSQL Repositories: Identity, Sessions, Action Tokens, Leads, Companies & RBAC
 */

import type { CompanyProfile, RoleDefinition, SubscriptionState, UserAccount } from '../../../src/types/construxa';
import type {
  AuthActionTokenPurpose,
  AuthActionTokenRecord,
  AuthSessionRecord,
  CreateUserInput,
  IAuthActionTokenRepository,
  ICompanyRepository,
  ILeadRepository,
  IRoleRepository,
  ISessionRepository,
  IUserRepository,
  LeadSubmissionRecord,
  StoredUserRecord,
} from '../contracts';
import { newUuid } from '../../core/crypto';
import { type DbExecutor, exec, iso, isUuidLike, num } from './helpers';

interface UserRow {
  id: string;
  company_id: string | null;
  name: string;
  email: string;
  phone: string;
  title: string;
  account_type: UserAccount['accountType'];
  department: string;
  avatar_initials: string;
  assigned_project_ids: string[] | null;
  status: UserAccount['status'];
  email_verified: boolean;
  two_factor_enabled: boolean;
  password_hash: string | null;
  role_ids: string[] | null;
  created_at: Date | string;
  updated_at: Date | string;
}

function mapUser(r: UserRow): StoredUserRecord {
  return {
    id: r.id,
    name: r.name,
    email: r.email,
    phone: r.phone ?? '',
    title: r.title ?? '',
    accountType: r.account_type,
    roleIds: (r.role_ids ?? []).filter(Boolean),
    department: r.department ?? '',
    assignedProjectIds: r.assigned_project_ids ?? [],
    companyId: r.company_id ?? undefined,
    avatarInitials: r.avatar_initials ?? 'CX',
    status: r.status,
    emailVerified: Boolean(r.email_verified),
    passwordHash: r.password_hash ?? '',
    twoFactorEnabled: Boolean(r.two_factor_enabled),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
}

const USER_SELECT = `
  SELECT
    u.id, u.company_id, u.name, u.email, u.phone, u.title, u.account_type,
    u.department, u.avatar_initials, u.assigned_project_ids, u.status,
    u.email_verified, u.two_factor_enabled, u.created_at, u.updated_at,
    c.password_hash,
    COALESCE(array_agg(DISTINCT ur.role_id) FILTER (WHERE ur.role_id IS NOT NULL), '{}') AS role_ids
  FROM users u
  LEFT JOIN user_credentials c ON c.user_id = u.id
  LEFT JOIN user_roles ur
    ON ur.user_id = u.id
   AND ur.company_id IS NOT DISTINCT FROM u.company_id
`;

const USER_GROUP = `GROUP BY u.id, c.password_hash`;

export function createUserRepository(db: DbExecutor): IUserRepository {
  return {
    async findById(id) {
      if (!isUuidLike(id)) return null;
      const res = await exec<UserRow>(db, `${USER_SELECT} WHERE u.id = $1 AND u.deleted_at IS NULL ${USER_GROUP}`, [id], 'users.findById');
      return res.rows[0] ? mapUser(res.rows[0]) : null;
    },

    async findByEmail(email) {
      const res = await exec<UserRow>(
        db,
        `${USER_SELECT} WHERE lower(u.email) = lower($1) AND u.deleted_at IS NULL ${USER_GROUP}`,
        [email.trim()],
        'users.findByEmail'
      );
      return res.rows[0] ? mapUser(res.rows[0]) : null;
    },

    async listByCompany(companyId) {
      if (!isUuidLike(companyId)) return [];
      const res = await exec<UserRow>(
        db,
        `${USER_SELECT} WHERE u.company_id = $1 AND u.deleted_at IS NULL ${USER_GROUP} ORDER BY u.created_at ASC`,
        [companyId],
        'users.listByCompany'
      );
      return res.rows.map(mapUser);
    },

    async create(input: CreateUserInput) {
      const userId = newUuid();
      const companyId = input.companyId && isUuidLike(input.companyId) ? input.companyId : null;
      await exec(
        db,
        `INSERT INTO users (
           id, company_id, name, email, phone, title, account_type, department,
           avatar_initials, assigned_project_ids, status, email_verified
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          userId,
          companyId,
          input.name,
          input.email.trim().toLowerCase(),
          input.phone ?? '',
          input.title ?? '',
          input.accountType,
          input.department ?? '',
          input.avatarInitials ?? 'CX',
          input.assignedProjectIds ?? [],
          input.status,
          Boolean(input.emailVerified),
        ],
        'users.create'
      );

      await exec(
        db,
        `INSERT INTO user_credentials (user_id, password_hash) VALUES ($1, $2)`,
        [userId, input.passwordHash],
        'users.create.credentials'
      );

      if (companyId) {
        await exec(
          db,
          `INSERT INTO company_members (company_id, user_id, department, job_title, status)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (company_id, user_id) DO NOTHING`,
          [companyId, userId, input.department ?? '', input.title ?? '', input.status],
          'users.create.companyMember'
        );
      }

      if (input.roleIds.length > 0) {
        await this.assignRoles(userId, companyId, input.roleIds, null);
      }

      const found = await this.findById(userId);
      if (!found) throw new Error('Failed to load newly created user.');
      return found;
    },

    async updatePassword(userId, passwordHash) {
      if (!isUuidLike(userId)) return;
      await exec(
        db,
        `INSERT INTO user_credentials (user_id, password_hash, password_changed_at, failed_attempts, locked_until)
         VALUES ($1, $2, now(), 0, NULL)
         ON CONFLICT (user_id) DO UPDATE
           SET password_hash = EXCLUDED.password_hash,
               password_changed_at = now(),
               failed_attempts = 0,
               locked_until = NULL`,
        [userId, passwordHash],
        'users.updatePassword'
      );
    },

    async updateStatus(userId, status) {
      if (!isUuidLike(userId)) return null;
      await exec(db, `UPDATE users SET status = $2 WHERE id = $1 AND deleted_at IS NULL`, [userId, status], 'users.updateStatus');
      return this.findById(userId);
    },

    async markEmailVerified(userId) {
      if (!isUuidLike(userId)) return;
      await exec(db, `UPDATE users SET email_verified = true WHERE id = $1`, [userId], 'users.markEmailVerified');
    },

    async enableTwoFactor(userId) {
      if (!isUuidLike(userId)) return;
      await exec(db, `UPDATE users SET two_factor_enabled = true WHERE id = $1`, [userId], 'users.enableTwoFactor');
    },

    async assignRoles(userId, companyId, roleIds, grantedBy) {
      if (!isUuidLike(userId)) return;
      const validCompany = companyId && isUuidLike(companyId) ? companyId : null;
      const validGranter = grantedBy && isUuidLike(grantedBy) ? grantedBy : null;
      await exec(
        db,
        `DELETE FROM user_roles WHERE user_id = $1 AND company_id IS NOT DISTINCT FROM $2`,
        [userId, validCompany],
        'users.assignRoles.clear'
      );
      for (const roleId of [...new Set(roleIds)]) {
        await exec(
          db,
          `INSERT INTO user_roles (user_id, role_id, company_id, granted_by)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (user_id, role_id, company_id) DO NOTHING`,
          [userId, roleId, validCompany, validGranter],
          'users.assignRoles.insert'
        );
      }
    },
  };
}

interface SessionRow {
  id: string;
  user_id: string;
  company_id: string | null;
  refresh_token_hash: string;
  token_family_id: string;
  previous_token_hash: string | null;
  device: string;
  ip_address: string | null;
  user_agent: string | null;
  expires_at: Date | string;
  revoked_at: Date | string | null;
  revoke_reason: string | null;
  last_active_at: Date | string;
  created_at: Date | string;
}

function mapSession(r: SessionRow): AuthSessionRecord {
  return {
    id: r.id,
    userId: r.user_id,
    companyId: r.company_id,
    refreshTokenHash: r.refresh_token_hash,
    tokenFamilyId: r.token_family_id,
    previousTokenHash: r.previous_token_hash,
    device: r.device,
    ipAddress: r.ip_address,
    userAgent: r.user_agent,
    expiresAt: iso(r.expires_at),
    revokedAt: r.revoked_at ? iso(r.revoked_at) : null,
    revokeReason: r.revoke_reason,
    lastActiveAt: iso(r.last_active_at),
    createdAt: iso(r.created_at),
  };
}

export function createSessionRepository(db: DbExecutor): ISessionRepository {
  return {
    async create(session) {
      const id = session.id && isUuidLike(session.id) ? session.id : undefined;
      const res = id
        ? await exec<SessionRow>(
            db,
            `INSERT INTO user_sessions (
               id, user_id, company_id, refresh_token_hash, token_family_id,
               previous_token_hash, device, ip_address, user_agent, expires_at
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
             RETURNING *`,
            [
              id,
              session.userId,
              session.companyId && isUuidLike(session.companyId) ? session.companyId : null,
              session.refreshTokenHash,
              isUuidLike(session.tokenFamilyId) ? session.tokenFamilyId : id,
              session.previousTokenHash,
              session.device,
              session.ipAddress,
              session.userAgent,
              session.expiresAt,
            ],
            'sessions.create'
          )
        : await exec<SessionRow>(
            db,
            `INSERT INTO user_sessions (
               user_id, company_id, refresh_token_hash, token_family_id,
               previous_token_hash, device, ip_address, user_agent, expires_at
             ) VALUES ($1,$2,$3,COALESCE($4::uuid, gen_random_uuid()),$5,$6,$7,$8,$9)
             RETURNING *`,
            [
              session.userId,
              session.companyId && isUuidLike(session.companyId) ? session.companyId : null,
              session.refreshTokenHash,
              isUuidLike(session.tokenFamilyId) ? session.tokenFamilyId : null,
              session.previousTokenHash,
              session.device,
              session.ipAddress,
              session.userAgent,
              session.expiresAt,
            ],
            'sessions.create'
          );
      const created = mapSession(res.rows[0]);
      await exec(
        db,
        `INSERT INTO refresh_tokens (session_id, user_id, token_family_id, token_hash, expires_at)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (token_hash) DO NOTHING`,
        [created.id, created.userId, created.tokenFamilyId, created.refreshTokenHash, created.expiresAt],
        'sessions.create.refreshToken'
      );
      return created;
    },

    async findById(sessionId) {
      if (!isUuidLike(sessionId)) return null;
      const res = await exec<SessionRow>(db, `SELECT * FROM user_sessions WHERE id = $1`, [sessionId], 'sessions.findById');
      return res.rows[0] ? mapSession(res.rows[0]) : null;
    },

    async findByRefreshTokenHash(hash) {
      const res = await exec<SessionRow>(
        db,
        `SELECT * FROM user_sessions WHERE refresh_token_hash = $1`,
        [hash],
        'sessions.findByRefreshTokenHash'
      );
      return res.rows[0] ? mapSession(res.rows[0]) : null;
    },

    async findByPreviousTokenHash(hash) {
      const res = await exec<SessionRow>(
        db,
        `SELECT * FROM user_sessions WHERE previous_token_hash = $1`,
        [hash],
        'sessions.findByPreviousTokenHash'
      );
      return res.rows[0] ? mapSession(res.rows[0]) : null;
    },

    async rotateToken(sessionId, previousHash, newHash, newExpiresAt) {
      const res = await exec<SessionRow>(
        db,
        `UPDATE user_sessions
           SET previous_token_hash = $2,
               refresh_token_hash = $3,
               expires_at = $4,
               last_active_at = now()
         WHERE id = $1
         RETURNING *`,
        [sessionId, previousHash, newHash, newExpiresAt],
        'sessions.rotateToken'
      );
      const rotated = mapSession(res.rows[0]);
      await exec(
        db,
        `UPDATE refresh_tokens SET used_at = now(), replaced_by_hash = $2 WHERE token_hash = $1`,
        [previousHash, newHash],
        'sessions.rotateToken.markUsed'
      );
      await exec(
        db,
        `INSERT INTO refresh_tokens (session_id, user_id, token_family_id, token_hash, expires_at)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (token_hash) DO NOTHING`,
        [rotated.id, rotated.userId, rotated.tokenFamilyId, newHash, newExpiresAt],
        'sessions.rotateToken.insertNew'
      );
      return rotated;
    },

    async revokeSession(sessionId, reason) {
      if (!isUuidLike(sessionId)) return;
      await exec(
        db,
        `UPDATE user_sessions SET revoked_at = now(), revoke_reason = $2 WHERE id = $1`,
        [sessionId, reason],
        'sessions.revokeSession'
      );
      await exec(db, `UPDATE refresh_tokens SET revoked_at = now() WHERE session_id = $1`, [sessionId], 'sessions.revokeSession.tokens');
    },

    async revokeFamily(tokenFamilyId, reason) {
      if (!isUuidLike(tokenFamilyId)) return;
      await exec(
        db,
        `UPDATE user_sessions SET revoked_at = now(), revoke_reason = $2 WHERE token_family_id = $1`,
        [tokenFamilyId, reason],
        'sessions.revokeFamily'
      );
      await exec(db, `UPDATE refresh_tokens SET revoked_at = now() WHERE token_family_id = $1`, [tokenFamilyId], 'sessions.revokeFamily.tokens');
    },

    async revokeAllForUser(userId, reason) {
      if (!isUuidLike(userId)) return;
      await exec(
        db,
        `UPDATE user_sessions SET revoked_at = now(), revoke_reason = $2 WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId, reason],
        'sessions.revokeAllForUser'
      );
      await exec(db, `UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [userId], 'sessions.revokeAllForUser.tokens');
    },

    async listActiveForUser(userId) {
      if (!isUuidLike(userId)) return [];
      const res = await exec<SessionRow>(
        db,
        `SELECT * FROM user_sessions
         WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()
         ORDER BY last_active_at DESC`,
        [userId],
        'sessions.listActiveForUser'
      );
      return res.rows.map(mapSession);
    },
  };
}

interface ActionTokenRow {
  id: string;
  user_id: string;
  purpose: AuthActionTokenPurpose;
  token_hash: string;
  expires_at: Date | string;
  consumed_at: Date | string | null;
  created_at: Date | string;
}

export function createActionTokenRepository(db: DbExecutor): IAuthActionTokenRepository {
  return {
    async create(input) {
      const res = await exec<ActionTokenRow>(
        db,
        `INSERT INTO auth_action_tokens (user_id, purpose, token_hash, expires_at)
         VALUES ($1,$2,$3,$4)
         RETURNING *`,
        [input.userId, input.purpose, input.tokenHash, input.expiresAt],
        'actionTokens.create'
      );
      const r = res.rows[0];
      return {
        id: r.id,
        userId: r.user_id,
        purpose: r.purpose,
        tokenHash: r.token_hash,
        expiresAt: iso(r.expires_at),
        consumedAt: r.consumed_at ? iso(r.consumed_at) : null,
        createdAt: iso(r.created_at),
      };
    },

    async findValidByHash(tokenHash, purpose) {
      const res = await exec<ActionTokenRow>(
        db,
        `SELECT * FROM auth_action_tokens
         WHERE token_hash = $1 AND purpose = $2 AND consumed_at IS NULL AND expires_at > now()`,
        [tokenHash, purpose],
        'actionTokens.findValidByHash'
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: r.id,
        userId: r.user_id,
        purpose: r.purpose,
        tokenHash: r.token_hash,
        expiresAt: iso(r.expires_at),
        consumedAt: null,
        createdAt: iso(r.created_at),
      };
    },

    async markConsumed(id) {
      if (!isUuidLike(id)) return;
      await exec(db, `UPDATE auth_action_tokens SET consumed_at = now() WHERE id = $1`, [id], 'actionTokens.markConsumed');
    },
  };
}

export function createLeadRepository(db: DbExecutor): ILeadRepository {
  return {
    async create(input) {
      const id = newUuid();
      const createdAt = new Date().toISOString();
      await exec(
        db,
        `INSERT INTO leads (id, type, name, email, company, phone, project_count, message, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          id,
          input.type,
          input.name,
          input.email,
          input.company ?? null,
          input.phone ?? null,
          input.projectCount ?? null,
          input.message ?? null,
          input.source ?? null,
        ],
        'leads.create'
      );
      return {
        id,
        type: input.type,
        name: input.name,
        email: input.email,
        company: input.company ?? undefined,
        phone: input.phone ?? undefined,
        projectCount: input.projectCount ?? undefined,
        message: input.message ?? undefined,
        source: input.source ?? undefined,
        createdAt,
      };
    },
  };
}

interface CompanyRow {
  id: string;
  name: string;
  registration_number: string;
  company_type: string;
  industry: string;
  location: string;
  country: string;
  email: string;
  phone: string;
  website: string;
  description: string;
  size: string;
  currency: string;
  date_format: string;
  language: string;
  fiscal_year_start: string;
  logo_text: string;
  departments: CompanyProfile['departments'] | null;
  onboarding_complete: boolean;
  onboarding_checklist: CompanyProfile['onboardingChecklist'] | null;
}

function mapCompany(r: CompanyRow): CompanyProfile {
  return {
    id: r.id,
    name: r.name,
    registrationNumber: r.registration_number ?? '',
    companyType: r.company_type ?? '',
    industry: r.industry ?? 'Construction',
    location: r.location ?? '',
    country: r.country ?? '',
    email: r.email ?? '',
    phone: r.phone ?? '',
    website: r.website ?? '',
    description: r.description ?? '',
    size: r.size ?? '',
    currency: (r.currency ?? 'USD').trim(),
    dateFormat: r.date_format ?? 'YYYY-MM-DD',
    language: r.language ?? 'English',
    fiscalYearStart: r.fiscal_year_start ?? 'January',
    logoText: r.logo_text ?? 'CX',
    departments: r.departments ?? [],
    onboardingComplete: Boolean(r.onboarding_complete),
    onboardingChecklist: r.onboarding_checklist ?? {
      profileComplete: false,
      departmentsSetup: false,
      employeesInvited: false,
      configComplete: false,
      firstProjectCreated: false,
    },
  };
}

export function createCompanyRepository(db: DbExecutor): ICompanyRepository {
  return {
    async findById(companyId) {
      if (!isUuidLike(companyId)) return null;
      const res = await exec<CompanyRow>(db, `SELECT * FROM companies WHERE id = $1 AND deleted_at IS NULL`, [companyId], 'companies.findById');
      return res.rows[0] ? mapCompany(res.rows[0]) : null;
    },

    async create(input) {
      const id = newUuid();
      const currency = (input.currency ?? 'USD').slice(0, 3).toUpperCase();
      const logoText = input.logoText ?? input.name.slice(0, 2).toUpperCase();
      const departments = input.departments ?? [];
      const onboardingChecklist = input.onboardingChecklist ?? {
        profileComplete: false,
        departmentsSetup: false,
        employeesInvited: false,
        configComplete: false,
        firstProjectCreated: false,
      };
      await exec(
        db,
        `INSERT INTO companies (
           id, name, registration_number, company_type, industry, location, country,
           email, phone, website, description, size, currency, date_format,
           language, fiscal_year_start, logo_text, departments, onboarding_complete, onboarding_checklist
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18::jsonb,$19,$20::jsonb)`,
        [
          id,
          input.name,
          input.registrationNumber ?? '',
          input.companyType ?? '',
          input.industry ?? 'Construction',
          input.location ?? '',
          input.country ?? '',
          input.email ?? '',
          input.phone ?? '',
          input.website ?? '',
          input.description ?? '',
          input.size ?? '',
          currency,
          input.dateFormat ?? 'YYYY-MM-DD',
          input.language ?? 'English',
          input.fiscalYearStart ?? 'January',
          logoText,
          JSON.stringify(departments),
          Boolean(input.onboardingComplete),
          JSON.stringify(onboardingChecklist),
        ],
        'companies.create'
      );
      return {
        id,
        name: input.name,
        registrationNumber: input.registrationNumber ?? '',
        companyType: input.companyType ?? '',
        industry: input.industry ?? 'Construction',
        location: input.location ?? '',
        country: input.country ?? '',
        email: input.email ?? '',
        phone: input.phone ?? '',
        website: input.website ?? '',
        description: input.description ?? '',
        size: input.size ?? '',
        currency,
        dateFormat: input.dateFormat ?? 'YYYY-MM-DD',
        language: input.language ?? 'English',
        fiscalYearStart: input.fiscalYearStart ?? 'January',
        logoText,
        departments,
        onboardingComplete: Boolean(input.onboardingComplete),
        onboardingChecklist,
      };
    },

    async update(companyId, patch) {
      if (!isUuidLike(companyId)) return null;
      const existing = await this.findById(companyId);
      if (!existing) return null;
      const merged: CompanyProfile = { ...existing, ...patch, id: existing.id };
      const res = await exec<CompanyRow>(
        db,
        `UPDATE companies
            SET name = $2, registration_number = $3, company_type = $4, industry = $5,
                location = $6, country = $7, email = $8, phone = $9, website = $10,
                description = $11, size = $12, currency = $13, date_format = $14,
                language = $15, fiscal_year_start = $16, logo_text = $17,
                departments = $18::jsonb, onboarding_complete = $19, onboarding_checklist = $20::jsonb
          WHERE id = $1
          RETURNING *`,
        [
          companyId,
          merged.name,
          merged.registrationNumber,
          merged.companyType,
          merged.industry,
          merged.location,
          merged.country,
          merged.email,
          merged.phone,
          merged.website,
          merged.description,
          merged.size,
          merged.currency.slice(0, 3).toUpperCase(),
          merged.dateFormat,
          merged.language,
          merged.fiscalYearStart,
          merged.logoText,
          JSON.stringify(merged.departments),
          merged.onboardingComplete,
          JSON.stringify(merged.onboardingChecklist),
        ],
        'companies.update'
      );
      return res.rows[0] ? mapCompany(res.rows[0]) : null;
    },

    async getSubscription(companyId) {
      if (!isUuidLike(companyId)) return null;
      const res = await exec<{
        plan_id: SubscriptionState['planId'];
        plan_name: string;
        status: SubscriptionState['status'];
        billing_cycle: SubscriptionState['billingCycle'];
        renewal_date: Date | string | null;
        seats_limit: number;
        projects_limit: number;
        storage_limit_gb: string | number;
      }>(
        db,
        `SELECT plan_id, plan_name, status, billing_cycle, renewal_date, seats_limit, projects_limit, storage_limit_gb
         FROM company_subscriptions
         WHERE company_id = $1`,
        [companyId],
        'companies.getSubscription'
      );
      const r = res.rows[0];
      if (!r) return null;

      const counts = await exec<{ seats_used: string; projects_used: string; storage_bytes: string }>(
        db,
        `SELECT
           (SELECT COUNT(*)::text FROM users WHERE company_id = $1 AND deleted_at IS NULL) AS seats_used,
           (SELECT COUNT(*)::text FROM projects WHERE company_id = $1 AND archived_at IS NULL) AS projects_used,
           (SELECT COALESCE(SUM(size_bytes), 0)::text FROM documents WHERE company_id = $1 AND deleted_at IS NULL) AS storage_bytes`,
        [companyId],
        'companies.getSubscription.counts'
      );
      const c = counts.rows[0];
      return {
        planId: r.plan_id,
        planName: r.plan_name,
        status: r.status,
        billingCycle: r.billing_cycle,
        renewalDate: r.renewal_date ? iso(r.renewal_date).slice(0, 10) : '',
        seatsUsed: num(c?.seats_used),
        seatsLimit: num(r.seats_limit),
        projectsUsed: num(c?.projects_used),
        projectsLimit: num(r.projects_limit),
        storageUsedGb: Number((num(c?.storage_bytes) / (1024 * 1024 * 1024)).toFixed(3)),
        storageLimitGb: num(r.storage_limit_gb),
      };
    },

    async saveSubscription(companyId, subscription) {
      await exec(
        db,
        `INSERT INTO company_subscriptions (
           company_id, plan_id, plan_name, status, billing_cycle, renewal_date,
           seats_limit, projects_limit, storage_limit_gb
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (company_id) DO UPDATE
           SET plan_id = EXCLUDED.plan_id,
               plan_name = EXCLUDED.plan_name,
               status = EXCLUDED.status,
               billing_cycle = EXCLUDED.billing_cycle,
               renewal_date = EXCLUDED.renewal_date,
               seats_limit = EXCLUDED.seats_limit,
               projects_limit = EXCLUDED.projects_limit,
               storage_limit_gb = EXCLUDED.storage_limit_gb`,
        [
          companyId,
          subscription.planId,
          subscription.planName,
          subscription.status,
          subscription.billingCycle,
          subscription.renewalDate || null,
          subscription.seatsLimit,
          subscription.projectsLimit,
          subscription.storageLimitGb,
        ],
        'companies.saveSubscription'
      );
      return subscription;
    },
  };
}

interface RoleRow {
  id: string;
  company_id: string | null;
  name: string;
  description: string;
  is_custom: boolean;
  department: string | null;
  project_scope: 'all' | 'assigned';
  modules: string[];
  permissions: string[];
  created_at: Date | string;
}

function mapRole(r: RoleRow): RoleDefinition {
  return {
    id: r.id,
    name: r.name,
    description: r.description ?? '',
    isCustom: Boolean(r.is_custom),
    department: r.department ?? undefined,
    projectScope: r.project_scope,
    modules: (r.modules ?? []) as RoleDefinition['modules'],
    permissions: (r.permissions ?? []) as RoleDefinition['permissions'],
    createdAt: iso(r.created_at),
  };
}

export function createRoleRepository(db: DbExecutor): IRoleRepository {
  return {
    async listForCompany(companyId) {
      if (companyId && isUuidLike(companyId)) {
        const res = await exec<RoleRow>(
          db,
          `SELECT * FROM roles WHERE company_id IS NULL OR company_id = $1 ORDER BY is_custom ASC, name ASC`,
          [companyId],
          'roles.listForCompany'
        );
        return res.rows.map(mapRole);
      }
      const res = await exec<RoleRow>(db, `SELECT * FROM roles WHERE company_id IS NULL ORDER BY name ASC`, [], 'roles.listBuiltIn');
      return res.rows.map(mapRole);
    },

    async findById(companyId, roleId) {
      if (companyId && isUuidLike(companyId)) {
        const res = await exec<RoleRow>(
          db,
          `SELECT * FROM roles WHERE id = $1 AND (company_id IS NULL OR company_id = $2)`,
          [roleId, companyId],
          'roles.findById'
        );
        return res.rows[0] ? mapRole(res.rows[0]) : null;
      }
      const res = await exec<RoleRow>(db, `SELECT * FROM roles WHERE id = $1 AND company_id IS NULL`, [roleId], 'roles.findById');
      return res.rows[0] ? mapRole(res.rows[0]) : null;
    },

    async findByIds(companyId, roleIds) {
      if (roleIds.length === 0) return [];
      if (companyId && isUuidLike(companyId)) {
        const res = await exec<RoleRow>(
          db,
          `SELECT * FROM roles WHERE id = ANY($1::text[]) AND (company_id IS NULL OR company_id = $2)`,
          [roleIds, companyId],
          'roles.findByIds'
        );
        return res.rows.map(mapRole);
      }
      const res = await exec<RoleRow>(
        db,
        `SELECT * FROM roles WHERE id = ANY($1::text[]) AND company_id IS NULL`,
        [roleIds],
        'roles.findByIds'
      );
      return res.rows.map(mapRole);
    },

    async createCustom(companyId, role) {
      const slug = `custom_${companyId.slice(0, 8)}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const res = await exec<RoleRow>(
        db,
        `INSERT INTO roles (id, company_id, name, description, is_custom, department, project_scope, modules, permissions)
         VALUES ($1,$2,$3,$4,true,$5,$6,$7,$8)
         RETURNING *`,
        [slug, companyId, role.name, role.description, role.department ?? null, role.projectScope, role.modules, role.permissions],
        'roles.createCustom'
      );
      const customInserted = await exec<{ id: string }>(
        db,
        `INSERT INTO custom_roles (company_id, role_ref_id, name, description, department, project_scope, modules)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         RETURNING id`,
        [companyId, slug, role.name, role.description, role.department ?? null, role.projectScope, role.modules],
        'roles.createCustom.mirror'
      );
      const customId = customInserted.rows[0].id;
      for (const perm of [...new Set(role.permissions)]) {
        await exec(
          db,
          `INSERT INTO role_permissions (role_id, permission_key) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [slug, perm],
          'roles.createCustom.rolePerm'
        );
        await exec(
          db,
          `INSERT INTO custom_role_permissions (custom_role_id, permission_key) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [customId, perm],
          'roles.createCustom.customRolePerm'
        );
      }
      return mapRole(res.rows[0]);
    },

    async updateCustom(companyId, roleId, patch) {
      const existing = await this.findById(companyId, roleId);
      if (!existing || !existing.isCustom) return null;
      const merged = {
        name: patch.name ?? existing.name,
        description: patch.description ?? existing.description,
        department: patch.department ?? existing.department ?? null,
        projectScope: patch.projectScope ?? existing.projectScope,
        modules: patch.modules ?? existing.modules,
        permissions: patch.permissions ?? existing.permissions,
      };
      const res = await exec<RoleRow>(
        db,
        `UPDATE roles
            SET name = $3, description = $4, department = $5, project_scope = $6,
                modules = $7, permissions = $8
          WHERE id = $1 AND company_id = $2 AND is_custom = true
          RETURNING *`,
        [roleId, companyId, merged.name, merged.description, merged.department, merged.projectScope, merged.modules, merged.permissions],
        'roles.updateCustom'
      );
      if (!res.rows[0]) return null;
      const mirrorRes = await exec<{ id: string }>(
        db,
        `UPDATE custom_roles
            SET name = $3, description = $4, department = $5, project_scope = $6, modules = $7
          WHERE role_ref_id = $1 AND company_id = $2
          RETURNING id`,
        [roleId, companyId, merged.name, merged.description, merged.department, merged.projectScope, merged.modules],
        'roles.updateCustom.mirror'
      );
      const customRoleId = mirrorRes.rows[0]?.id;
      const uniquePerms = [...new Set(merged.permissions)];
      await exec(db, `DELETE FROM role_permissions WHERE role_id = $1`, [roleId], 'roles.updateCustom.clearPerms');
      if (customRoleId) {
        await exec(
          db,
          `DELETE FROM custom_role_permissions WHERE custom_role_id = $1`,
          [customRoleId],
          'roles.updateCustom.clearCustomPerms'
        );
      }
      for (const perm of uniquePerms) {
        await exec(
          db,
          `INSERT INTO role_permissions (role_id, permission_key) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [roleId, perm],
          'roles.updateCustom.addPerm'
        );
        if (customRoleId) {
          await exec(
            db,
            `INSERT INTO custom_role_permissions (custom_role_id, permission_key) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [customRoleId, perm],
            'roles.updateCustom.addCustomPerm'
          );
        }
      }
      return mapRole(res.rows[0]);
    },

    async deleteCustom(companyId, roleId) {
      const res = await exec(
        db,
        `DELETE FROM roles WHERE id = $1 AND company_id = $2 AND is_custom = true`,
        [roleId, companyId],
        'roles.deleteCustom'
      );
      return (res.rowCount ?? 0) > 0;
    },
  };
}
