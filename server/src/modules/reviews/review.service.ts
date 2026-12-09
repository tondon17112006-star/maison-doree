import { randomUUID } from 'node:crypto';
import { accountAllowedInEnvironment } from '../../deployment/staging.js';
import { env } from '../../config/env.js';
import { getPrismaClient } from '../../config/prisma.js';
import type { Prisma, PrismaClient, Review } from '../../generated/prisma/client.js';
import { AppError } from '../../middlewares/error-handler.js';
import { acquireAuthLocks, authTransaction } from '../auth/auth.repository.js';
import type { AuthDatabase } from '../auth/auth.types.js';
import type { SessionActor, SessionContext } from '../session/session.types.js';
import { createReviewSchema, editReviewSchema, moderationSchema, privateReviewQuery, publicReviewQuery, reviewEditHours } from './review.validators.js';

export type ReviewDatabase = AuthDatabase & Pick<PrismaClient, 'review'>;
interface Options { db?: ReviewDatabase; now?: () => Date; editHours?: number }
const missing = () => new AppError(404, 'REVIEW_NOT_FOUND', 'Không tìm thấy đánh giá hoặc đơn hàng của bạn.');
const stale = () => new AppError(409, 'REVIEW_STALE', 'Đánh giá đã thay đổi. Tải lại trước khi thao tác.');
const notCompleted = () => new AppError(409, 'REVIEW_ORDER_INCOMPLETE', 'Chỉ đánh giá đơn hàng đã hoàn tất.');
const auditData = (r: Review) => ({ rating: r.rating, comment: r.comment, moderationStatus: r.moderationStatus, moderationReason: r.moderationReason, version: r.version });

export function createReviewService(options: Options = {}) {
  if (Object.keys(options).length && env.NODE_ENV !== 'test') throw new Error('Review dependency injection requires NODE_ENV=test.');
  const db = () => options.db ?? getPrismaClient(), now = options.now ?? (() => new Date());
  const hours = options.editHours ?? reviewEditHours();
  const deadline = (r: Review) => new Date(r.createdAt.getTime() + hours * 3600000);
  const ownDto = (r: Review) => ({ id: r.id, orderId: r.orderId, orderItemId: r.orderItemId, menuItemId: r.menuItemId, reviewType: r.reviewType, rating: r.rating, comment: r.comment, moderationStatus: r.moderationStatus, moderationReason: r.moderationReason, version: r.version, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString(), editableUntil: deadline(r).toISOString(), canEdit: now() < deadline(r) });
  async function identity(tx: Prisma.TransactionClient, actor: SessionActor, role: 'CUSTOMER' | 'ADMIN') {
    const user = await tx.user.findUnique({ where: { id: actor.user.id }, select: { id: true, roleCode: true, status: true, deletedAt: true, emailVerifiedAt: true, phoneVerifiedAt: true, isDemo: true } });
    if (!user || user.deletedAt || user.status !== 'ACTIVE' || (!user.emailVerifiedAt && !user.phoneVerifiedAt) || !accountAllowedInEnvironment(user, { ...process.env, NODE_ENV: env.NODE_ENV })) throw new AppError(401, 'REVIEW_AUTH_REQUIRED', 'Cần tài khoản đang hoạt động và đã xác minh.');
    if (user.roleCode !== role) throw new AppError(403, 'ROLE_FORBIDDEN', 'Bạn không có quyền thực hiện thao tác đánh giá này.');
  }
  async function ownerOrder(tx: Prisma.TransactionClient, id: string, actor: SessionActor) {
    await identity(tx, actor, 'CUSTOMER');
    const order = await tx.order.findFirst({ where: { id, customerId: actor.user.id }, select: { id: true, code: true, status: true, items: { select: { id: true, menuItemId: true, itemNameSnapshot: true }, orderBy: { id: 'asc' } } } });
    if (!order) throw missing();
    return order;
  }
  async function audit(tx: Prisma.TransactionClient, actor: SessionActor, row: Review, action: string, context: SessionContext, before?: Review) {
    await tx.auditLog.create({ data: { actorId: actor.user.id, action: `REVIEW.${action}`, entityType: 'Review', entityId: row.id, beforeJson: before ? JSON.stringify(auditData(before)) : null, afterJson: JSON.stringify(auditData(row)), reason: row.moderationReason, correlationId: context.requestId.slice(0, 100) || randomUUID() } });
  }
  async function write<T>(actor: SessionActor, orderId: string, rowId: string | null, work: (tx: Prisma.TransactionClient) => Promise<T>) {
    return authTransaction(db(), async tx => {
      await acquireAuthLocks(tx, [`review:order:${orderId.toLowerCase()}`, `session:user:${actor.user.id}`, ...(rowId ? [`review:row:${rowId.toLowerCase()}`] : [])]);
      return work(tx);
    });
  }
  return {
    async orderReviews(orderId: string, actor: SessionActor) {
      return authTransaction(db(), async tx => {
        const order = await ownerOrder(tx, orderId, actor);
        const rows = await tx.review.findMany({ where: { orderId, customerId: actor.user.id }, orderBy: { createdAt: 'asc' } });
        const targets = [{ reviewType: 'SERVICE', orderItemId: null, menuItemId: null, label: 'Trải nghiệm dịch vụ', review: rows.find(r => r.reviewType === 'SERVICE') }, ...order.items.map(item => ({ reviewType: 'DISH', orderItemId: item.id, menuItemId: item.menuItemId, label: item.itemNameSnapshot, review: rows.find(r => r.reviewType === 'DISH' && r.orderItemId?.toLowerCase() === item.id.toLowerCase()) }))];
        return { order: { id: order.id, code: order.code, status: order.status }, eligible: order.status === 'COMPLETED', editWindowHours: hours, targets: targets.map(t => ({ ...t, review: t.review ? ownDto(t.review) : null })) };
      });
    },
    async create(orderId: string, raw: unknown, actor: SessionActor, context: SessionContext) {
      const input = createReviewSchema.parse(raw);
      return write(actor, orderId, null, async tx => {
        const order = await ownerOrder(tx, orderId, actor);
        if (order.status !== 'COMPLETED') throw notCompleted();
        const item = input.reviewType === 'DISH' ? order.items.find(i => i.id.toLowerCase() === input.orderItemId?.toLowerCase()) : null;
        if (input.reviewType === 'DISH' && !item) throw new AppError(400, 'REVIEW_ITEM_INVALID', 'Chỉ đánh giá món thực sự nằm trong đơn của bạn.');
        const target = { customerId: actor.user.id, orderId, reviewType: input.reviewType, orderItemId: item?.id ?? null };
        if (await tx.review.findFirst({ where: target })) throw new AppError(409, 'REVIEW_DUPLICATE', 'Bạn đã đánh giá đối tượng này. Dùng chức năng sửa trong thời hạn cho phép.');
        // A durable per-account write budget, shared across application instances.
        if (await tx.review.count({ where: { customerId: actor.user.id, createdAt: { gte: new Date(now().getTime() - 3600000) } } }) >= 20) throw new AppError(429, 'REVIEW_RATE_LIMITED', 'Tối đa 20 đánh giá mỗi giờ. Vui lòng thử lại sau.');
        const row = await tx.review.create({ data: { ...target, menuItemId: item?.menuItemId ?? null, rating: input.rating, comment: input.comment, moderationStatus: 'PENDING', createdAt: now() } });
        await audit(tx, actor, row, 'CREATE', context);
        return ownDto(row);
      });
    },
    async edit(id: string, raw: unknown, actor: SessionActor, context: SessionContext) {
      const input = editReviewSchema.parse(raw);
      const original = await db().review.findUnique({ where: { id }, select: { orderId: true } });
      if (!original?.orderId) throw missing();
      return write(actor, original.orderId, id, async tx => {
        const order = await ownerOrder(tx, original.orderId!, actor);
        if (order.status !== 'COMPLETED') throw notCompleted();
        const row = await tx.review.findFirst({ where: { id, customerId: actor.user.id, orderId: order.id } });
        if (!row) throw missing();
        if (now() >= deadline(row)) throw new AppError(409, 'REVIEW_EDIT_EXPIRED', 'Đã hết thời hạn sửa đánh giá.');
        const edits = await tx.auditLog.count({ where: { actorId: actor.user.id, action: 'REVIEW.EDIT', createdAt: { gte: new Date(now().getTime() - 3600000) } } });
        if (edits >= 20) throw new AppError(429, 'REVIEW_RATE_LIMITED', 'Bạn sửa đánh giá quá thường xuyên. Vui lòng thử lại sau.');
        const changed = await tx.review.updateMany({ where: { id, version: input.version }, data: { rating: input.rating, comment: input.comment, moderationStatus: 'PENDING', moderationReason: null, version: { increment: 1 } } });
        if (changed.count !== 1) throw stale();
        const updated = await tx.review.findUniqueOrThrow({ where: { id } });
        await audit(tx, actor, updated, 'EDIT', context, row);
        return ownDto(updated);
      });
    },
    async list(raw: unknown, actor: SessionActor, admin = false) {
      const q = privateReviewQuery.parse(raw);
      return authTransaction(db(), async tx => {
        await identity(tx, actor, admin ? 'ADMIN' : 'CUSTOMER');
        const where: Prisma.ReviewWhereInput = { ...(admin ? {} : { customerId: actor.user.id }), ...(q.moderationStatus ? { moderationStatus: q.moderationStatus } : {}), ...(q.reviewType ? { reviewType: q.reviewType } : {}), ...(q.rating ? { rating: q.rating } : {}) };
        const rows = await tx.review.findMany({ where, skip: (q.page - 1) * q.pageSize, take: q.pageSize, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], include: { order: { select: { code: true } }, orderItem: { select: { itemNameSnapshot: true } }, customer: { select: { fullName: true, email: true } } } });
        return { data: rows.map(r => ({ ...ownDto(r), orderCode: r.order?.code ?? '', targetName: r.orderItem?.itemNameSnapshot ?? 'Trải nghiệm dịch vụ', ...(admin ? { customer: r.customer } : {}) })), total: await tx.review.count({ where }), page: q.page, pageSize: q.pageSize };
      });
    },
    async moderate(id: string, raw: unknown, actor: SessionActor, context: SessionContext) {
      const input = moderationSchema.parse(raw);
      const original = await db().review.findUnique({ where: { id }, select: { orderId: true } });
      if (!original?.orderId) throw missing();
      return write(actor, original.orderId, id, async tx => {
        await identity(tx, actor, 'ADMIN');
        const row = await tx.review.findUnique({ where: { id } });
        if (!row) throw missing();
        if (row.version !== input.version) throw stale();
        if (row.moderationStatus === input.moderationStatus) return ownDto(row);
        const changed = await tx.review.updateMany({ where: { id, version: input.version }, data: { moderationStatus: input.moderationStatus, moderationReason: input.reason || null, version: { increment: 1 } } });
        if (changed.count !== 1) throw stale();
        const updated = await tx.review.findUniqueOrThrow({ where: { id } });
        await audit(tx, actor, updated, 'MODERATE', context, row);
        return ownDto(updated);
      });
    },
    async published(slug: string | null, raw: unknown) {
      const q = publicReviewQuery.parse(raw);
      return authTransaction(db(), async tx => {
        const item = slug ? await tx.menuItem.findFirst({ where: { slug, deletedAt: null, category: { isActive: true, deletedAt: null } }, select: { id: true } }) : null;
        if (slug && !item) throw missing();
        const where: Prisma.ReviewWhereInput = { moderationStatus: 'PUBLISHED', ...(item ? { reviewType: 'DISH', menuItemId: item.id } : { reviewType: 'SERVICE' }) };
        const rows = await tx.review.findMany({ where, skip: (q.page - 1) * q.pageSize, take: q.pageSize, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], select: { id: true, rating: true, comment: true, createdAt: true } });
        const summary = await tx.review.aggregate({ where, _avg: { rating: true }, _count: { _all: true } });
        return { data: rows.map(r => ({ ...r, createdAt: r.createdAt.toISOString(), reviewerName: 'Khách hàng Maison Dorée' })), total: summary._count._all, averageRating: summary._avg.rating === null ? null : Math.round(summary._avg.rating * 10) / 10, page: q.page, pageSize: q.pageSize };
      });
    },
  };
}
export type ReviewService = ReturnType<typeof createReviewService>;
