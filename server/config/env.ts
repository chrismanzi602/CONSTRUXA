import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

const isProd = process.env.NODE_ENV === 'production';

// Read signing secret strictly from server env; generate ephemeral CSPRNG fallback only for unconfigured non-prod sessions
const configuredJwtSecret = process.env.JWT_ACCESS_SECRET?.trim() || '';
const ephemeralDevSecret = configuredJwtSecret ? '' : crypto.randomBytes(32).toString('hex');

export interface ServerEnvConfig {
  nodeEnv: string;
  isProduction: boolean;
  port: number;
  appUrl: string;
  corsOrigins: string[];
  jwtAccessSecret: string;
  jwtSecretFromEnv: boolean;
  jwtIssuer: string;
  jwtAudience: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  refreshCookieName: string;
  cookieSecure: boolean;
  cookieSameSite: 'none' | 'lax' | 'strict';
  geminiApiKeyConfigured: boolean;
  databaseUrlConfigured: boolean;
  dbEnforceRlsRole: boolean;
  dbAllowPrivilegedRole: boolean;
  hibpPasswordCheckEnabled: boolean;
}

function parseOrigins(raw?: string): string[] {
  const defaults = ['http://localhost:3000', 'http://127.0.0.1:3000'];
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && /^https?:\/\//i.test(appUrl)) {
    defaults.push(appUrl.replace(/\/+$/, ''));
  }
  if (!raw?.trim()) return Array.from(new Set(defaults));
  const extra = raw
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter((o) => /^https?:\/\//i.test(o));
  return Array.from(new Set([...defaults, ...extra]));
}

const rawCookieSecure = process.env.COOKIE_SECURE?.trim().toLowerCase();
const cookieSecure =
  rawCookieSecure === 'true'
    ? true
    : rawCookieSecure === 'false'
    ? false
    : isProd || (process.env.APP_URL?.startsWith('https://') ?? false);

const rawSameSite = process.env.COOKIE_SAME_SITE?.trim().toLowerCase();
const cookieSameSite: 'none' | 'lax' | 'strict' =
  rawSameSite === 'strict'
    ? 'strict'
    : rawSameSite === 'lax'
    ? 'lax'
    : cookieSecure
    ? 'none'
    : 'lax';

export const envConfig: ServerEnvConfig = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: isProd,
  port: Number(process.env.PORT) || 3000,
  appUrl: (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  corsOrigins: parseOrigins(process.env.CORS_ALLOWED_ORIGINS),
  jwtAccessSecret: configuredJwtSecret || ephemeralDevSecret,
  jwtSecretFromEnv: Boolean(configuredJwtSecret),
  jwtIssuer: process.env.JWT_ISSUER?.trim() || 'construxa-api',
  jwtAudience: process.env.JWT_AUDIENCE?.trim() || 'construxa-clients',
  accessTokenTtlSeconds: Math.max(60, Number(process.env.ACCESS_TOKEN_TTL_SECONDS) || 900), // 15m default
  refreshTokenTtlDays: Math.max(1, Number(process.env.REFRESH_TOKEN_TTL_DAYS) || 7),
  refreshCookieName: process.env.REFRESH_COOKIE_NAME?.trim() || 'cx_refresh_token',
  cookieSecure,
  cookieSameSite,
  geminiApiKeyConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  databaseUrlConfigured: Boolean(process.env.DATABASE_URL?.trim()),
  dbEnforceRlsRole: isProd
    ? process.env.DB_ENFORCE_RLS_ROLE?.trim().toLowerCase() !== 'false'
    : process.env.DB_ENFORCE_RLS_ROLE?.trim().toLowerCase() === 'true',
  dbAllowPrivilegedRole: process.env.DB_ALLOW_PRIVILEGED_ROLE?.trim().toLowerCase() === 'true',
  hibpPasswordCheckEnabled: process.env.HIBP_PASSWORD_CHECK_ENABLED?.trim().toLowerCase() === 'true',
};

if (isProd && !envConfig.jwtSecretFromEnv) {
  throw new Error('FATAL: JWT_ACCESS_SECRET must be set in production environment.');
}
if (isProd && envConfig.jwtAccessSecret.length < 32) {
  throw new Error('FATAL: JWT_ACCESS_SECRET must be at least 32 characters long in production.');
}
