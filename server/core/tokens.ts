import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import type { AccountType } from '../../src/types/construxa';
import { envConfig } from '../config/env';
import { AppError } from './errors';
import { timingSafeEqualsString } from './crypto';

export interface AccessTokenPayload {
  sub: string; // userId
  sid: string; // sessionId
  cid: string | null; // companyId
  typ: AccountType;
  roles: string[];
  iss: string;
  aud: string;
  iat: number;
  nbf?: number;
  exp: number;
  jti: string;
}

const VALID_ACCOUNT_TYPES: ReadonlySet<AccountType> = new Set(['company', 'professional', 'supplier']);
const BASE64URL_REGEX = /^[A-Za-z0-9_-]+$/;

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(`${padded}${'='.repeat(padLen)}`, 'base64').toString('utf8');
}

function signHmacSha256(signingInput: string, secret: string): string {
  return base64UrlEncode(crypto.createHmac('sha256', secret).update(signingInput).digest());
}

export function signAccessToken(claims: {
  userId: string;
  sessionId: string;
  companyId: string | null;
  accountType: AccountType;
  roleIds: string[];
}): { token: string; expiresIn: number; expiresAt: string } {
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + envConfig.accessTokenTtlSeconds;

  const header = { alg: 'HS256', typ: 'JWT' };
  const payload: AccessTokenPayload = {
    sub: claims.userId,
    sid: claims.sessionId,
    cid: claims.companyId,
    typ: claims.accountType,
    roles: claims.roleIds,
    iss: envConfig.jwtIssuer,
    aud: envConfig.jwtAudience,
    iat: nowSec,
    exp: expSec,
    jti: crypto.randomUUID(),
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = signHmacSha256(signingInput, envConfig.jwtAccessSecret);

  return {
    token: `${signingInput}.${signature}`,
    expiresIn: envConfig.accessTokenTtlSeconds,
    expiresAt: new Date(expSec * 1000).toISOString(),
  };
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new AppError({
      statusCode: 401,
      code: 'TOKEN_INVALID',
      message: 'Malformed access token.',
    });
  }

  const [encodedHeader, encodedPayload, providedSig] = parts;
  if (
    !encodedHeader ||
    !encodedPayload ||
    !providedSig ||
    !BASE64URL_REGEX.test(encodedHeader) ||
    !BASE64URL_REGEX.test(encodedPayload) ||
    !BASE64URL_REGEX.test(providedSig)
  ) {
    throw new AppError({
      statusCode: 401,
      code: 'TOKEN_INVALID',
      message: 'Invalid access token encoding.',
    });
  }

  let header: { alg?: string; typ?: string };
  let payload: AccessTokenPayload;

  try {
    header = JSON.parse(base64UrlDecode(encodedHeader)) as { alg?: string; typ?: string };
    payload = JSON.parse(base64UrlDecode(encodedPayload)) as AccessTokenPayload;
  } catch {
    throw new AppError({
      statusCode: 401,
      code: 'TOKEN_INVALID',
      message: 'Invalid access token encoding.',
    });
  }

  if (!header || typeof header !== 'object' || header.alg !== 'HS256' || header.typ !== 'JWT') {
    throw new AppError({
      statusCode: 401,
      code: 'TOKEN_INVALID',
      message: 'Unsupported token signing algorithm.',
    });
  }

  const expectedSig = signHmacSha256(`${encodedHeader}.${encodedPayload}`, envConfig.jwtAccessSecret);
  if (!timingSafeEqualsString(providedSig, expectedSig)) {
    throw new AppError({
      statusCode: 401,
      code: 'TOKEN_INVALID',
      message: 'Access token signature verification failed.',
    });
  }

  if (!payload || typeof payload !== 'object') {
    throw new AppError({
      statusCode: 401,
      code: 'TOKEN_INVALID',
      message: 'Access token payload is invalid.',
    });
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= nowSec) {
    throw new AppError({
      statusCode: 401,
      code: 'TOKEN_EXPIRED',
      message: 'Access token has expired. Please refresh your session.',
    });
  }

  if (typeof payload.nbf === 'number' && (!Number.isFinite(payload.nbf) || payload.nbf > nowSec + 30)) {
    throw new AppError({
      statusCode: 401,
      code: 'TOKEN_INVALID',
      message: 'Access token is not yet valid.',
    });
  }

  if (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat) || payload.iat > nowSec + 30) {
    throw new AppError({
      statusCode: 401,
      code: 'TOKEN_INVALID',
      message: 'Access token issued-at claim is invalid.',
    });
  }

  if (payload.iss !== envConfig.jwtIssuer || payload.aud !== envConfig.jwtAudience) {
    throw new AppError({
      statusCode: 401,
      code: 'TOKEN_INVALID',
      message: 'Access token issuer or audience mismatch.',
    });
  }

  if (
    typeof payload.sub !== 'string' ||
    !payload.sub.trim() ||
    typeof payload.sid !== 'string' ||
    !payload.sid.trim() ||
    !(payload.cid === null || (typeof payload.cid === 'string' && payload.cid.trim().length > 0)) ||
    !VALID_ACCOUNT_TYPES.has(payload.typ) ||
    !Array.isArray(payload.roles) ||
    !payload.roles.every((r) => typeof r === 'string')
  ) {
    throw new AppError({
      statusCode: 401,
      code: 'TOKEN_INVALID',
      message: 'Access token contains invalid or missing required claims.',
    });
  }

  return payload;
}

export const REFRESH_COOKIE_PATH = '/api/v1/auth';

export function setRefreshCookie(res: Response, rawRefreshToken: string, expiresAtIso: string): void {
  const expiresDate = new Date(expiresAtIso);
  const parts = [
    `${envConfig.refreshCookieName}=${encodeURIComponent(rawRefreshToken)}`,
    `Path=${REFRESH_COOKIE_PATH}`,
    `Expires=${expiresDate.toUTCString()}`,
    `Max-Age=${Math.max(0, Math.floor((expiresDate.getTime() - Date.now()) / 1000))}`,
    'HttpOnly',
    `SameSite=${envConfig.cookieSameSite === 'none' ? 'None' : envConfig.cookieSameSite === 'strict' ? 'Strict' : 'Lax'}`,
  ];
  if (envConfig.cookieSecure) {
    parts.push('Secure');
    parts.push('Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearRefreshCookie(res: Response): void {
  const parts = [
    `${envConfig.refreshCookieName}=`,
    `Path=${REFRESH_COOKIE_PATH}`,
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'Max-Age=0',
    'HttpOnly',
    `SameSite=${envConfig.cookieSameSite === 'none' ? 'None' : envConfig.cookieSameSite === 'strict' ? 'Strict' : 'Lax'}`,
  ];
  if (envConfig.cookieSecure) {
    parts.push('Secure');
    parts.push('Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function extractRefreshCookie(req: Request): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  const pairs = header.split(';');
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx === -1) continue;
    const key = pair.slice(0, eqIdx).trim();
    if (key === envConfig.refreshCookieName) {
      const value = pair.slice(eqIdx + 1).trim();
      return value ? decodeURIComponent(value) : null;
    }
  }
  return null;
}
