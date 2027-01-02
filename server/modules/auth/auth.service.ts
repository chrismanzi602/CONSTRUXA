import { envConfig } from '../../config/env';
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  newUuid,
  verifyPassword,
} from '../../core/crypto';
import { AppError } from '../../core/errors';
import { assertPasswordNotCompromised } from '../../core/passwordPolicy';
import { computeInitials, resolveAccessFromRoles, sanitizeUserAccount } from '../../core/roles';
import { signAccessToken } from '../../core/tokens';
import type { AuthSessionRecord, StoredUserRecord } from '../../repositories/contracts';
import { getRepositories, getUnitOfWork } from '../../repositories/registry';
import { recordAuditEvent } from '../audit/audit.service';

// Used solely to equalize scrypt work when an email is not found on login
const DUMMY_SCRYPT_HASH =
  'scrypt$16384$8$1$00112233445566778899aabbccddeeff$0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

export interface SessionClientMeta {
  device: string;
  ipAddress: string | null;
  userAgent: string | null;
  requestId?: string | null;
}

export interface IssuedAuthBundle {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  refreshExpiresAt: string;
  sessionId: string;
  user: ReturnType<typeof sanitizeUserAccount>;
  company: Awaited<ReturnType<ReturnType<typeof getRepositories>['companies']['findById']>>;
  roles: Awaited<ReturnType<ReturnType<typeof getRepositories>['roles']['findByIds']>>;
}

function computeRefreshExpiryIso(): string {
  const ms = envConfig.refreshTokenTtlDays * 24 * 60 * 60 * 1000;
  return new Date(Date.now() + ms).toISOString();
}

async function buildSessionBundle(
  user: StoredUserRecord,
  session: AuthSessionRecord,
  rawRefreshToken: string
): Promise<IssuedAuthBundle> {
  const repos = getRepositories();
  const company = user.companyId ? await repos.companies.findById(user.companyId) : null;
  const roles = await repos.roles.findByIds(user.companyId ?? null, user.roleIds);

  const signed = signAccessToken({
    userId: user.id,
    sessionId: session.id,
    companyId: user.companyId ?? null,
    accountType: user.accountType,
    roleIds: user.roleIds,
  });

  return {
    accessToken: signed.token,
    expiresIn: signed.expiresIn,
    refreshToken: rawRefreshToken,
    refreshExpiresAt: session.expiresAt,
    sessionId: session.id,
    user: sanitizeUserAccount(user),
    company,
    roles,
  };
}

export async function registerStandaloneUser(
  input: {
    name: string;
    email: string;
    phone: string;
    password: string;
    accountType: 'professional' | 'supplier';
    title?: string;
  },
  meta: SessionClientMeta
): Promise<IssuedAuthBundle> {
  const repos = getRepositories();
  const uow = getUnitOfWork();

  const existing = await repos.users.findByEmail(input.email);
  if (existing) {
    throw new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'An account with this email address already exists.',
      fieldErrors: { email: 'Email is already registered.' },
    });
  }

  await assertPasswordNotCompromised(input.password, { email: input.email, name: input.name });
  const passwordHash = await hashPassword(input.password);
  const roleId = input.accountType === 'professional' ? 'private_engineer' : 'supplier';
  const defaultTitle = input.accountType === 'professional' ? 'Independent Engineer' : 'Supplier Representative';
  const department = input.accountType === 'professional' ? 'Independent Practice' : 'External Supplier';
  const rawRefresh = generateOpaqueToken(48);
  const refreshHash = hashToken(rawRefresh);
  const refreshExpiresAt = computeRefreshExpiryIso();

  const { user, session } = await uow.withTransaction(async (tx) => {
    const createdUser = await tx.users.create({
      name: input.name,
      email: input.email,
      phone: input.phone,
      passwordHash,
      title: input.title || defaultTitle,
      accountType: input.accountType,
      department,
      companyId: null,
      roleIds: [roleId],
      assignedProjectIds: [],
      avatarInitials: computeInitials(input.name),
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
      expiresAt: refreshExpiresAt,
    });

    await tx.audit.record({
      companyId: null,
      actorUserId: createdUser.id,
      actorEmail: createdUser.email,
      actorRoleSnapshot: roleId,
      module: 'auth',
      action: 'USER_REGISTERED',
      targetType: 'user',
      targetId: createdUser.id,
      severity: 'info',
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
      metadata: { accountType: input.accountType },
    });

    return { user: createdUser, session: createdSession };
  });

  return buildSessionBundle(user, session, rawRefresh);
}

export async function loginWithPassword(
  email: string,
  password: string,
  meta: SessionClientMeta
): Promise<IssuedAuthBundle> {
  const repos = getRepositories();
  const user = await repos.users.findByEmail(email);

  if (!user) {
    await verifyPassword(password, DUMMY_SCRYPT_HASH);
    throw new AppError({
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid email or password.',
    });
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    await recordAuditEvent({
      companyId: user.companyId ?? null,
      actorUserId: user.id,
      actorEmail: user.email,
      actorRoleSnapshot: user.roleIds.join(','),
      module: 'auth',
      action: 'LOGIN_FAILED',
      targetType: 'user',
      targetId: user.id,
      severity: 'warning',
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    throw new AppError({
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid email or password.',
    });
  }

  if (user.status === 'suspended') {
    throw new AppError({
      statusCode: 403,
      code: 'FORBIDDEN',
      message: 'Your account has been suspended. Contact your administrator.',
    });
  }

  if (user.status === 'invited') {
    throw new AppError({
      statusCode: 403,
      code: 'FORBIDDEN',
      message: 'Please activate your account using your invitation link before signing in.',
    });
  }

  const rawRefresh = generateOpaqueToken(48);
  const refreshHash = hashToken(rawRefresh);
  const refreshExpiresAt = computeRefreshExpiryIso();

  const session = await repos.sessions.create({
    id: newUuid(),
    userId: user.id,
    companyId: user.companyId ?? null,
    refreshTokenHash: refreshHash,
    tokenFamilyId: newUuid(),
    previousTokenHash: null,
    device: meta.device,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
    expiresAt: refreshExpiresAt,
  });

  await recordAuditEvent({
    companyId: user.companyId ?? null,
    actorUserId: user.id,
    actorEmail: user.email,
    actorRoleSnapshot: user.roleIds.join(','),
    module: 'auth',
    action: 'LOGIN_SUCCEEDED',
    targetType: 'session',
    targetId: session.id,
    severity: 'info',
    ipAddress: meta.ipAddress,
    requestId: meta.requestId,
  });

  return buildSessionBundle(user, session, rawRefresh);
}

/**
 * Rotates an HttpOnly refresh token atomically.
 * If a previously rotated token is replayed, revokes the entire token family immediately.
 */
export async function rotateRefreshSession(
  rawRefreshToken: string,
  meta: SessionClientMeta
): Promise<IssuedAuthBundle> {
  const presentedHash = hashToken(rawRefreshToken);
  const uow = getUnitOfWork();

  const txOutcome = await uow.withTransaction(async (tx): Promise<
    | { ok: true; user: StoredUserRecord; session: AuthSessionRecord; rawRefresh: string }
    | { ok: false; error: AppError }
  > => {
    const session = await tx.sessions.findByRefreshTokenHash(presentedHash);

    if (!session) {
      // Reuse detection: check whether this token was already rotated out of an active family
      const reusedSession = await tx.sessions.findByPreviousTokenHash(presentedHash);
      if (reusedSession) {
        await tx.sessions.revokeFamily(reusedSession.tokenFamilyId, 'refresh_token_reuse_detected');
        await tx.audit.record({
          companyId: reusedSession.companyId,
          actorUserId: reusedSession.userId,
          actorEmail: 'unknown',
          actorRoleSnapshot: 'unknown',
          module: 'auth',
          action: 'TOKEN_REUSE_DETECTED',
          targetType: 'session_family',
          targetId: reusedSession.tokenFamilyId,
          severity: 'critical',
          ipAddress: meta.ipAddress,
          requestId: meta.requestId,
        });
        return {
          ok: false,
          error: new AppError({
            statusCode: 401,
            code: 'TOKEN_REUSE_DETECTED',
            message: 'Refresh token reuse detected. Your session family has been revoked for security.',
          }),
        };
      }

      return {
        ok: false,
        error: new AppError({
          statusCode: 401,
          code: 'TOKEN_INVALID',
          message: 'Refresh token is invalid or unrecognized.',
        }),
      };
    }

    if (session.revokedAt) {
      return {
        ok: false,
        error: new AppError({
          statusCode: 401,
          code: 'SESSION_REVOKED',
          message: 'Session has been revoked. Please sign in again.',
        }),
      };
    }

    if (new Date(session.expiresAt).getTime() <= Date.now()) {
      await tx.sessions.revokeSession(session.id, 'session_expired');
      return {
        ok: false,
        error: new AppError({
          statusCode: 401,
          code: 'TOKEN_EXPIRED',
          message: 'Session has expired. Please sign in again.',
        }),
      };
    }

    const user = await tx.users.findById(session.userId);
    if (!user || user.status !== 'active') {
      await tx.sessions.revokeSession(session.id, 'account_inactive');
      return {
        ok: false,
        error: new AppError({
          statusCode: 401,
          code: 'UNAUTHORIZED',
          message: 'Account is no longer active.',
        }),
      };
    }

    const newRawRefresh = generateOpaqueToken(48);
    const newHash = hashToken(newRawRefresh);
    const newExpiresAt = computeRefreshExpiryIso();
    const rotated = await tx.sessions.rotateToken(session.id, presentedHash, newHash, newExpiresAt);

    return { ok: true, user, session: rotated, rawRefresh: newRawRefresh };
  });

  if (!txOutcome.ok) {
    throw txOutcome.error;
  }

  return buildSessionBundle(txOutcome.user, txOutcome.session, txOutcome.rawRefresh);
}

export async function logoutSession(params: {
  sessionId?: string | null;
  rawRefreshToken?: string | null;
  actorEmail?: string;
  companyId?: string | null;
  actorUserId?: string | null;
  meta: SessionClientMeta;
}): Promise<void> {
  const repos = getRepositories();

  let targetSessionId = params.sessionId || null;
  if (!targetSessionId && params.rawRefreshToken) {
    const found = await repos.sessions.findByRefreshTokenHash(hashToken(params.rawRefreshToken));
    targetSessionId = found?.id || null;
  }

  if (targetSessionId) {
    await repos.sessions.revokeSession(targetSessionId, 'user_logout');
    await recordAuditEvent({
      companyId: params.companyId ?? null,
      actorUserId: params.actorUserId ?? null,
      actorEmail: params.actorEmail || 'unknown',
      actorRoleSnapshot: 'authenticated',
      module: 'auth',
      action: 'LOGOUT',
      targetType: 'session',
      targetId: targetSessionId,
      severity: 'info',
      ipAddress: params.meta.ipAddress,
      requestId: params.meta.requestId,
    });
  }
}

export async function requestPasswordReset(email: string, meta: SessionClientMeta): Promise<void> {
  const repos = getRepositories();
  const user = await repos.users.findByEmail(email);
  if (!user) return; // Prevent account enumeration

  const rawToken = generateOpaqueToken(32);
  await repos.actionTokens.create({
    userId: user.id,
    purpose: 'password_reset',
    tokenHash: hashToken(rawToken),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  });

  // Delivery hook goes to email provider when configured; never return raw reset token over HTTP
  await recordAuditEvent({
    companyId: user.companyId ?? null,
    actorUserId: user.id,
    actorEmail: user.email,
    actorRoleSnapshot: user.roleIds.join(','),
    module: 'auth',
    action: 'PASSWORD_RESET_REQUESTED',
    targetType: 'user',
    targetId: user.id,
    severity: 'info',
    ipAddress: meta.ipAddress,
    requestId: meta.requestId,
  });
}

export async function completePasswordReset(rawToken: string, newPassword: string, meta: SessionClientMeta): Promise<void> {
  const tokenHash = hashToken(rawToken);
  await assertPasswordNotCompromised(newPassword);
  const newHash = await hashPassword(newPassword);
  const uow = getUnitOfWork();

  await uow.withTransaction(async (tx) => {
    const tokenRecord = await tx.actionTokens.findValidByHash(tokenHash, 'password_reset');
    if (!tokenRecord) {
      throw new AppError({
        statusCode: 400,
        code: 'TOKEN_INVALID',
        message: 'Password reset link is invalid or expired.',
      });
    }

    await tx.users.updatePassword(tokenRecord.userId, newHash);
    await tx.actionTokens.markConsumed(tokenRecord.id);
    await tx.sessions.revokeAllForUser(tokenRecord.userId, 'password_reset');

    await tx.audit.record({
      companyId: null,
      actorUserId: tokenRecord.userId,
      actorEmail: 'password-reset',
      actorRoleSnapshot: 'user',
      module: 'auth',
      action: 'PASSWORD_RESET_COMPLETED',
      targetType: 'user',
      targetId: tokenRecord.userId,
      severity: 'warning',
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
  });
}

export async function activateInvitedAccount(
  rawToken: string,
  newPassword: string,
  meta: SessionClientMeta
): Promise<IssuedAuthBundle> {
  const tokenHash = hashToken(rawToken);
  await assertPasswordNotCompromised(newPassword);
  const passwordHash = await hashPassword(newPassword);
  const rawRefresh = generateOpaqueToken(48);
  const refreshHash = hashToken(rawRefresh);
  const refreshExpiresAt = computeRefreshExpiryIso();
  const uow = getUnitOfWork();

  const { user, session } = await uow.withTransaction(async (tx) => {
    const tokenRecord = await tx.actionTokens.findValidByHash(tokenHash, 'account_activate');
    if (!tokenRecord) {
      throw new AppError({
        statusCode: 400,
        code: 'TOKEN_INVALID',
        message: 'Account activation link is invalid or expired.',
      });
    }

    await tx.users.updatePassword(tokenRecord.userId, passwordHash);
    await tx.users.markEmailVerified(tokenRecord.userId);
    const updatedUser = await tx.users.updateStatus(tokenRecord.userId, 'active');
    await tx.actionTokens.markConsumed(tokenRecord.id);

    if (!updatedUser) {
      throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Invited user not found.' });
    }

    const createdSession = await tx.sessions.create({
      id: newUuid(),
      userId: updatedUser.id,
      companyId: updatedUser.companyId ?? null,
      refreshTokenHash: refreshHash,
      tokenFamilyId: newUuid(),
      previousTokenHash: null,
      device: meta.device,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      expiresAt: refreshExpiresAt,
    });

    await tx.audit.record({
      companyId: updatedUser.companyId ?? null,
      actorUserId: updatedUser.id,
      actorEmail: updatedUser.email,
      actorRoleSnapshot: updatedUser.roleIds.join(','),
      module: 'auth',
      action: 'ACCOUNT_ACTIVATED',
      targetType: 'user',
      targetId: updatedUser.id,
      severity: 'info',
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return { user: updatedUser, session: createdSession };
  });

  return buildSessionBundle(user, session, rawRefresh);
}

export async function getPermissionsSnapshot(companyId: string | null, roleIds: string[]) {
  const repos = getRepositories();
  const roles = await repos.roles.findByIds(companyId, roleIds);
  const access = resolveAccessFromRoles(roles);
  return {
    roles: access.roles,
    permissions: Array.from(access.permissions).sort(),
    modules: Array.from(access.modules).sort(),
    projectScope: access.projectScope,
  };
}

export async function listUserSessions(userId: string, currentSessionId: string) {
  const repos = getRepositories();
  const sessions = await repos.sessions.listActiveForUser(userId);
  return sessions.map((s) => ({
    id: s.id,
    device: s.device,
    lastActive: s.lastActiveAt,
    expiresAt: s.expiresAt,
    current: s.id === currentSessionId,
  }));
}

export async function revokeUserSession(userId: string, targetSessionId: string, meta: SessionClientMeta): Promise<void> {
  const repos = getRepositories();
  const session = await repos.sessions.findById(targetSessionId);
  if (!session || session.userId !== userId) {
    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Session not found.',
    });
  }
  await repos.sessions.revokeSession(targetSessionId, 'user_revoked');
  await recordAuditEvent({
    companyId: session.companyId,
    actorUserId: userId,
    actorEmail: 'authenticated-user',
    actorRoleSnapshot: 'user',
    module: 'auth',
    action: 'SESSION_REVOKED',
    targetType: 'session',
    targetId: targetSessionId,
    severity: 'info',
    ipAddress: meta.ipAddress,
    requestId: meta.requestId,
  });
}
