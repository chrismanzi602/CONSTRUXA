import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { envConfig } from './server/config/env';
import { logger } from './server/core/logger';
import { createApiApp } from './server/app';
import { getDatabaseAdapter } from './server/repositories/registry';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function bootstrap() {
  const app = createApiApp();

  if (!envConfig.jwtSecretFromEnv) {
    logger.warn('JWT_ACCESS_SECRET is not set — using an ephemeral in-memory signing key for development.');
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

  app.listen(envConfig.port, '0.0.0.0', () => {
    logger.info('CONSTRUXA server started', {
      port: envConfig.port,
      env: envConfig.nodeEnv,
      apiPrefix: '/api/v1',
      databaseConnected: getDatabaseAdapter().isConnected,
    });
  });
}

bootstrap().catch((err) => {
  logger.error('Fatal server bootstrap error', {
    errorMessage: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
