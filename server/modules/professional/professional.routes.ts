import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../core/errors';
import { roundMoney } from '../../core/helpers';
import { sendSuccess } from '../../core/response';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountTypes } from '../../middleware/authorize';
import { validateRequest } from '../../middleware/validate';
import { getRepositories } from '../../repositories/registry';

export const professionalRouter = Router();

professionalRouter.use(authenticate, requireAccountTypes('professional'));

const createEstimateSchema = z.object({
  projectName: z.string().trim().min(2).max(160),
  clientName: z.string().trim().min(2).max(160),
  elementType: z.string().trim().min(2).max(120),
  volumeOrArea: z.string().trim().min(1).max(80),
  estimatedCost: z.number().positive().max(1e12),
  notes: z.string().trim().max(2000).optional().default(''),
});

const respondInvitationSchema = z.object({
  status: z.enum(['accepted', 'declined']),
});

professionalRouter.get('/estimates', async (req, res, next) => {
  try {
    const items = await getRepositories().professional.listEstimates(req.auth!.userId);
    sendSuccess(res, items, 'Engineering estimates retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

professionalRouter.post('/estimates', validateRequest({ body: createEstimateSchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof createEstimateSchema>;
    const created = await getRepositories().professional.createEstimate(req.auth!.userId, {
      projectName: body.projectName,
      clientName: body.clientName,
      elementType: body.elementType,
      volumeOrArea: body.volumeOrArea,
      estimatedCost: roundMoney(body.estimatedCost),
      status: 'ai_draft_needs_review',
      notes: body.notes,
    });
    sendSuccess(res, created, 'Engineering estimate created.', 201);
  } catch (err) {
    next(err);
  }
});

professionalRouter.patch('/estimates/:id/verify', async (req, res, next) => {
  try {
    const updated = await getRepositories().professional.verifyEstimate(req.auth!.userId, req.params.id);
    if (!updated) {
      throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Engineering estimate not found.' });
    }
    sendSuccess(res, updated, 'Engineering estimate marked as verified.');
  } catch (err) {
    next(err);
  }
});

professionalRouter.get('/invitations', async (req, res, next) => {
  try {
    const items = await getRepositories().professional.listInvitations(req.auth!.userId);
    sendSuccess(res, items, 'Project invitations retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

professionalRouter.post(
  '/invitations/:id/respond',
  validateRequest({ body: respondInvitationSchema }),
  async (req, res, next) => {
    try {
      const { status } = req.body as z.infer<typeof respondInvitationSchema>;
      const updated = await getRepositories().professional.respondInvitation(req.auth!.userId, req.params.id, status);
      if (!updated) {
        throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Invitation not found.' });
      }
      sendSuccess(res, updated, `Invitation ${status}.`);
    } catch (err) {
      next(err);
    }
  }
);
