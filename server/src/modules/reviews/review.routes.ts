import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { authRateLimit } from '../../middlewares/auth-rate-limit.js';
import { orderRateLimit } from '../orders/order.rate-limit.js';
import { actor, requireAuth, requireCsrf, requireRoles, sessionContext } from '../session/session.http.js';
import { createSessionService, type SessionService } from '../session/session.service.js';
import { createReviewService, type ReviewService } from './review.service.js';

export function createReviewRouter(options: { session?: SessionService; service?: ReviewService } = {}) {
  if (Object.keys(options).length && env.NODE_ENV !== 'test') throw new Error('Review HTTP injection requires NODE_ENV=test.');
  const router = Router(), service = options.service ?? createReviewService(), auth = requireAuth(options.session ?? createSessionService());
  const customer = requireRoles('CUSTOMER'), admin = requireRoles('ADMIN'), writes = orderRateLimit(20), reads = orderRateLimit(120), publicLimit = authRateLimit();
  const id = (value: unknown) => z.uuid().parse(value);
  router.use(['/reviews', '/me/reviews', '/admin/reviews', '/orders/:id/reviews', '/menu-items/:slug/reviews'], (_req, res, next) => { res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }); next(); });
  router.get('/orders/:id/reviews', auth, customer, reads, async (req, res) => { z.object({}).strict().parse(req.query); res.json({ data: await service.orderReviews(id(req.params.id), actor(res)) }); });
  router.post('/orders/:id/reviews', auth, customer, requireCsrf, writes, async (req, res) => res.status(201).json({ data: await service.create(id(req.params.id), req.body, actor(res), sessionContext(req, res)) }));
  router.patch('/reviews/:id', auth, customer, requireCsrf, writes, async (req, res) => res.json({ data: await service.edit(id(req.params.id), req.body, actor(res), sessionContext(req, res)) }));
  router.get('/me/reviews', auth, customer, reads, async (req, res) => res.json(await service.list(req.query, actor(res))));
  router.get('/admin/reviews', auth, admin, reads, async (req, res) => res.json(await service.list(req.query, actor(res), true)));
  router.patch('/admin/reviews/:id/moderation', auth, admin, requireCsrf, writes, async (req, res) => res.json({ data: await service.moderate(id(req.params.id), req.body, actor(res), sessionContext(req, res)) }));
  router.get('/menu-items/:slug/reviews', publicLimit, async (req, res) => res.json(await service.published(z.string().max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).parse(req.params.slug), req.query)));
  router.get('/reviews/service', publicLimit, async (req, res) => res.json(await service.published(null, req.query)));
  return router;
}
