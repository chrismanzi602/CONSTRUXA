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
});
