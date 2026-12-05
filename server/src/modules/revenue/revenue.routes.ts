import { Router } from 'express';
import { env } from '../../config/env.js';
import { orderRateLimit } from '../orders/order.rate-limit.js';
import { actor, requireAuth, requireRoles, sessionContext } from '../session/session.http.js';
import { createSessionService, type SessionService } from '../session/session.service.js';
import { createRevenueService, type RevenueService } from './revenue.service.js';
import { buildRevenueXlsx } from './revenue.xlsx.js';

export function createRevenueRouter(options: { session?: SessionService; service?: RevenueService } = {}) {
  if (Object.keys(options).length && env.NODE_ENV !== 'test') throw new Error('Revenue HTTP injection requires NODE_ENV=test.');
  const router = Router(), service = options.service ?? createRevenueService();
  router.use(requireAuth(options.session ?? createSessionService()), requireRoles('ADMIN'));
  router.use((_req, res, next) => { res.set({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' }); next(); });
  router.get('/', orderRateLimit(60), async (req, res) => res.json({ data: await service.report(req.query, actor(res), sessionContext(req, res)) }));
  router.get('/export', orderRateLimit(5), async (req, res) => {
    const report = await service.report(req.query, actor(res), sessionContext(req, res), true);
    const bytes = await buildRevenueXlsx(report);
    res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="maison-doree-revenue-${report.filter.from}-${report.filter.to}.xlsx"` }); res.send(bytes);
  });
  return router;
}
