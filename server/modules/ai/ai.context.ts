/**
 * CONSTRUXA AI — Authorized Context Engine
 *
 * Independently retrieves authorized context through backend tools using
 * verified req.auth state (never trusting frontend-supplied roles/tenants).
 */

import { isDatabaseConnected } from '../../repositories/registry';
import type { AuthSnapshot } from './ai.policy';
import type { IntelligenceModuleSpec } from './ai.intelligence';
import { runReadTool } from './ai.tools';
import type { ToolExecutionResult } from './ai.types';

export interface AuthorizedAgentContext {
  contextLabel: string;
  databaseStatus: 'connected' | 'disconnected';
  toolResults: ToolExecutionResult[];
  toolPayloads: Record<string, unknown>;
  authorizedContextJson: string;
  missingDataAreas: string[];
}

export async function buildAuthorizedAgentContext(
  auth: AuthSnapshot,
  activeModules: IntelligenceModuleSpec[],
  requestedProjectId?: string | null
): Promise<AuthorizedAgentContext> {
  const dbConnected = isDatabaseConnected();
  const toolIds = Array.from(new Set(activeModules.flatMap((m) => m.defaultTools)));

  // Always include authorized projects when company user has project view
  if (auth.accountType === 'company' && auth.permissions.has('projects.view') && !toolIds.includes('get_authorized_projects')) {
    toolIds.unshift('get_authorized_projects');
  }

  const toolResults: ToolExecutionResult[] = [];
  const toolPayloads: Record<string, unknown> = {};
  const missingDataAreas: string[] = [];

  for (const toolId of toolIds) {
    const result = await runReadTool(toolId, { auth, projectId: requestedProjectId });
    toolResults.push(result);
    if (result.status === 'ok' && result.data !== undefined) {
      toolPayloads[toolId] = result.data;
    } else if (result.status === 'unavailable') {
      missingDataAreas.push(`${toolId}: ${result.errorCode ?? 'DATABASE_NOT_CONNECTED'}`);
    }
  }

  let contextLabel =
    auth.accountType === 'company'
      ? 'Company Workspace'
      : auth.accountType === 'professional'
      ? 'Independent Engineer Portal'
      : 'Supplier Portal';

  const projects = toolPayloads.get_authorized_projects as Array<{ id: string; name: string }> | undefined;
  if (requestedProjectId && Array.isArray(projects) && projects[0]) {
    contextLabel = `Project: ${projects[0].name}`;
  } else if (!dbConnected) {
    contextLabel = `${contextLabel} (Database Disconnected — User-Provided Context Only)`;
  }

  const contextEnvelope = {
    accountType: auth.accountType,
    projectScope: auth.projectScope,
    databaseConnected: dbConnected,
    activeIntelligenceModules: activeModules.map((m) => m.id),
    authorizedData: toolPayloads,
    ...(missingDataAreas.length > 0 ? { unavailableData: missingDataAreas } : {}),
  };

  return {
    contextLabel,
    databaseStatus: dbConnected ? 'connected' : 'disconnected',
    toolResults,
    toolPayloads,
    authorizedContextJson: JSON.stringify(contextEnvelope),
    missingDataAreas,
  };
}
