import type { DatabaseAdapter, RepositorySet, UnitOfWork } from './contracts';
import { unconfiguredDatabaseAdapter } from './unconfigured';

let activeAdapter: DatabaseAdapter = unconfiguredDatabaseAdapter;

/**
 * Called by server bootstrap once the database developer connects PostgreSQL.
 * Controllers and services read from getRepositories() / getUnitOfWork() exclusively.
 */
export function registerDatabaseAdapter(adapter: DatabaseAdapter): void {
  activeAdapter = adapter;
}

export function resetDatabaseAdapter(): void {
  activeAdapter = unconfiguredDatabaseAdapter;
}

export function getDatabaseAdapter(): DatabaseAdapter {
  return activeAdapter;
}

export function getRepositories(): RepositorySet {
  return activeAdapter.repositories;
}

export function getUnitOfWork(): UnitOfWork {
  return activeAdapter.unitOfWork;
}

export function isDatabaseConnected(): boolean {
  return activeAdapter.isConnected;
}
