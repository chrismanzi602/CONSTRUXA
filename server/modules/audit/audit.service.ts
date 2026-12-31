import { logger } from '../../core/logger';
import type { AuditWriteInput } from '../../repositories/contracts';
import { getRepositories, isDatabaseConnected } from '../../repositories/registry';

/**
 * Records an immutable audit entry when a database adapter is connected.
 * Never throws inside secondary audit logging paths if the audit store itself
 * is temporarily unreachable — logs structured redacted metadata instead.
 */
export async function recordAuditEvent(entry: AuditWriteInput): Promise<void> {
  if (!isDatabaseConnected()) return;
  try {
    await getRepositories().audit.record(entry);
  } catch (err) {
    logger.error('Failed to persist audit event', {
      module: entry.module,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      errorMessage: err instanceof Error ? err.message : String(err),
    });
  }
}
