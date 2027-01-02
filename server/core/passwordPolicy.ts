/**
 * CONSTRUXA — Unified Password Strength & Compromised-Password Protection
 *
 * Designed for CONSTRUXA's custom scrypt + JWT auth system (no Supabase Auth dependency):
 * - Enforces consistent password policy across registration, onboarding, reset, and activation.
 * - Rejects commonly breached / predictable passwords via a local normalized blocklist.
 * - Optionally checks Have I Been Pwned Pwned Passwords k-anonymity range API when
 *   HIBP_PASSWORD_CHECK_ENABLED=true (only sends first 5 hex chars of SHA-1 hash; never plaintext).
 */

import crypto from 'node:crypto';
import { z } from 'zod';
import { AppError } from './errors';
import { logger } from './logger';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

// Normalized lowercase blocklist of high-frequency compromised & predictable passwords.
// Includes common base words and numeric/symbol suffixes often seen in breach corpuses.
const COMPROMISED_PASSWORD_BLOCKLIST = new Set<string>([
  'password',
  'password1',
  'password12',
  'password123',
  'password1234',
  'password12345',
  'password123!',
  'password@123',
  'password!123',
  'p@ssw0rd',
  'p@ssw0rd123',
  'p@ssword123',
  'passw0rd123',
  '1234567890',
  '12345678901',
  '123456789012',
  '0123456789',
  'qwerty1234',
  'qwerty12345',
  'qwertyuiop',
  'qwertyuiop1',
  'admin12345',
  'admin@1234',
  'admin123456',
  'administrator1',
  'welcome123',
  'welcome1234',
  'welcome@123',
  'letmein123',
  'letmein1234',
  'changeme123',
  'changeme1234',
  'iloveyou123',
  'monkey1234',
  'dragon1234',
  'master1234',
  'sunshine12',
  'football12',
  'baseball12',
  'superman12',
  'trustno123',
  'abc1234567',
  'abcd123456',
  '1q2w3e4r5t',
  '1qaz2wsx3edc',
  'zaq12wsx3edc',
  'construxa1',
  'construxa123',
  'construxa2025',
  'construxa2026',
  'construxa2027',
  'construction1',
  'construction123',
  'test123456',
  'testing123',
  'temp123456',
  'default123',
  'secret1234',
]);

// Base substrings that make a password trivially guessable if combined with only digits/years
const TRIVIAL_SEQUENCES = ['0123456789', '1234567890', 'abcdefghij', 'qwertyuiop'];

export function isLocallyCompromisedPassword(password: string, contextHints?: { email?: string; name?: string }): boolean {
  const normalized = password.trim().toLowerCase();
  if (COMPROMISED_PASSWORD_BLOCKLIST.has(normalized)) return true;

  // Reject passwords consisting of a single repeated character
  if (/^(.)\1+$/.test(password)) return true;

  // Reject pure keyboard/numeric sequences
  for (const seq of TRIVIAL_SEQUENCES) {
    if (normalized.includes(seq)) return true;
  }

  // Reject passwords containing the user's email local part (when >= 4 chars)
  if (contextHints?.email) {
    const localPart = contextHints.email.split('@')[0]?.trim().toLowerCase();
    if (localPart && localPart.length >= 4 && normalized.includes(localPart)) {
      return true;
    }
  }

  return false;
}

export const strongPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters long.`)
  .max(PASSWORD_MAX_LENGTH, `Password must not exceed ${PASSWORD_MAX_LENGTH} characters.`)
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter.')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter.')
  .regex(/[0-9]/, 'Password must contain at least one number.')
  .refine((val) => !isLocallyCompromisedPassword(val), {
    message: 'This password is too common or has appeared in known breaches. Choose a stronger, unique password.',
  });

/**
 * Checks the Have I Been Pwned k-anonymity range API using only the first 5 hex
 * characters of SHA-1(password). Never sends the full hash or plaintext password.
 *
 * Returns:
 *   { compromised: true, source: 'hibp', count: number } when matched in breach corpus
 *   { compromised: false, source: 'hibp' | 'local' | 'skipped' } otherwise
 */
export async function checkCompromisedPassword(
  password: string,
  contextHints?: { email?: string; name?: string }
): Promise<{ compromised: boolean; source: 'local' | 'hibp' | 'skipped'; count?: number }> {
  if (isLocallyCompromisedPassword(password, contextHints)) {
    return { compromised: true, source: 'local' };
  }

  if (process.env.HIBP_PASSWORD_CHECK_ENABLED?.trim().toLowerCase() !== 'true') {
    return { compromised: false, source: 'skipped' };
  }

  const sha1 = crypto.createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      method: 'GET',
      headers: {
        'Add-Padding': 'true',
        'User-Agent': 'CONSTRUXA-Password-Security-Check',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      logger.warn('HIBP range check returned non-OK status; falling back to local policy.', {
        status: response.status,
      });
      return { compromised: false, source: 'skipped' };
    }

    const body = await response.text();
    const lines = body.split(/\r?\n/);
    for (const line of lines) {
      const [hashSuffix, countStr] = line.split(':');
      if (hashSuffix?.trim().toUpperCase() === suffix) {
        const count = Number.parseInt(countStr?.trim() || '0', 10);
        if (count > 0) {
          return { compromised: true, source: 'hibp', count };
        }
      }
    }
    return { compromised: false, source: 'hibp' };
  } catch (err) {
    logger.warn('HIBP range check unreachable; continuing with local policy check.', {
      errorName: err instanceof Error ? err.name : 'UNKNOWN',
    });
    return { compromised: false, source: 'skipped' };
  } finally {
    clearTimeout(timeout);
  }
}

export async function assertPasswordNotCompromised(
  password: string,
  contextHints?: { email?: string; name?: string }
): Promise<void> {
  const result = await checkCompromisedPassword(password, contextHints);
  if (result.compromised) {
    throw new AppError({
      statusCode: 422,
      code: 'VALIDATION_ERROR',
      message: 'This password appears in known data breaches or is too predictable. Please choose a unique password.',
      fieldErrors: {
        password: 'Choose a stronger password that has not appeared in known breaches.',
      },
    });
  }
}
