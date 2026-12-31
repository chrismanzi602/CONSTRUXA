import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../core/errors';
import { sendSuccess } from '../../core/response';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountTypes, requireAnyPermission } from '../../middleware/authorize';
import { requireCompanyTenant } from '../../middleware/tenantScope';
import { validateRequest } from '../../middleware/validate';
import { getRepositories } from '../../repositories/registry';

export const communicationRouter = Router();

communicationRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant, requireAnyPermission('communication.view'));

const sendMessageSchema = z.object({
  text: z.string().trim().min(1).max(3000),
});

communicationRouter.get('/threads', async (req, res, next) => {
  try {
    const items = await getRepositories().communication.listThreads(req.auth!.companyId!);
    sendSuccess(res, items, 'Message threads retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

communicationRouter.post('/threads/:id', validateRequest({ body: sendMessageSchema }), async (req, res, next) => {
  try {
    const { text } = req.body as z.infer<typeof sendMessageSchema>;
    const updated = await getRepositories().communication.appendMessage(req.auth!.companyId!, req.params.id, {
      sender: req.auth!.user.name,
      role: req.auth!.user.title,
      text,
      timestamp: new Date().toISOString(),
    });
    if (!updated) {
      throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Message thread not found.' });
    }
    sendSuccess(res, updated, 'Message sent.', 201);
  } catch (err) {
    next(err);
  }
});
