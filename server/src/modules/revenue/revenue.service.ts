import { env } from '../../config/env.js';
import { getPrismaClient } from '../../config/prisma.js';
import { AppError } from '../../middlewares/error-handler.js';
import { authTransaction } from '../auth/auth.repository.js';
import type { AuthDatabase } from '../auth/auth.types.js';
import type { SessionActor, SessionContext } from '../session/session.types.js';
import { readRevenue } from './revenue.repository.js';
import { revenueBounds, revenueQuery, revenueTimezone } from './revenue.validators.js';

export function createRevenueService(options: { db?: AuthDatabase } = {}) {
  if (Object.keys(options).length && env.NODE_ENV !== 'test') throw new Error('Revenue injection requires NODE_ENV=test.');
  return { async report(raw: unknown, actor: SessionActor, context: SessionContext, exporting = false) {
    const q = revenueQuery.parse(raw);
    return authTransaction(options.db ?? getPrismaClient(), async tx => {
      const user = await tx.user.findUnique({ where: { id: actor.user.id }, select: { status: true, roleCode: true, deletedAt: true, emailVerifiedAt: true, phoneVerifiedAt: true, isDemo: true } });
      if (!user || user.deletedAt || user.status !== 'ACTIVE' || (!user.emailVerifiedAt && !user.phoneVerifiedAt) || (env.NODE_ENV === 'production' && user.isDemo)) throw new AppError(401, 'UNAUTHORIZED', 'Phiên tài khoản không còn hợp lệ.');
      if (user.roleCode !== 'ADMIN') throw new AppError(403, 'ROLE_FORBIDDEN', 'Chỉ ADMIN được xem và xuất doanh thu.');
      const data = await readRevenue(tx, q, exporting), generatedAt = new Date().toISOString(), bounds = revenueBounds(q);
      await tx.auditLog.create({ data: { actorId: actor.user.id, action: exporting ? 'REVENUE.EXPORT' : 'REVENUE.VIEW', entityType: 'RevenueReport', entityId: `${q.from}:${q.to}`, afterJson: JSON.stringify({ ...q, ...data.summary, rowCount: exporting ? data.total : data.transactions.length, generatedAt }), correlationId: context.requestId.slice(0, 100) } });
      return { ...data, filter: { ...q, timezone: revenueTimezone, startUtc: bounds.start.toISOString(), endUtcExclusive: bounds.end.toISOString() }, generatedAt, page: q.page, pageSize: q.pageSize };
    });
  } };
}
export type RevenueService = ReturnType<typeof createRevenueService>;
export type RevenueReport = Awaited<ReturnType<RevenueService['report']>>;
