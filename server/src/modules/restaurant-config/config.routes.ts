import { Router } from 'express';
import { env } from '../../config/env.js';
import { orderRateLimit } from '../orders/order.rate-limit.js';
import { actor, requireAuth, requireCsrf, requireRoles, sessionContext } from '../session/session.http.js';
import { createSessionService, type SessionService } from '../session/session.service.js';
import { createRestaurantConfigService, type RestaurantConfigService } from './config.service.js';

export function createRestaurantConfigRouter(options: { session?: SessionService; service?: RestaurantConfigService } = {}) {
  if (Object.keys(options).length && env.NODE_ENV !== 'test') throw new Error('Config HTTP injection requires NODE_ENV=test.');
  const router = Router(), service = options.service ?? createRestaurantConfigService();
  router.use(requireAuth(options.session ?? createSessionService()), requireRoles('ADMIN', 'STAFF'));
  router.use((_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
  router.get('/', orderRateLimit(60), async (_req,res) => res.json({ data: await service.get(actor(res)) }));
  router.use(requireRoles('ADMIN'), requireCsrf, orderRateLimit(30));
  for (const [path, kind] of [['areas','area'], ['tables','table'], ['closures','closure']] as const) {
    router.post(`/${path}`, async (req,res) => res.status(201).json({ data: await service.mutate(req.body, kind, actor(res), sessionContext(req,res)) }));
    router.patch(`/${path}/:id`, async (req,res) => res.json({ data: await service.mutate(req.body, kind, actor(res), sessionContext(req,res), req.params.id as string) }));
  }
  for (const kind of ['hours','policy'] as const) router.put(`/${kind}`, async (req,res) => res.json({ data: await service.mutate(req.body, kind, actor(res), sessionContext(req,res)) }));
  router.delete('/closures/:id', async (req,res) => res.json({ data: await service.mutate(req.body, 'remove', actor(res), sessionContext(req,res), req.params.id as string) }));
  return router;
}
