import { Router } from 'express';
import { AppError } from '../../core/errors';
import { sendSuccess } from '../../core/response';
import { authenticate } from '../../middleware/authenticate';
import { getRepositories } from '../../repositories/registry';

export const notificationsRouter = Router();

notificationsRouter.use(authenticate);

notificationsRouter.get('/', async (req, res, next) => {
  try {
    const items = await getRepositories().notifications.list(req.auth!.companyId, req.auth!.userId);
    sendSuccess(res, items, 'Notifications retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// Static route BEFORE /:id/read
notificationsRouter.post('/read-all', async (req, res, next) => {
  try {
    const updatedCount = await getRepositories().notifications.markAllRead(req.auth!.companyId, req.auth!.userId);
    sendSuccess(res, { updatedCount }, 'All notifications marked as read.');
  } catch (err) {
    next(err);
  }
});

notificationsRouter.patch('/:id/read', async (req, res, next) => {
  try {
    const updated = await getRepositories().notifications.markRead(
      req.auth!.companyId,
      req.auth!.userId,
      req.params.id
    );
    if (!updated) {
      throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Notification not found.' });
    }
    sendSuccess(res, updated, 'Notification marked as read.');
  } catch (err) {
    next(err);
  }
});
