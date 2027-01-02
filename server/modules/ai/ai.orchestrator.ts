/**
 * CONSTRUXA Central AI Agent Orchestrator
 *
 * Coordinates authentication snapshot, prompt-injection screening, module
 * routing, authorized tool/context retrieval, deterministic pre-analysis,
 * memory trimming, replaceable AI provider invocation, deterministic policy
 * validation, idempotent human-approval gates, and audit logging.
 */

import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { AppError } from '../../core/errors';
import { shortCode } from '../../core/helpers';
import { logger } from '../../core/logger';
import { getRepositories, isDatabaseConnected } from '../../repositories/registry';
import { recordAuditEvent } from '../audit/audit.service';
import { buildAuthorizedAgentContext } from './ai.context';
import { ALLOWED_DOCUMENT_MIME_TYPES } from './ai.document';
import {
  getAuthorizedModules,
  routeIntelligenceModules,
  runDeterministicPreAnalysis,
} from './ai.intelligence';
import { buildConversationSummary, loadConversationHistory, persistTurn } from './ai.memory';
import {
  detectPromptInjectionSignals,
  evaluateActionPolicy,
  redactSensitivePatterns,
  validateAndSanitizeModelAnswer,
  type AuthSnapshot,
} from './ai.policy';
import { getAiProvider, type AiRoleProposal } from './ai.provider';
import { listToolsForAuth } from './ai.tools';
import type { AgentEvidenceItem, AgentMessageResponse } from './ai.types';

export function buildAuthSnapshot(auth: NonNullable<Request['auth']>): AuthSnapshot {
  return {
    userId: auth.userId,
    accountType: auth.accountType,
    companyId: auth.companyId,
    permissions: auth.permissions,
    modules: auth.modules,
    projectScope: auth.projectScope,
    assignedProjectIds: auth.assignedProjectIds,
    roleIds: auth.roles.map((r) => r.id),
  };
}

export interface AgentQueryInput {
  prompt: string;
  projectId?: string | null;
  conversationId?: string | null;
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function runAgentQuery(
  reqAuth: NonNullable<Request['auth']>,
  input: AgentQueryInput
): Promise<AgentMessageResponse> {
  const startTime = Date.now();
  const auth = buildAuthSnapshot(reqAuth);
  const provider = getAiProvider();

  if (!provider.isConfigured) {
    throw new AppError({
      statusCode: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'AI assistant is not configured on this server (missing GEMINI_API_KEY).',
      details: { aiErrorCategory: 'PROVIDER_UNAVAILABLE' },
    });
  }

  // Strictly enforce project scope when projectId is supplied
  if (input.projectId && auth.accountType === 'company' && auth.companyId) {
    if (auth.projectScope !== 'all' && !auth.assignedProjectIds.includes(input.projectId)) {
      throw new AppError({
        statusCode: 403,
        code: 'FORBIDDEN',
        message: 'You cannot query AI context for a project you are not assigned to.',
      });
    }
  }

  const injection = detectPromptInjectionSignals(input.prompt);
  if (injection.flagged) {
    logger.warn('Prompt injection signals detected in AI query', {
      userId: auth.userId,
      companyId: auth.companyId,
      signals: injection.signals,
      requestId: input.requestId,
    });
  }

  // 1. Route strictly within authorized intelligence modules
  const activeModules = routeIntelligenceModules(input.prompt, auth);
  const requiresProfessionalVerification = activeModules.some((m) => m.requiresProfessionalVerification);

  // 2. Build authorized workspace context through typed read-only tools
  const context = await buildAuthorizedAgentContext(auth, activeModules, input.projectId);

  // 3. Run deterministic pre-analysis on fetched authorized payloads
  const preFindings = runDeterministicPreAnalysis(activeModules, context.toolPayloads);
  const preSummary = preFindings
    .map((f) => {
      const parts: string[] = [];
      if (f.facts.length) parts.push(`Facts: ${f.facts.join(' ')}`);
      if (f.risks.length) parts.push(`Risks: ${f.risks.join(' ')}`);
      if (f.missingData.length) parts.push(`Missing: ${f.missingData.join(' ')}`);
      return `[${f.title}] ${parts.join(' | ')}`;
    })
    .join('\n');

  const moduleDirectives = [
    ...activeModules.map((m) => `- ${m.name}: ${m.directive}`),
    ...(preSummary ? ['', 'Deterministic Pre-Analysis (computed by backend):', preSummary] : []),
  ].join('\n');

  // 4. Load bounded conversation history (empty & non-persistent when DB is disconnected)
  const history = await loadConversationHistory(auth);
  const conversationSummary = buildConversationSummary(history.messages);

  // 5. Call active AI provider
  const userRoleSummary = reqAuth.roles.map((r) => r.name).join(', ') || auth.accountType;
  const sanitizedPrompt = redactSensitivePatterns(input.prompt);

  const rawAnswer = await provider.answerQuery({
    prompt: sanitizedPrompt,
    contextLabel: context.contextLabel,
    authorizedContextJson: context.authorizedContextJson,
    userRoleSummary,
    moduleDirectives,
    ...(conversationSummary ? { conversationSummary } : {}),
  });

  // 6. Validate and sanitize output through deterministic policy engine
  const validated = validateAndSanitizeModelAnswer(rawAnswer, auth, {
    databaseConnected: context.databaseStatus === 'connected',
    requiresProfessionalVerification,
  });

  // Merge missing data from tools and pre-analysis
  const missingInformation = Array.from(
    new Set([
      ...validated.missingInformation,
      ...context.missingDataAreas.map((m) => `Tool data unavailable (${m})`),
      ...preFindings.flatMap((f) => f.missingData),
    ])
  );

  const warnings = [...validated.warnings];
  if (injection.flagged) {
    warnings.unshift('Potential prompt-injection phrasing was detected and restricted to untrusted data.');
  }

  const evidence: AgentEvidenceItem[] = context.toolResults
    .filter((t) => t.status === 'ok')
    .map((t) => ({
      source: t.toolId,
      excerpt: t.summary,
      kind: 'verified',
    }));

  const responseId = `air_${randomUUID()}`;
  const conversationId = input.conversationId?.trim() || `conv_${auth.userId}`;
  const latencyMs = Date.now() - startTime;

  const proposedAction = validated.proposedAction
    ? {
        ...validated.proposedAction,
        id: shortCode('AIA'),
        status: 'pending_review' as const,
        idempotencyKey: `idem_${randomUUID()}`,
      }
    : undefined;

  const baseMessage: AgentMessageResponse = {
    id: responseId,
    responseId,
    conversationId,
    role: 'assistant',
    content: validated.content,
    timestamp: new Date().toISOString(),
    contextLabel: context.contextLabel,
    stage: proposedAction ? 'awaiting_approval' : 'completed',
    ...(validated.summary ? { summary: validated.summary } : {}),
    findings: validated.findings,
    claims: validated.claims,
    evidence,
    recommendations: validated.recommendations,
    missingInformation,
    modulesUsed: activeModules.map((m) => m.id),
    toolResults: context.toolResults.map((t) => ({
      toolId: t.toolId,
      status: t.status,
      summary: t.summary,
      ...(t.errorCode ? { errorCode: t.errorCode } : {}),
    })),
    confidence: validated.confidence,
    requiresProfessionalVerification,
    approvalRequired: Boolean(proposedAction?.requiresApproval),
    ...(proposedAction?.requiredPermissions ? { requiredPermissions: proposedAction.requiredPermissions } : {}),
    databaseStatus: context.databaseStatus,
    persistent: context.databaseStatus === 'connected',
    provider: provider.name,
    model: provider.model,
    latencyMs,
    ...(proposedAction ? { proposedAction } : {}),
    ...(warnings.length > 0 ? { warnings } : {}),
  };

  // 7. Persist turn only when DB is connected
  const persisted = await persistTurn(auth, input.prompt, baseMessage, context.contextLabel);

  // 8. Record redacted audit event when DB is connected
  if (isDatabaseConnected()) {
    await recordAuditEvent({
      companyId: reqAuth.companyId,
      actorUserId: reqAuth.userId,
      actorEmail: reqAuth.user.email,
      actorRoleSnapshot: reqAuth.user.roleIds.join(',') || reqAuth.accountType,
      requestId: input.requestId ?? null,
      ipAddress: input.ipAddress ?? null,
      module: 'ai',
      action: 'AI_QUERY_EXECUTED',
      targetType: 'ai_message',
      targetId: persisted.assistantMessage.id,
      severity: injection.flagged ? 'warning' : 'info',
      metadata: {
        contextLabel: context.contextLabel,
        modulesUsed: activeModules.map((m) => m.id),
        hasProposedAction: Boolean(proposedAction),
        promptInjectionFlagged: injection.flagged,
        provider: provider.name,
        model: provider.model,
        latencyMs,
      },
    });
  }

  return persisted.assistantMessage;
}

export async function reviewApprovedAgentAction(
  reqAuth: NonNullable<Request['auth']>,
  messageId: string,
  status: 'approved_queued' | 'dismissed',
  auditContext: { requestId?: string | null; ipAddress?: string | null }
) {
  if (!isDatabaseConnected()) {
    throw new AppError({
      statusCode: 503,
      code: 'DATABASE_NOT_CONNECTED',
      message: 'PostgreSQL database adapter is not connected. Action approvals require persistent storage.',
    });
  }

  const repos = getRepositories();
  const messages = await repos.ai.listMessages(reqAuth.companyId, reqAuth.userId);
  const existing = messages.find((m) => m.id === messageId);

  if (!existing || !existing.proposedAction) {
    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'AI proposed action message not found.',
    });
  }

  // Idempotency: prevent duplicate approval/dismissal processing
  if (existing.proposedAction.status !== 'pending_review') {
    throw new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: `AI proposed action has already been ${existing.proposedAction.status === 'approved_queued' ? 'approved' : 'dismissed'}.`,
    });
  }

  // Re-evaluate caller authorization deterministically before approving
  if (status === 'approved_queued') {
    const auth = buildAuthSnapshot(reqAuth);
    const policy = evaluateActionPolicy(auth, existing.proposedAction.actionType);
    if (!policy.allowed) {
      throw new AppError({
        statusCode: 403,
        code: 'FORBIDDEN',
        message: policy.reason,
      });
    }
  }

  const updated = await repos.ai.updateProposedActionStatus(
    reqAuth.companyId,
    reqAuth.userId,
    messageId,
    status
  );

  if (!updated) {
    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'AI proposed action message not found.',
    });
  }

  await recordAuditEvent({
    companyId: reqAuth.companyId,
    actorUserId: reqAuth.userId,
    actorEmail: reqAuth.user.email,
    actorRoleSnapshot: reqAuth.user.roleIds.join(',') || reqAuth.accountType,
    requestId: auditContext.requestId ?? null,
    ipAddress: auditContext.ipAddress ?? null,
    module: 'ai',
    action: status === 'approved_queued' ? 'AI_ACTION_APPROVED' : 'AI_ACTION_DISMISSED',
    targetType: 'ai_message',
    targetId: updated.id,
    severity: 'info',
    metadata: {
      actionType: existing.proposedAction.actionType,
      title: existing.proposedAction.title,
    },
  });

  return updated;
}

export async function proposeRoleWithAgent(
  reqAuth: NonNullable<Request['auth']>,
  description: string
): Promise<AiRoleProposal> {
  const provider = getAiProvider();
  if (!provider.isConfigured) {
    throw new AppError({
      statusCode: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'AI assistant is not configured on this server (missing GEMINI_API_KEY).',
      details: { aiErrorCategory: 'PROVIDER_UNAVAILABLE' },
    });
  }

  const cleanDescription = redactSensitivePatterns(description);
  const proposal = await provider.proposeRole(
    cleanDescription,
    Array.from(reqAuth.permissions),
    Array.from(reqAuth.modules)
  );

  // Double-enforce anti-escalation deterministically
  const callerPerms = reqAuth.permissions;
  const callerMods = reqAuth.modules;
  return {
    roleName: redactSensitivePatterns(proposal.roleName),
    modules: proposal.modules.filter((m) => callerMods.has(m as never)),
    permissions: proposal.permissions.filter((p) => callerPerms.has(p as never)),
    rationale: redactSensitivePatterns(proposal.rationale),
  };
}

export function getAgentCapabilities(reqAuth: NonNullable<Request['auth']>) {
  const auth = buildAuthSnapshot(reqAuth);
  const dbConnected = isDatabaseConnected();
  const providerHealth = getAiProvider().getHealth();

  return {
    provider: providerHealth,
    databaseStatus: dbConnected ? ('connected' as const) : ('disconnected' as const),
    persistentHistoryAvailable: dbConnected,
    authorizedModules: getAuthorizedModules(auth).map((m) => ({
      id: m.id,
      name: m.name,
      description: m.description,
      requiresProfessionalVerification: m.requiresProfessionalVerification,
    })),
    authorizedTools: listToolsForAuth(auth),
    supportedDocumentTypes: ALLOWED_DOCUMENT_MIME_TYPES,
  };
}
