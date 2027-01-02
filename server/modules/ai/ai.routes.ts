import { Router } from 'express';
import { z } from 'zod';
import { sendSuccess } from '../../core/response';
import { authenticate } from '../../middleware/authenticate';
import { requireAnyPermission } from '../../middleware/authorize';
import { validateRequest } from '../../middleware/validate';
import { analyzeDocumentContent } from './ai.document';
import { loadConversationHistory } from './ai.memory';
import {
  buildAuthSnapshot,
  getAgentCapabilities,
  proposeRoleWithAgent,
  reviewApprovedAgentAction,
  runAgentQuery,
} from './ai.orchestrator';
import { listToolsForAuth } from './ai.tools';
import { getRepositories, isDatabaseConnected } from '../../repositories/registry';
import { AppError } from '../../core/errors';
import { clientAuditContext } from '../../core/helpers';
import { recordAuditEvent } from '../audit/audit.service';

export const aiRouter = Router();

aiRouter.use(authenticate);

const querySchema = z.object({
  prompt: z.string().trim().min(2).max(4000),
  projectId: z.string().trim().max(120).nullable().optional(),
  conversationId: z.string().trim().max(120).nullable().optional(),
});

const approveActionSchema = z.object({
  status: z.enum(['approved_queued', 'dismissed']),
});

const proposeRoleSchema = z.object({
  description: z.string().trim().min(5).max(1000),
});

const analyzeDocumentSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(3).max(150),
  sizeBytes: z.number().int().positive(),
  storageKey: z.string().trim().max(500).optional(),
  textContent: z.string().min(1).max(100_000),
  documentHint: z.string().trim().max(80).optional(),
  projectId: z.string().trim().max(120).nullable().optional(),
});

// GET /api/v1/ai/status — provider health, DB readiness, and authorized module/tool summary
aiRouter.get('/status', requireAnyPermission('ai.use'), (req, res) => {
  const capabilities = getAgentCapabilities(req.auth!);
  sendSuccess(res, capabilities, 'AI agent capabilities and status retrieved.');
});

// GET /api/v1/ai/tools — typed tools authorized for the caller
aiRouter.get('/tools', requireAnyPermission('ai.use'), (req, res) => {
  const tools = listToolsForAuth(buildAuthSnapshot(req.auth!));
  sendSuccess(res, tools, 'Authorized AI tools retrieved.');
});

// GET /api/v1/ai/messages — persistent conversation history (fails honestly with 503 if DB disconnected)
aiRouter.get('/messages', requireAnyPermission('ai.use'), async (req, res, next) => {
  try {
    if (!isDatabaseConnected()) {
      throw new AppError({
        statusCode: 503,
        code: 'DATABASE_NOT_CONNECTED',
        message: 'PostgreSQL database adapter is not connected. Persistent AI message history is unavailable.',
      });
    }
    const history = await loadConversationHistory(buildAuthSnapshot(req.auth!));
    sendSuccess(res, history.messages, 'AI conversation history retrieved.');
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/ai/query — central orchestrator entry point
aiRouter.post('/query', requireAnyPermission('ai.use'), validateRequest({ body: querySchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof querySchema>;
    const response = await runAgentQuery(req.auth!, {
      prompt: body.prompt,
      projectId: body.projectId,
      conversationId: body.conversationId,
      requestId: req.requestId ?? null,
      ipAddress: req.ip ?? null,
    });
    sendSuccess(
      res,
      response,
      response.persistent
        ? 'AI response generated and saved.'
        : 'AI response generated (non-persistent mode: PostgreSQL is not connected).'
    );
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/ai/documents/analyze — structured extraction for untrusted user-supplied document text
aiRouter.post(
  '/documents/analyze',
  requireAnyPermission('ai.use'),
  validateRequest({ body: analyzeDocumentSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof analyzeDocumentSchema>;

      // Enforce project scope if caller specified a projectId
      if (body.projectId && req.auth!.accountType === 'company' && req.auth!.companyId) {
        if (req.auth!.projectScope !== 'all' && !req.auth!.assignedProjectIds.includes(body.projectId)) {
          throw new AppError({
            statusCode: 403,
            code: 'FORBIDDEN',
            message: 'You cannot analyze documents against a project you are not assigned to.',
          });
        }
      }

      const result = await analyzeDocumentContent(body, {
        companyId: req.auth!.companyId,
        userId: req.auth!.userId,
      });

      if (isDatabaseConnected()) {
        await recordAuditEvent({
          ...clientAuditContext(req),
          module: 'ai',
          action: 'AI_DOCUMENT_ANALYZED',
          targetType: 'ai_document',
          targetId: result.responseId,
          severity: result.promptInjectionFlagged ? 'warning' : 'info',
          metadata: {
            fileName: body.fileName,
            mimeType: body.mimeType,
            documentType: result.documentType,
            promptInjectionFlagged: result.promptInjectionFlagged,
            requiresProfessionalVerification: result.requiresProfessionalVerification,
          },
        });
      }

      sendSuccess(res, result, 'Document analysis completed.');
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/ai/actions/:id/approve — idempotent human approval gate with policy revalidation
aiRouter.post(
  '/actions/:id/approve',
  requireAnyPermission('ai.use'),
  validateRequest({ body: approveActionSchema }),
  async (req, res, next) => {
    try {
      const { status } = req.body as z.infer<typeof approveActionSchema>;
      const updated = await reviewApprovedAgentAction(req.auth!, req.params.id, status, {
        requestId: req.requestId ?? null,
        ipAddress: req.ip ?? null,
      });
      sendSuccess(
        res,
        updated,
        `AI proposed action ${status === 'approved_queued' ? 'approved and queued' : 'dismissed'}.`
      );
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/ai/propose-role — requires BOTH settings.roles and ai.use; bounded to caller's own permissions
aiRouter.post(
  '/propose-role',
  requireAnyPermission('settings.roles'),
  requireAnyPermission('ai.use'),
  validateRequest({ body: proposeRoleSchema }),
  async (req, res, next) => {
    try {
      const { description } = req.body as z.infer<typeof proposeRoleSchema>;
      const proposal = await proposeRoleWithAgent(req.auth!, description);
      sendSuccess(res, proposal, 'AI role proposal generated. Review before creating the custom role.');
    } catch (err) {
      next(err);
    }
  }
);

// Re-export unused check removal guard — ensure getRepositories is not imported unnecessarily
void getRepositories;
