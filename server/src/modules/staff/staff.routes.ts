import { Router, type RequestHandler } from 'express';
import { assertEmailActionsEnabled } from '../../deployment/staging.js';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { authRateLimit } from '../../middlewares/auth-rate-limit.js';
import { actor, requireAuth, requireCsrf, requireRoles, sessionContext } from '../session/session.http.js';
import { createSessionService, type SessionService } from '../session/session.service.js';
import { createStaffService, type StaffService } from './staff.service.js';

export function createStaffRouter(options: { service?: StaffService; session?: SessionService } = {}) {
  if (Object.keys(options).length && env.NODE_ENV !== 'test') throw new Error('Staff HTTP test dependencies require NODE_ENV=test');
  const service = options.service ?? createStaffService(), session = options.session ?? createSessionService();
  const router = Router(), admin = Router();
  const emailEnabled: RequestHandler = (_request, _response, next) => { assertEmailActionsEnabled(); next(); };
  router.use('/auth/staff-invitation', (_request, _response, next) => { assertEmailActionsEnabled(); next(); });
  router.post('/auth/staff-invitation/accept', authRateLimit(), requireCsrf, async (request, response) => response.json({ data: await service.accept(request.body, sessionContext(request, response)) }));
  admin.use(authRateLimit(), requireAuth(session), requireRoles('ADMIN'));
  admin.get('/', async (request, response) => response.json({ data: await service.list(request.query, actor(response)) }));
  admin.post('/invitations', emailEnabled, requireCsrf, async (request, response) => response.status(202).json({ data: await service.invite(request.body, actor(response), sessionContext(request, response)) }));
  admin.post('/:id/invitation', emailEnabled, requireCsrf, async (request, response) => response.status(202).json({ data: await service.resend(z.uuid().parse(request.params.id), request.body, actor(response), sessionContext(request, response)) }));
  admin.patch('/:id', requireCsrf, async (request, response) => response.json({ data: await service.update(z.uuid().parse(request.params.id), request.body, actor(response), sessionContext(request, response)) }));
  router.use('/admin/staff', admin);
  return router;
}
