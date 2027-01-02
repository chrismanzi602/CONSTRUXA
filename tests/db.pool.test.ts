import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { closePostgresPool, isDatabaseUrlConfigured, verifyPostgresConnection } from '../server/db/pool';

describe('PostgreSQL Pool Foundation — Fail-Safe Without DATABASE_URL', () => {
  it('reports unconfigured honestly without crashing or leaking credentials', async () => {
    const original = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      assert.equal(isDatabaseUrlConfigured(), false);
      const probe = await verifyPostgresConnection();
      assert.equal(probe.connected, false);
      assert.equal(probe.details, 'DATABASE_URL is not configured.');
      await closePostgresPool();
    } finally {
      if (original !== undefined) process.env.DATABASE_URL = original;
    }
  });

  it('reports unreachable localhost honestly without crashing in non-production', async () => {
    const originalUrl = process.env.DATABASE_URL;
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    process.env.DATABASE_URL = 'postgresql://127.0.0.1:1/construxa_test';
    try {
      await closePostgresPool();
      const probe = await verifyPostgresConnection();
      assert.equal(probe.connected, false);
      assert.match(probe.details, /unreachable|failed/i);
      await closePostgresPool();
    } finally {
      if (originalUrl !== undefined) process.env.DATABASE_URL = originalUrl;
      else delete process.env.DATABASE_URL;
      if (originalEnv !== undefined) process.env.NODE_ENV = originalEnv;
      else delete process.env.NODE_ENV;
    }
  });
});
