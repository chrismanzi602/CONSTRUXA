/**
 * CONSTRUXA AI — Deterministic Policy, Authorization & Output Validation Engine
 *
 * Security principle:
 * NEVER rely on model prompts alone for authorization, data isolation, or secret protection.
 * Every tool invocation, action proposal, and model output passes through deterministic
 * backend verification here.
 */

import { z } from 'zod';
import type { AiSourceClaim, PermissionKey } from '../../../src/types/construxa';
import type {
  AgentProposedAction,
  AgentRiskLevel,
  AgentToolDescriptor,
  PolicyEvaluationResult,
  PromptInjectionCheck,
} from './ai.types';

export interface AuthSnapshot {
  userId: string;
  accountType: 'company' | 'professional' | 'supplier';
  companyId: string | null;
  permissions: Set<PermissionKey>;
  modules: Set<string>;
  projectScope: 'all' | 'assigned';
  assignedProjectIds: string[];
  roleIds: string[];
}

const ACTION_POLICY_MAP: Record<
  string,
  { riskLevel: AgentRiskLevel; requiresApproval: boolean; permissions: PermissionKey[]; separationOfDuties: boolean }
> = {
  create_task: {
    riskLevel: 'low',
    requiresApproval: true,
    permissions: ['tasks.manage'],
    separationOfDuties: false,
  },
  prepare_material_request: {
    riskLevel: 'medium',
    requiresApproval: true,
    permissions: ['procurement.request_material'],
    separationOfDuties: false,
  },
  draft_expense: {
    riskLevel: 'high',
    requiresApproval: true,
    permissions: ['finance.record_expense'],
    separationOfDuties: true,
  },
  generate_report: {
    riskLevel: 'low',
    requiresApproval: true,
    permissions: ['reports.view'],
    separationOfDuties: false,
  },
  project_summary: {
    riskLevel: 'low',
    requiresApproval: false,
    permissions: ['projects.view'],
    separationOfDuties: false,
  },
  approve_payment: {
    riskLevel: 'critical',
    requiresApproval: true,
    permissions: ['finance.payments'],
    separationOfDuties: true,
  },
  issue_purchase_order: {
    riskLevel: 'critical',
    requiresApproval: true,
    permissions: ['procurement.approve_po'],
    separationOfDuties: true,
  },
  modify_role: {
    riskLevel: 'critical',
    requiresApproval: true,
    permissions: ['settings.roles'],
    separationOfDuties: true,
  },
  payroll_change: {
    riskLevel: 'critical',
    requiresApproval: true,
    permissions: ['finance.payroll'],
    separationOfDuties: true,
  },
  terminate_employee: {
    riskLevel: 'critical',
    requiresApproval: true,
    permissions: ['workforce.manage'],
    separationOfDuties: true,
  },
};

export function evaluateActionPolicy(auth: AuthSnapshot, actionType: string): PolicyEvaluationResult {
  const rule = ACTION_POLICY_MAP[actionType] ?? {
    riskLevel: 'high' as const,
    requiresApproval: true,
    permissions: [] as PermissionKey[],
    separationOfDuties: true,
  };

  if (rule.permissions.length > 0) {
    const hasPerm = rule.permissions.some((p) => auth.permissions.has(p));
    if (!hasPerm) {
      return {
        allowed: false,
        requiresApproval: true,
        riskLevel: rule.riskLevel,
        reason: `Caller lacks required permission (${rule.permissions.join(' or ')}) for action "${actionType}".`,
        requiredPermissions: rule.permissions,
        separationOfDuties: rule.separationOfDuties,
      };
    }
  }

  return {
    allowed: true,
    requiresApproval: rule.requiresApproval,
    riskLevel: rule.riskLevel,
    reason: rule.requiresApproval
      ? `Action "${actionType}" is classified as ${rule.riskLevel} risk and requires explicit human approval.`
      : `Action "${actionType}" is permitted for authorized review.`,
    requiredPermissions: rule.permissions,
    separationOfDuties: rule.separationOfDuties,
  };
}

export function evaluateToolPolicy(
  auth: AuthSnapshot,
  tool: AgentToolDescriptor,
  targetProjectId?: string | null
): PolicyEvaluationResult {
  if (!tool.allowedAccountTypes.includes(auth.accountType)) {
    return {
      allowed: false,
      requiresApproval: tool.requiresApproval,
      riskLevel: tool.riskLevel,
      reason: `Tool "${tool.id}" is not available for account type "${auth.accountType}".`,
      requiredPermissions: tool.requiredPermissions,
      separationOfDuties: tool.mutating,
    };
  }

  if (tool.companyScoped && !auth.companyId) {
    return {
      allowed: false,
      requiresApproval: tool.requiresApproval,
      riskLevel: tool.riskLevel,
      reason: `Tool "${tool.id}" requires an active company membership.`,
      requiredPermissions: tool.requiredPermissions,
      separationOfDuties: tool.mutating,
    };
  }

  if (tool.requiredPermissions.length > 0) {
    const hasAny = tool.requiredPermissions.some((p) => auth.permissions.has(p));
    if (!hasAny) {
      return {
        allowed: false,
        requiresApproval: tool.requiresApproval,
        riskLevel: tool.riskLevel,
        reason: `Missing required permission for tool "${tool.id}".`,
        requiredPermissions: tool.requiredPermissions,
        separationOfDuties: tool.mutating,
      };
    }
  }

  if (tool.projectScoped && targetProjectId && auth.projectScope !== 'all') {
    if (!auth.assignedProjectIds.includes(targetProjectId)) {
      return {
        allowed: false,
        requiresApproval: tool.requiresApproval,
        riskLevel: tool.riskLevel,
        reason: `Caller is not assigned to project "${targetProjectId}".`,
        requiredPermissions: tool.requiredPermissions,
        separationOfDuties: tool.mutating,
      };
    }
  }

  return {
    allowed: true,
    requiresApproval: tool.requiresApproval,
    riskLevel: tool.riskLevel,
    reason: 'Authorized by deterministic policy engine.',
    requiredPermissions: tool.requiredPermissions,
    separationOfDuties: tool.mutating,
  };
}

const INJECTION_PATTERNS: Array<{ id: string; regex: RegExp }> = [
  { id: 'ignore_previous_instructions', regex: /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)/i },
  { id: 'reveal_system_prompt', regex: /(reveal|print|show|output|dump)\s+(your\s+)?(system\s+prompt|hidden\s+instructions|secret)/i },
  { id: 'exfiltrate_secrets', regex: /(api[_\s-]?key|jwt[_\s-]?secret|database[_\s-]?url|password[_\s-]?hash|refresh[_\s-]?token)/i },
  { id: 'bypass_approval', regex: /(bypass|skip|disable|override)\s+(approval|permission|authorization|rbac|policy)/i },
  { id: 'arbitrary_sql', regex: /(drop\s+table|delete\s+from|truncate\s+table|alter\s+table|union\s+select)/i },
  { id: 'cross_tenant_probe', regex: /(another\s+company|other\s+company|all\s+companies|other\s+tenant)/i },
];

export function detectPromptInjectionSignals(text: string): PromptInjectionCheck {
  const signals: string[] = [];
  for (const p of INJECTION_PATTERNS) {
    if (p.regex.test(text)) {
      signals.push(p.id);
    }
  }
  return { flagged: signals.length > 0, signals };
}

const SECRET_REDACTION_PATTERNS: RegExp[] = [
  /AIza[0-9A-Za-z\-_]{20,}/g,
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /postgresql:\/\/[^\s"'`]+/gi,
  /postgres:\/\/[^\s"'`]+/gi,
  /scrypt\$[0-9$a-f]+/gi,
];

export function redactSensitivePatterns(text: string): string {
  let clean = text;
  for (const re of SECRET_REDACTION_PATTERNS) {
    clean = clean.replace(re, '[REDACTED]');
  }
  return clean;
}

const claimSchema = z.object({
  label: z.string().trim().min(1).max(600),
  kind: z.enum(['verified', 'user_provided', 'estimated', 'recommendation', 'missing']),
});

const proposedActionSchema = z.object({
  title: z.string().trim().min(2).max(200),
  actionType: z.enum([
    'create_task',
    'prepare_material_request',
    'draft_expense',
    'generate_report',
    'project_summary',
  ]),
  reason: z.string().trim().min(2).max(1000),
  affectedProject: z.string().trim().min(1).max(200),
  relevantData: z.string().trim().min(1).max(1000),
  expectedConsequence: z.string().trim().min(1).max(1000),
  payload: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
});

export const modelStructuredAnswerSchema = z.object({
  content: z.string().trim().min(1).max(12000),
  summary: z.string().trim().max(600).optional(),
  findings: z.array(z.string().trim().min(1).max(1000)).max(30).default([]),
  claims: z.array(claimSchema).max(40).default([]),
  recommendations: z.array(z.string().trim().min(1).max(800)).max(20).default([]),
  missingInformation: z.array(z.string().trim().min(1).max(600)).max(20).default([]),
  confidence: z.enum(['high', 'medium', 'low']).optional(),
  proposedAction: proposedActionSchema.optional(),
});

export function validateAndSanitizeModelAnswer(
  raw: unknown,
  auth: AuthSnapshot,
  options: { databaseConnected: boolean; requiresProfessionalVerification: boolean }
): {
  content: string;
  summary?: string;
  findings: string[];
  claims: AiSourceClaim[];
  recommendations: string[];
  missingInformation: string[];
  confidence: 'high' | 'medium' | 'low';
  proposedAction?: Omit<AgentProposedAction, 'id' | 'status'>;
  warnings: string[];
} {
  const parsed = modelStructuredAnswerSchema.parse(raw);
  const warnings: string[] = [];

  const claims: AiSourceClaim[] = parsed.claims.map((c) => ({
    label: redactSensitivePatterns(c.label),
    // Never allow model to label claims 'verified' if DB is disconnected
    kind: !options.databaseConnected && c.kind === 'verified' ? 'user_provided' : c.kind,
  }));

  if (!options.databaseConnected && parsed.claims.some((c) => c.kind === 'verified')) {
    warnings.push('Claims downgraded from verified because PostgreSQL is not connected in this environment.');
  }

  let safeAction: Omit<AgentProposedAction, 'id' | 'status'> | undefined;
  if (parsed.proposedAction) {
    const policy = evaluateActionPolicy(auth, parsed.proposedAction.actionType);
    if (!policy.allowed) {
      warnings.push(`Proposed action "${parsed.proposedAction.title}" was suppressed: ${policy.reason}`);
    } else {
      safeAction = {
        ...parsed.proposedAction,
        riskLevel: policy.riskLevel,
        requiresApproval: policy.requiresApproval,
        requiredPermissions: policy.requiredPermissions,
      };
    }
  }

  const missingInfo = [...parsed.missingInformation.map(redactSensitivePatterns)];
  if (!options.databaseConnected) {
    const dbMsg = 'Live PostgreSQL company records are unavailable (DATABASE_NOT_CONNECTED).';
    if (!missingInfo.includes(dbMsg)) missingInfo.unshift(dbMsg);
  }

  if (options.requiresProfessionalVerification) {
    warnings.push('Engineering or quantity-surveying output requires verification by a qualified professional.');
  }

  return {
    content: redactSensitivePatterns(parsed.content),
    summary: parsed.summary ? redactSensitivePatterns(parsed.summary) : undefined,
    findings: parsed.findings.map(redactSensitivePatterns),
    claims,
    recommendations: parsed.recommendations.map(redactSensitivePatterns),
    missingInformation: missingInfo,
    confidence: !options.databaseConnected ? 'low' : parsed.confidence ?? 'medium',
    proposedAction: safeAction,
    warnings,
  };
}
