/**
 * Replaceable CONSTRUXA AI Provider Layer
 *
 * Strictly server-side: GEMINI_API_KEY never leaves the backend process.
 * Uses @google/genai Interactions API (model: 'gemini-helium', store: false).
 * Fails honestly with 503/502 when unconfigured or unreachable — never mocks AI responses.
 */

import { GoogleGenAI } from '@google/genai';
import { AppError } from '../../core/errors';
import { logger } from '../../core/logger';
import type { AiProposedAction, AiSourceClaim } from '../../../src/types/construxa';

export interface AiQueryInput {
  prompt: string;
  contextLabel: string;
  authorizedContextJson: string;
  userRoleSummary: string;
}

export interface AiStructuredAnswer {
  content: string;
  findings: string[];
  claims: AiSourceClaim[];
  proposedAction?: Omit<AiProposedAction, 'id' | 'status'>;
}

export interface AiRoleProposal {
  roleName: string;
  modules: string[];
  permissions: string[];
  rationale: string;
}

export interface AiProvider {
  readonly name: string;
  readonly isConfigured: boolean;
  answerQuery(input: AiQueryInput): Promise<AiStructuredAnswer>;
  proposeRole(description: string, availablePermissions: string[], availableModules: string[]): Promise<AiRoleProposal>;
}

const GEMINI_MODEL = 'gemini-helium';

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

class GeminiAiProvider implements AiProvider {
  readonly name = 'gemini';

  get isConfigured(): boolean {
    return Boolean(process.env.GEMINI_API_KEY?.trim());
  }

  private getClient(): GoogleGenAI {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      throw new AppError({
        statusCode: 503,
        code: 'SERVICE_UNAVAILABLE',
        message: 'AI service is not configured on the server (GEMINI_API_KEY missing).',
      });
    }
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  async answerQuery(input: AiQueryInput): Promise<AiStructuredAnswer> {
    const client = this.getClient();

    const schema = {
      type: 'object',
      properties: {
        content: { type: 'string' },
        findings: { type: 'array', items: { type: 'string' } },
        claims: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string' },
              kind: {
                type: 'string',
                enum: ['verified', 'user_provided', 'estimated', 'recommendation', 'missing'],
              },
            },
            required: ['label', 'kind'],
          },
        },
        proposedAction: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            actionType: {
              type: 'string',
              enum: ['create_task', 'prepare_material_request', 'draft_expense', 'generate_report', 'project_summary'],
            },
            reason: { type: 'string' },
            affectedProject: { type: 'string' },
            relevantData: { type: 'string' },
            expectedConsequence: { type: 'string' },
          },
          required: ['title', 'actionType', 'reason', 'affectedProject', 'relevantData', 'expectedConsequence'],
        },
      },
      required: ['content', 'findings', 'claims'],
    };

    try {
      const interaction = await client.interactions.create({
        model: GEMINI_MODEL,
        store: false,
        system_instruction:
          'You are CONSTRUXA AI, an enterprise construction operations analyst. ' +
          'Answer STRICTLY from the authorized workspace context JSON provided. ' +
          'Never invent financial totals, quantities, dates, approvals, or project facts that are missing from the context; ' +
          'explicitly mark missing data using claims with kind="missing". ' +
          'Never assume authority to modify records directly; only suggest a proposedAction for human approval when clearly helpful.',
        input:
          `User Role Summary: ${input.userRoleSummary}\n` +
          `Context Scope: ${input.contextLabel}\n` +
          `Authorized Workspace Data (JSON):\n${input.authorizedContextJson}\n\n` +
          `User Question: ${input.prompt}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
      });

      const text = (interaction as unknown as { output_text?: string }).output_text;
      if (!text) {
        throw new Error('Empty response received from Gemini Interactions API.');
      }

      const parsed = JSON.parse(extractJsonText(text)) as AiStructuredAnswer;
      return {
        content: parsed.content,
        findings: Array.isArray(parsed.findings) ? parsed.findings : [],
        claims: Array.isArray(parsed.claims) ? parsed.claims : [],
        ...(parsed.proposedAction ? { proposedAction: parsed.proposedAction } : {}),
      };
    } catch (err) {
      if (err instanceof AppError) throw err;
      logger.error('Gemini AI query failed', {
        errorMessage: err instanceof Error ? err.message : String(err),
      });
      throw new AppError({
        statusCode: 502,
        code: 'SERVICE_UNAVAILABLE',
        message: 'AI provider failed to process the request. Please try again later.',
      });
    }
  }

  async proposeRole(
    description: string,
    availablePermissions: string[],
    availableModules: string[]
  ): Promise<AiRoleProposal> {
    const client = this.getClient();

    const schema = {
      type: 'object',
      properties: {
        roleName: { type: 'string' },
        modules: { type: 'array', items: { type: 'string' } },
        permissions: { type: 'array', items: { type: 'string' } },
        rationale: { type: 'string' },
      },
      required: ['roleName', 'modules', 'permissions', 'rationale'],
    };

    try {
      const interaction = await client.interactions.create({
        model: GEMINI_MODEL,
        store: false,
        system_instruction:
          'You design least-privilege RBAC roles for CONSTRUXA construction companies. ' +
          'ONLY choose modules from the allowed modules list and permissions from the allowed permissions list.',
        input:
          `Allowed Modules: ${availableModules.join(', ')}\n` +
          `Allowed Permissions (caller possesses these): ${availablePermissions.join(', ')}\n` +
          `Role Description: ${description}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
      });

      const text = (interaction as unknown as { output_text?: string }).output_text;
      if (!text) {
        throw new Error('Empty response received from Gemini Interactions API.');
      }

      const parsed = JSON.parse(extractJsonText(text)) as AiRoleProposal;
      const permSet = new Set(availablePermissions);
      const modSet = new Set(availableModules);
      return {
        roleName: parsed.roleName,
        modules: (parsed.modules || []).filter((m) => modSet.has(m)),
        permissions: (parsed.permissions || []).filter((p) => permSet.has(p)),
        rationale: parsed.rationale,
      };
    } catch (err) {
      if (err instanceof AppError) throw err;
      logger.error('Gemini role proposal failed', {
        errorMessage: err instanceof Error ? err.message : String(err),
      });
      throw new AppError({
        statusCode: 502,
        code: 'SERVICE_UNAVAILABLE',
        message: 'AI provider failed to generate a role proposal. Please try again later.',
      });
    }
  }
}

let activeProvider: AiProvider = new GeminiAiProvider();

export function getAiProvider(): AiProvider {
  return activeProvider;
}

export function setAiProvider(provider: AiProvider): void {
  activeProvider = provider;
}

export function resetAiProvider(): void {
  activeProvider = new GeminiAiProvider();
}
