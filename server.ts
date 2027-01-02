import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { envConfig } from './server/config/env';
import { logger } from './server/core/logger';
import { createApiApp } from './server/app';
import {
  closePostgresPool,
  getPostgresPool,
  inspectDatabaseRoleSecurity,
  isDatabaseUrlConfigured,
  verifyPostgresConnection,
} from './server/db/pool';
import { createPostgresDatabaseAdapter } from './server/repositories/postgres';
import { getDatabaseAdapter, registerDatabaseAdapter } from './server/repositories/registry';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function bootstrap() {
  const app = createApiApp();

  if (!envConfig.jwtSecretFromEnv) {
    logger.warn('JWT_ACCESS_SECRET is not set — using an ephemeral in-memory signing key for development.');
  }

  if (isDatabaseUrlConfigured()) {
    const probe = await verifyPostgresConnection();
    if (probe.connected) {
      logger.info('PostgreSQL startup connectivity probe succeeded', {
        connected: true,
        latencyMs: probe.latencyMs,
      });
      const pool = getPostgresPool();
      if (pool) {
        const roleReport = await inspectDatabaseRoleSecurity(pool);
        if (roleReport.isPrivileged) {
          if (envConfig.dbEnforceRlsRole && !envConfig.dbAllowPrivilegedRole) {
            throw new Error(roleReport.warning || 'Runtime PostgreSQL role bypasses Row Level Security.');
          }
          logger.warn(roleReport.warning || 'Runtime PostgreSQL role has privileged RLS-bypass flags.', {
            currentUser: roleReport.currentUser,
            isSuperuser: roleReport.isSuperuser,
            bypassRls: roleReport.bypassRls,
          });
        } else {
          logger.info('PostgreSQL runtime role verified non-privileged (RLS enforced).', {
            currentUser: roleReport.currentUser,
          });
        }
        registerDatabaseAdapter(createPostgresDatabaseAdapter(pool));
        logger.info('PostgreSQL DatabaseAdapter registered as the active persistence layer.');
      }
    } else {
      logger.warn('PostgreSQL is configured but unreachable — keeping unconfigured adapter active (no fake fallback).', {
        latencyMs: probe.latencyMs,
        details: probe.details,
      });
    }
  }

  if (!getDatabaseAdapter().isConnected) {
    logger.warn('No PostgreSQL DatabaseAdapter registered — data-dependent /api/v1 endpoints will return 503 DATABASE_NOT_CONNECTED.');
  }

  if (envConfig.isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/v1')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(envConfig.port, '0.0.0.0', () => {
    logger.info('CONSTRUXA server started', {
      port: envConfig.port,
      env: envConfig.nodeEnv,
      apiPrefix: '/api/v1',
      databaseConnected: getDatabaseAdapter().isConnected,
    });
  });

  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal} — shutting down gracefully.`);
    server.close(async () => {
      await closePostgresPool();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('Fatal server bootstrap error', {
    errorMessage: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
