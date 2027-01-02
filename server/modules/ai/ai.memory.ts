/**
 * CONSTRUXA AI — Conversation & Memory Engine
 *
 * Strictly scoped by (companyId, userId). Uses the typed repository layer when
 * PostgreSQL is connected, and degrades transparently to non-persistent mode
 * when PostgreSQL is disconnected — never fakes persistence.
 */

import type { AiMessage } from '../../../src/types/construxa';
import { getRepositories, isDatabaseConnected } from '../../repositories/registry';
import { redactSensitivePatterns, type AuthSnapshot } from './ai.policy';
import type { AgentMessageResponse } from './ai.types';

const MAX_RECENT_TURNS = 6;
const MAX_TURN_CHARS = 400;

export interface ConversationHistoryResult {
  messages: AiMessage[];
  persistent: boolean;
  databaseStatus: 'connected' | 'disconnected';
}

export async function loadConversationHistory(auth: AuthSnapshot): Promise<ConversationHistoryResult> {
  if (!isDatabaseConnected()) {
    return {
      messages: [],
      persistent: false,
      databaseStatus: 'disconnected',
    };
  }

  const messages = await getRepositories().ai.listMessages(auth.companyId, auth.userId);
  return {
    messages,
    persistent: true,
    databaseStatus: 'connected',
  };
}

export function buildConversationSummary(messages: AiMessage[]): string {
  if (messages.length === 0) return '';
  const recent = messages.slice(-MAX_RECENT_TURNS);
  return recent
    .map((m) => {
      const clean = redactSensitivePatterns(m.content).replace(/\s+/g, ' ').trim();
      const snippet = clean.length > MAX_TURN_CHARS ? `${clean.slice(0, MAX_TURN_CHARS)}...` : clean;
      return `${m.role.toUpperCase()}: ${snippet}`;
    })
    .join('\n');
}

export async function persistTurn(
  auth: AuthSnapshot,
  userPrompt: string,
  assistantPayload: AgentMessageResponse,
  contextLabel: string
): Promise<{
  userMessageId: string | null;
  assistantMessage: AgentMessageResponse;
  persistent: boolean;
}> {
  if (!isDatabaseConnected()) {
    return {
      userMessageId: null,
      assistantMessage: {
        ...assistantPayload,
        persistent: false,
        databaseStatus: 'disconnected',
      },
      persistent: false,
    };
  }

  const repos = getRepositories();
  const savedUser = await repos.ai.createMessage(auth.companyId, auth.userId, {
    role: 'user',
    content: redactSensitivePatterns(userPrompt),
    contextLabel,
  });

  const savedAssistant = await repos.ai.createMessage(auth.companyId, auth.userId, {
    role: 'assistant',
    content: assistantPayload.content,
    contextLabel,
    findings: assistantPayload.findings,
    claims: assistantPayload.claims,
    ...(assistantPayload.proposedAction ? { proposedAction: assistantPayload.proposedAction } : {}),
  });

  return {
    userMessageId: savedUser.id,
    assistantMessage: {
      ...assistantPayload,
      id: savedAssistant.id,
      timestamp: savedAssistant.timestamp,
      persistent: true,
      databaseStatus: 'connected',
    },
    persistent: true,
  };
}
