/**
 * CONSTRUXA Central AI Agent — Canonical Type Contracts
 *
 * Strictly aligned with existing src/types/construxa.ts AiMessage shape so
 * ConstruxaAiPanel.tsx continues to render seamlessly while exposing richer
 * enterprise metadata (evidence, tool results, approval risk, uncertainty).
 */

import type {
  AccountType,
  AiMessage,
  AiProposedAction,
  AiSourceClaim,
  PermissionKey,
} from '../../../src/types/construxa';

export type AgentIntelligenceModuleId =
  | 'project'
  | 'financial'
  | 'cost'
  | 'procurement'
  | 'inventory'
  | 'workforce'
  | 'site_operations'
  | 'quantity_surveying'
  | 'risk_governance'
  | 'document'
  | 'executive'
  | 'professional_engineer';

export type AgentExecutionStage =
  | 'idle'
  | 'interpreting'
  | 'retrieving_context'
  | 'running_tools'
  | 'analyzing'
  | 'awaiting_approval'
  | 'executing'
  | 'completed'
  | 'unavailable';

export type AgentRiskLevel = 'low' | 'medium' | 'high' | 'critical';

export type AiErrorCategory =
  | 'PROVIDER_UNAVAILABLE'
  | 'INVALID_CREDENTIALS'
  | 'RATE_LIMITED'
  | 'MALFORMED_RESPONSE'
  | 'CONTEXT_UNAVAILABLE'
  | 'TOOL_EXECUTION_FAILURE';

export interface AgentEvidenceItem {
  source: string;
  reference?: string;
  excerpt: string;
  kind: AiSourceClaim['kind'];
}

export interface AgentToolDescriptor {
  id: string;
  name: string;
  description: string;
  requiredPermissions: PermissionKey[];
  allowedAccountTypes: AccountType[];
  companyScoped: boolean;
  projectScoped: boolean;
  requiresApproval: boolean;
  mutating: boolean;
  riskLevel: AgentRiskLevel;
  module: AgentIntelligenceModuleId;
}

export interface ToolExecutionResult {
  toolId: string;
  status: 'ok' | 'denied' | 'unavailable' | 'error';
  data?: unknown;
  summary: string;
  errorCode?: string;
  durationMs: number;
}

export interface PolicyEvaluationResult {
  allowed: boolean;
  requiresApproval: boolean;
  riskLevel: AgentRiskLevel;
  reason: string;
  requiredPermissions: PermissionKey[];
  separationOfDuties: boolean;
}

export interface PromptInjectionCheck {
  flagged: boolean;
  signals: string[];
}

export interface AgentModuleFinding {
  module: AgentIntelligenceModuleId;
  title: string;
  facts: string[];
  risks: string[];
  missingData: string[];
}

export interface AgentProposedAction extends AiProposedAction {
  riskLevel?: AgentRiskLevel;
  requiresApproval?: boolean;
  requiredPermissions?: PermissionKey[];
  idempotencyKey?: string;
}

export interface AgentMessageResponse extends AiMessage {
  responseId: string;
  conversationId: string;
  stage: AgentExecutionStage;
  summary?: string;
  evidence?: AgentEvidenceItem[];
  recommendations?: string[];
  missingInformation?: string[];
  modulesUsed?: AgentIntelligenceModuleId[];
  toolResults?: Array<{
    toolId: string;
    status: ToolExecutionResult['status'];
    summary: string;
    errorCode?: string;
  }>;
  confidence?: 'high' | 'medium' | 'low';
  requiresProfessionalVerification?: boolean;
  approvalRequired?: boolean;
  requiredPermissions?: PermissionKey[];
  databaseStatus?: 'connected' | 'disconnected';
  persistent?: boolean;
  provider?: string;
  model?: string;
  latencyMs?: number;
  proposedAction?: AgentProposedAction;
  warnings?: string[];
}

export interface AiDocumentAnalysisInput {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey?: string;
  textContent: string;
  documentHint?: string;
  projectId?: string | null;
}

export interface AiDocumentExtractionResult {
  responseId: string;
  documentType:
    | 'invoice'
    | 'quotation'
    | 'contract'
    | 'site_report'
    | 'boq'
    | 'specification'
    | 'drawing_note'
    | 'general';
  summary: string;
  extractedDates: string[];
  extractedQuantities: string[];
  extractedPrices: string[];
  keyEntities: string[];
  inconsistencies: string[];
  missingInformation: string[];
  claims: AiSourceClaim[];
  sourceReferences: Array<{ documentName: string; section?: string; excerpt: string }>;
  promptInjectionFlagged: boolean;
  requiresProfessionalVerification: boolean;
  provider: string;
  model: string;
}
