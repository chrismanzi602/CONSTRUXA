import { Router } from 'express';
import { z } from 'zod';
import { sendSuccess } from '../../core/response';
import { runWithDbContext } from '../../db/context';
import { authRateLimiter } from '../../middleware/rateLimit';
import { validateRequest } from '../../middleware/validate';
import { getRepositories } from '../../repositories/registry';
import { recordAuditEvent } from '../audit/audit.service';

export const leadsRouter = Router();

const demoRequestSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180).transform((v) => v.toLowerCase()),
  company: z.string().trim().min(1).max(160).optional(),
  phone: z.string().trim().max(40).optional(),
  projectCount: z.string().trim().max(40).optional(),
  message: z.string().trim().max(2000).optional(),
});

const contactSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  email: z.string().trim().email().max(180).transform((v) => v.toLowerCase()),
  message: z.string().trim().min(5).max(2000),
});

// POST /api/v1/leads/demo-request (public, rate-limited)
leadsRouter.post('/demo-request', authRateLimiter, validateRequest({ body: demoRequestSchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof demoRequestSchema>;
    const lead = await runWithDbContext(
      { mode: 'public_lead', requestId: req.requestId ?? null },
      async () => {
        const created = await getRepositories().leads.create({
          type: 'demo_request',
          name: body.name,
          email: body.email,
          company: body.company,
          phone: body.phone,
          projectCount: body.projectCount,
          message: body.message,
          source: 'web_demo_form',
        });

        await recordAuditEvent({
          companyId: null,
          actorUserId: null,
          actorEmail: body.email,
          actorRoleSnapshot: 'public',
          module: 'leads',
          action: 'DEMO_REQUEST_SUBMITTED',
          targetType: 'lead',
          targetId: created.id,
          severity: 'info',
          ipAddress: req.ip || null,
          requestId: req.requestId || null,
        });

        return created;
      }
    );

    sendSuccess(res, { id: lead.id, type: lead.type }, 'Demo request submitted successfully.', 201);
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/leads/contact (public, rate-limited)
leadsRouter.post('/contact', authRateLimiter, validateRequest({ body: contactSchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof contactSchema>;
    const lead = await runWithDbContext(
      { mode: 'public_lead', requestId: req.requestId ?? null },
      () =>
        getRepositories().leads.create({
          type: 'contact',
          name: body.name || 'Website Visitor',
          email: body.email,
          message: body.message,
          source: 'web_contact_form',
        })
    );

    sendSuccess(res, { id: lead.id, type: lead.type }, 'Contact message received.', 201);
  } catch (err) {
    next(err);
  }
});
