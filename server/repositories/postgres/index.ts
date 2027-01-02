/**
 * CONSTRUXA — PostgreSQL DatabaseAdapter & RLS-Scoped Transactional UnitOfWork
 *
 * Security & pooling guarantees:
 * - Every query executed through the adapter repositories runs inside a transaction
 *   with all 7 transaction-local GUCs set via set_config(..., true) (is_local = true).
 * - If no verified DatabaseSecurityContext exists in AsyncLocalStorage, queries fail closed.
 * - Nested repository calls inside unitOfWork.withTransaction() share the checked-out
 *   client and never leak context across concurrent async requests.
 * - If context setup or ROLLBACK fails, the physical client socket is destroyed via
 *   client.release(true) so tainted connections never return to the pool.
 */

import type pg from 'pg';
import {
  SET_TX_CONTEXT_SQL,
  buildContextParams,
  getActiveTxClient,
  requireDbContext,
  runWithTxClient,
  validateSecurityContext,
  type DatabaseSecurityContext,
  type DatabaseSecurityContextInput,
} from '../../db/context';
import type { DatabaseAdapter, RepositorySet, UnitOfWork } from '../contracts';
import {
  createActionTokenRepository,
  createCompanyRepository,
  createLeadRepository,
  createRoleRepository,
  createSessionRepository,
  createUserRepository,
} from './authAndOrg';
import {
  createFinanceRepository,
  createInventoryRepository,
  createProcurementRepository,
  createWorkforceRepository,
} from './financeAndSupply';
import type { DbExecutor } from './helpers';
import {
  createAiRepository,
  createApprovalRepository,
  createAuditRepository,
  createCommunicationRepository,
  createDocumentRepository,
  createNotificationRepository,
  createProfessionalRepository,
} from './platformAndAi';
import {
  createGovernanceRepository,
  createProjectRepository,
  createQsRepository,
  createSiteOpsRepository,
  createTaskRepository,
} from './projectsAndOps';

export function buildRepositorySet(executor: DbExecutor): RepositorySet {
  return {
    users: createUserRepository(executor),
    sessions: createSessionRepository(executor),
    actionTokens: createActionTokenRepository(executor),
    leads: createLeadRepository(executor),
    companies: createCompanyRepository(executor),
    roles: createRoleRepository(executor),
    projects: createProjectRepository(executor),
    tasks: createTaskRepository(executor),
    finance: createFinanceRepository(executor),
    procurement: createProcurementRepository(executor),
    inventory: createInventoryRepository(executor),
    workforce: createWorkforceRepository(executor),
    siteOps: createSiteOpsRepository(executor),
    qs: createQsRepository(executor),
    governance: createGovernanceRepository(executor),
    documents: createDocumentRepository(executor),
    communication: createCommunicationRepository(executor),
    notifications: createNotificationRepository(executor),
    approvals: createApprovalRepository(executor),
    ai: createAiRepository(executor),
    professional: createProfessionalRepository(executor),
    audit: createAuditRepository(executor),
  };
}

/**
 * Applies all 7 transaction-local RLS GUCs on an already-open transaction client.
 */
export async function applyTransactionContext(
  client: DbExecutor,
  context: Readonly<DatabaseSecurityContext>
): Promise<void> {
  await client.query(SET_TX_CONTEXT_SQL, buildContextParams(context));
}

async function executeInScopedTransaction<T>(
  pool: pg.Pool,
  context: Readonly<DatabaseSecurityContext>,
  fn: (client: DbExecutor) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  let destroyClient = false;
  let began = false;

  try {
    await client.query('BEGIN');
    began = true;
    await applyTransactionContext(client, context);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    if (began) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // A failed ROLLBACK leaves transaction/GUC state uncertain — destroy the physical socket.
        destroyClient = true;
      }
    } else {
      destroyClient = true;
    }
    throw err;
  } finally {
    client.release(destroyClient);
  }
}

/**
 * Scoped DbExecutor that prevents direct autocommit pool queries without RLS context.
 * Reuses the active transaction client when inside unitOfWork.withTransaction();
 * otherwise wraps the single query in BEGIN -> set_config(..., true) -> query -> COMMIT.
 */
export function createScopedPoolExecutor(pool: pg.Pool): DbExecutor {
  return {
    async query<R extends pg.QueryResultRow = pg.QueryResultRow>(
      text: string,
      values?: unknown[]
    ): Promise<{ rows: R[]; rowCount: number | null }> {
      const context = requireDbContext();
      const activeTx = getActiveTxClient();
      if (activeTx) {
        return activeTx.query<R>(text, values);
      }
      return executeInScopedTransaction(pool, context, (client) => client.query<R>(text, values));
    },
  };
}

export function createPostgresUnitOfWork(pool: pg.Pool): UnitOfWork {
  return {
    async withTransaction<T>(fn: (repos: RepositorySet) => Promise<T>): Promise<T> {
      const context = requireDbContext();
      return executeInScopedTransaction(pool, context, async (client) => {
        const txRepos = buildRepositorySet(client);
        return runWithTxClient(client, context, () => fn(txRepos));
      });
    },
  };
}

/**
 * Helper for controlled flows (e.g., onboarding/registration) that open a transaction
 * under an explicitly validated DatabaseSecurityContext.
 */
export async function withExplicitTransactionContext<T>(
  pool: pg.Pool,
  contextInput: DatabaseSecurityContextInput,
  fn: (repos: RepositorySet) => Promise<T>
): Promise<T> {
  const context = validateSecurityContext(contextInput);
  return executeInScopedTransaction(pool, context, async (client) => {
    const txRepos = buildRepositorySet(client);
    return runWithTxClient(client, context, () => fn(txRepos));
  });
}

export function createPostgresDatabaseAdapter(pool: pg.Pool): DatabaseAdapter {
  const scopedExecutor = createScopedPoolExecutor(pool);
  const repositories = buildRepositorySet(scopedExecutor);
  const unitOfWork = createPostgresUnitOfWork(pool);

  return {
    name: 'postgresql',
    isConnected: true,
    repositories,
    unitOfWork,
    async healthCheck() {
      const start = Date.now();
      try {
        // Health probe only checks connectivity; never accesses user or tenant tables.
        await pool.query('SELECT 1');
        return {
          connected: true,
          latencyMs: Date.now() - start,
          details: 'PostgreSQL active (SELECT 1 succeeded).',
        };
      } catch (err) {
        const code = (err as { code?: string }).code ?? 'CONNECTION_FAILED';
        return {
          connected: false,
          latencyMs: Date.now() - start,
          details: `PostgreSQL health check failed (${code}).`,
        };
      }
    },
  };
}
