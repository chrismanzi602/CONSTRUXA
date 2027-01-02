import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { buildCorsOptions } from './config/cors';
import { envConfig } from './config/env';
import { sendSuccess } from './core/response';
import { errorHandler, notFoundApiHandler } from './middleware/errorHandler';
import { generalApiLimiter } from './middleware/rateLimit';
import { requestIdMiddleware } from './middleware/requestId';
import { getAiProvider } from './modules/ai/ai.provider';
import { aiRouter } from './modules/ai/ai.routes';
import { approvalsRouter } from './modules/approvals/approvals.routes';
import { authRouter } from './modules/auth/auth.routes';
import { billingRouter } from './modules/billing/billing.routes';
import { communicationRouter } from './modules/communication/communication.routes';
import { companyRouter } from './modules/companies/companies.routes';
import { documentsRouter } from './modules/documents/documents.routes';
import { financeRouter } from './modules/finance/finance.routes';
import { auditLogsRouter, contractsRouter, risksRouter } from './modules/governance/governance.routes';
import { inventoryRouter } from './modules/inventory/inventory.routes';
import { leadsRouter } from './modules/leads/leads.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';
import { onboardingRouter } from './modules/onboarding/onboarding.routes';
import { procurementRouter, suppliersRouter } from './modules/procurement/procurement.routes';
import { professionalRouter } from './modules/professional/professional.routes';
import { projectsRouter } from './modules/projects/projects.routes';
import { qsRouter } from './modules/qs/qs.routes';
import { reportsRouter } from './modules/reports/reports.routes';
import { rolesRouter } from './modules/roles/roles.routes';
import {
  equipmentRouter,
  safetyIncidentsRouter,
  siteInstructionsRouter,
  siteReportsRouter,
} from './modules/siteOps/siteOps.routes';
import { tasksRouter } from './modules/tasks/tasks.routes';
import { employeesRouter, hrRouter, leaveRouter } from './modules/workforce/workforce.routes';
import { workspaceRouter } from './modules/workspace/workspace.routes';
import { getDatabaseAdapter } from './repositories/registry';

export function createApiApp(options?: { mountExtraRoutes?: (app: Express) => void }): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(requestIdMiddleware);

  // Security headers configured for AI Studio iframe compatibility (no X-Frame-Options: DENY)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginEmbedderPolicy: false,
    })
  );

  // Strict allowlisted CORS on /api/v1/*
  const corsMiddleware = cors(buildCorsOptions());
  app.use('/api/v1', corsMiddleware);
  app.use('/api/v1', express.json({ limit: '1mb' }));
  app.use('/api/v1', express.urlencoded({ extended: false, limit: '1mb' }));
  app.use('/api/v1', generalApiLimiter);

  // Health & readiness probe (never exposes secrets or DB credentials)
  app.get('/api/v1/health', async (_req, res, next) => {
    try {
      const db = await getDatabaseAdapter().healthCheck();
      sendSuccess(
        res,
        {
          service: 'CONSTRUXA Central API',
          apiVersion: 'v1',
          status: db.connected ? 'ready' : 'degraded_database_not_connected',
          database: {
            adapter: getDatabaseAdapter().name,
            connected: db.connected,
            details: db.details,
          },
          ai: getAiProvider().getHealth(),
          auth: {
            jwtSecretConfigured: envConfig.jwtSecretFromEnv,
            refreshCookieSecure: envConfig.cookieSecure,
          },
        },
        db.connected ? 'API is healthy and connected.' : 'API foundation is running. Database adapter is not connected yet.'
      );
    } catch (err) {
      next(err);
    }
  });

  // Phase 3 Auth & Session Management
  app.use('/api/v1/auth', authRouter);

  // Phase 4 Central Business API Modules
  app.use('/api/v1/leads', leadsRouter);
  app.use('/api/v1/onboarding', onboardingRouter);
  app.use('/api/v1/company', companyRouter);
  app.use('/api/v1/roles', rolesRouter);
  app.use('/api/v1/projects', projectsRouter);
  app.use('/api/v1/tasks', tasksRouter);
  app.use('/api/v1/finance', financeRouter);
  app.use('/api/v1/procurement', procurementRouter);
  app.use('/api/v1/suppliers', suppliersRouter);
  app.use('/api/v1/inventory', inventoryRouter);
  app.use('/api/v1/employees', employeesRouter);
  app.use('/api/v1/leave', leaveRouter);
  app.use('/api/v1/hr', hrRouter);
  app.use('/api/v1/site-reports', siteReportsRouter);
  app.use('/api/v1/safety-incidents', safetyIncidentsRouter);
  app.use('/api/v1/site-instructions', siteInstructionsRouter);
  app.use('/api/v1/equipment', equipmentRouter);
  app.use('/api/v1/qs', qsRouter);
  app.use('/api/v1/risks', risksRouter);
  app.use('/api/v1/contracts', contractsRouter);
  app.use('/api/v1/audit-logs', auditLogsRouter);
  app.use('/api/v1/documents', documentsRouter);
  app.use('/api/v1/messages', communicationRouter);
  app.use('/api/v1/notifications', notificationsRouter);
  app.use('/api/v1/approvals', approvalsRouter);
  app.use('/api/v1/reports', reportsRouter);
  app.use('/api/v1/ai', aiRouter);
  app.use('/api/v1/professional', professionalRouter);
  app.use('/api/v1/billing', billingRouter);
  app.use('/api/v1/workspace', workspaceRouter);

  // Optional extension hook (used by automated tests to mount RBAC probe routes)
  if (options?.mountExtraRoutes) {
    options.mountExtraRoutes(app);
  }

  // Allowlisted same-origin download routes for CONSTRUXA SQL migrations (no path traversal, no .env access)
  const ALLOWED_MIGRATION_FILES = new Set<string>([
    '001_identity_companies_rbac.sql',
    '002_projects_finance_procurement.sql',
    '003_inventory_workforce_site_qs.sql',
    '004_documents_approvals_comms_ai_billing_audit.sql',
    '005_indexes_triggers_and_guards.sql',
  ]);

  app.get('/api/v1/downloads/migrations.zip', (_req, res, next) => {
    const zipPath = path.resolve(process.cwd(), 'public', 'downloads', 'construxa-migrations.zip');
    if (!fs.existsSync(zipPath)) {
      res.status(404).json({ success: false, message: 'Migration archive not found.' });
      return;
    }
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.download(zipPath, 'construxa-migrations.zip', (err) => {
      if (err && !res.headersSent) {
        next(err);
      }
    });
  });

  app.get('/api/v1/downloads/migrations/:filename', (req, res, next) => {
    const { filename } = req.params;
    if (!ALLOWED_MIGRATION_FILES.has(filename)) {
      res.status(404).json({ success: false, message: 'Migration file not found.' });
      return;
    }
    const migrationsDir = path.resolve(process.cwd(), 'server', 'migrations');
    const filePath = path.resolve(migrationsDir, filename);
    if (!filePath.startsWith(`${migrationsDir}${path.sep}`) || !fs.existsSync(filePath)) {
      res.status(404).json({ success: false, message: 'Migration file not found.' });
      return;
    }
    res.setHeader('Content-Type', 'text/sql; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.download(filePath, filename, (err) => {
      if (err && !res.headersSent) {
        next(err);
      }
    });
  });

  // Catch-all for unknown /api/v1/* endpoints
  app.use('/api/v1', notFoundApiHandler);

  // Centralized error handler for API errors
  app.use('/api/v1', errorHandler);

  return app;
}
