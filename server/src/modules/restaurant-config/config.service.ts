import { createHash } from 'node:crypto';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { accountAllowedInEnvironment } from '../../deployment/staging.js';
import { getPrismaClient } from '../../config/prisma.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../middlewares/error-handler.js';
import { acquireAuthLocks, authTransaction } from '../auth/auth.repository.js';
import type { AuthDatabase } from '../auth/auth.types.js';
import { blocking, fitsOpeningHours, policyLimits, readPolicy } from '../reservations/reservation.rules.js';
import type { SessionActor, SessionContext } from '../session/session.types.js';
import { commands } from './config.validators.js';

type Tx = Prisma.TransactionClient;
const missing = () => new AppError(404, 'CONFIG_NOT_FOUND', 'Không tìm thấy cấu hình.');
const conflict = (message: string) => new AppError(409, 'CONFIG_IN_USE', message);
const stale = () => new AppError(409, 'CONFIG_CHANGED', 'Cấu hình đã thay đổi. Tải lại và kiểm tra trước khi lưu.');
const liveWhere = (now: Date): Prisma.ReservationWhereInput => ({ status: { in: blocking }, OR: [{ status: 'SEATED' }, { endsAt: { gt: now } }] });
const openOrder: Prisma.OrderWhereInput = { status: { notIn: ['COMPLETED', 'CANCELLED'] } };
async function identity(tx: Tx, actor: SessionActor, write: boolean) {
  const u = await tx.user.findUnique({ where: { id: actor.user.id } });
  if (!u || u.deletedAt || u.status !== 'ACTIVE' || (!u.emailVerifiedAt && !u.phoneVerifiedAt) || !accountAllowedInEnvironment(u, { ...process.env, NODE_ENV: env.NODE_ENV })) throw new AppError(401, 'UNAUTHORIZED', 'Phiên tài khoản không còn hợp lệ.');
  if (!(write ? ['ADMIN'] : ['ADMIN', 'STAFF']).includes(u.roleCode)) throw new AppError(403, 'ROLE_FORBIDDEN', 'Bạn không có quyền quản lý cấu hình nhà hàng.');
}
async function read(tx: Tx) {
  const areas = await tx.diningArea.findMany({ where: { deletedAt: null }, orderBy: { id: 'asc' } });
  const tables = await tx.restaurantTable.findMany({ where: { deletedAt: null }, orderBy: { id: 'asc' }, include: { _count: { select: { reservations: true, orders: true } } } });
  const hours = await tx.restaurantHour.findMany({ orderBy: { dayOfWeek: 'asc' } });
  const closures = await tx.restaurantClosure.findMany({ orderBy: { id: 'asc' } });
  const settings = await tx.restaurantSetting.findMany({ where: { key: { in: Object.keys(policyLimits).map(k => `booking.${k}`) } }, orderBy: { key: 'asc' } });
  const revision = createHash('sha256').update(JSON.stringify({ areas, tables: tables.map(t => ({ ...t, _count: undefined })), hours, closures, settings })).digest('hex');
  return { areas, tables, hours, closures, settings, revision };
}
type State = Awaited<ReturnType<typeof read>>;
function publicState(s: State) {
  return { revision: s.revision, timezone: 'Asia/Ho_Chi_Minh',
    areas: s.areas.map(a => ({ id: a.id, code: a.code, name: a.name, description: a.description, isActive: a.isActive, sortOrder: a.sortOrder, version: a.version })),
    tables: s.tables.map(t => ({ id: t.id, code: t.code, areaId: t.areaId, capacity: t.capacity, minPartySize: t.minPartySize, status: t.status, version: t.version, codeLocked: t._count.reservations + t._count.orders > 0 })),
    hours: s.hours.map(h => ({ dayOfWeek: h.dayOfWeek, opensAtLocal: h.opensAtLocal, closesAtLocal: h.closesAtLocal, closesNextDay: h.closesNextDay, isClosed: h.isClosed })),
    closures: s.closures.map(c => ({ id: c.id, areaId: c.areaId, startsAt: c.startsAt.toISOString(), endsAt: c.endsAt.toISOString(), reason: c.reason })),
    policy: readPolicy(s.settings), policyLimits, developmentPolicy: s.settings.some(s => s.isDemo),
  };
}

export function createRestaurantConfigService(options: { db?: AuthDatabase; now?: () => Date } = {}) {
  if (Object.keys(options).length && env.NODE_ENV !== 'test') throw new Error('Config injection requires NODE_ENV=test.');
  const now = options.now ?? (() => new Date());
  const run = <T>(work: (tx: Tx) => Promise<T>) => authTransaction(options.db ?? getPrismaClient(), async tx => {
    // Same coordinator AND lock order as Booking / Orders: no config writer can race a checkout.
    await acquireAuthLocks(tx, ['reservation:write']);
    await acquireAuthLocks(tx, ['order:write']);
    return work(tx);
  });
  const mutate = (raw: unknown, kind: keyof typeof commands, actor: SessionActor, context: SessionContext, id?: string) => {
    if (id) z.uuid().parse(id);
    const common = commands[kind].parse(raw);
    // Keep command discrimination explicit: schemas are strict and do not accept arbitrary setting keys.
    return run(async tx => {
      await identity(tx, actor, true);
      const before = await read(tx);
      if (common.revision !== before.revision) throw stale();
      let old: unknown, after: unknown = null, entityId = id ?? kind;
      if (kind === 'area') {
        const { values, version } = commands.area.parse(raw), row = id ? before.areas.find(a => a.id.toLowerCase() === id.toLowerCase()) : undefined;
        if (id && !row) throw missing();
        if (row && row.version !== version) throw stale();
        if (row && row.code !== values.code) throw conflict('Mã khu vực đã tạo không được đổi; có thể sửa tên và mô tả.');
        if (await tx.diningArea.count({ where: { code: values.code, ...(id ? { id: { not: id } } : {}) } })) throw new AppError(409, 'AREA_CODE_EXISTS', 'Mã khu vực đã tồn tại.');
        if (row && row.isActive && !values.isActive && (await tx.reservation.count({ where: { ...liveWhere(now()), areaId: row.id } }) || await tx.order.count({ where: { ...openOrder, table: { areaId: row.id } } }))) throw conflict('Khu vực còn đặt bàn hoặc đơn đang phục vụ. Hãy xử lý trước khi ẩn.');
        old = row ?? null;
        const changed = !row || Object.entries(values).some(([k, v]) => row[k as keyof typeof row] !== v);
        if (!changed) return publicState(before);
        const saved = row ? await tx.diningArea.update({ where: { id: row.id, version: row.version }, data: { ...values, version: { increment: 1 } } }) : await tx.diningArea.create({ data: values });
        after = saved; entityId = saved.id;
      } else if (kind === 'table') {
        const { values, version } = commands.table.parse(raw), row = id ? before.tables.find(t => t.id.toLowerCase() === id.toLowerCase()) : undefined;
        if (id && !row) throw missing();
        if (row && row.version !== version) throw stale();
        if (!before.areas.some(a => a.id.toLowerCase() === values.areaId.toLowerCase() && a.isActive)) throw conflict('Chọn khu vực đang hoạt động.');
        if (await tx.restaurantTable.count({ where: { code: values.code, ...(id ? { id: { not: id } } : {}) } })) throw new AppError(409, 'TABLE_CODE_EXISTS', 'Mã bàn đã tồn tại.');
        const changed = !row || Object.entries(values).some(([k, v]) => row[k as keyof typeof row] !== v);
        if (!changed) return publicState(before);
        if (row) {
          if (row.code !== values.code && row._count.reservations + row._count.orders > 0) throw conflict('Bàn đã có lịch sử sử dụng nên không được đổi mã.');
          if (await tx.reservationTable.count({ where: { tableId: row.id, reservation: liveWhere(now()) } }) || await tx.order.count({ where: { ...openOrder, tableId: row.id } })) throw conflict('Bàn còn đặt chỗ hoặc đơn đang phục vụ; chưa được đổi cấu hình.');
        }
        old = row ?? null;
        const saved = row ? await tx.restaurantTable.update({ where: { id: row.id, version: row.version }, data: { ...values, version: { increment: 1 } } }) : await tx.restaurantTable.create({ data: values });
        after = saved; entityId = saved.id;
      } else if (kind === 'hours') {
        const { values } = commands.hours.parse(raw);
        if (JSON.stringify(publicState(before).hours) === JSON.stringify([...values].sort((a,b) => a.dayOfWeek-b.dayOfWeek))) return publicState(before);
        for (const r of await tx.reservation.findMany({ where: liveWhere(now()) })) if (!fitsOpeningHours(r.startsAt, r.endsAt, values)) throw conflict('Giờ mới ảnh hưởng đặt bàn đang hiệu lực. Hãy xử lý đặt bàn trước.');
        for (const o of await tx.order.findMany({ where: { ...openOrder, requestedReadyAt: { not: null } } })) if (o.requestedReadyAt && !fitsOpeningHours(o.requestedReadyAt, new Date(+o.requestedReadyAt + 1), values)) throw conflict('Giờ mới ảnh hưởng đơn giao/nhận đang mở.');
        old = before.hours; after = values;
        for (const h of values) await tx.restaurantHour.upsert({ where: { dayOfWeek: h.dayOfWeek }, update: h, create: h });
      } else if (kind === 'policy') {
        const { values } = commands.policy.parse(raw), previous = readPolicy(before.settings), live = await tx.reservation.findMany({ where: liveWhere(now()) });
        if (live.some(r => r.partySize > values.maxPartySize) || (live.length && (values.changeCutoffMinutes > previous.changeCutoffMinutes || values.minAdvanceMinutes > previous.minAdvanceMinutes || values.maxAdvanceDays < previous.maxAdvanceDays))) throw conflict('Chính sách chặt hơn ảnh hưởng đặt bàn hiện có. Hãy giữ giá trị cũ hoặc xử lý đặt bàn trước.');
        old = previous; after = values;
        for (const key of Object.keys(policyLimits) as Array<keyof typeof policyLimits>) {
          if (values[key] === previous[key]) continue;
          const row = before.settings.find(s => s.key === `booking.${key}`)!;
          // Preserve development marker and existing operational metadata. Never silently replace policy defaults.
          await tx.restaurantSetting.update({ where: { key: row.key }, data: { value: JSON.stringify({ ...JSON.parse(row.value) as object, value: values[key] }), updatedById: actor.user.id } });
        }
        if (JSON.stringify(previous) === JSON.stringify(values)) return publicState(before);
      } else {
        const row = id ? before.closures.find(c => c.id.toLowerCase() === id.toLowerCase()) : undefined;
        if (id && !row) throw missing();
        if (row && row.startsAt <= now()) throw conflict('Không được sửa hoặc xóa ngày nghỉ đã bắt đầu; giữ nguyên lịch sử.');
        old = row ?? null;
        if (kind === 'remove') {
          if (!row) throw missing();
          await tx.restaurantClosure.delete({ where: { id: row.id } });
        } else {
          const { values } = commands.closure.parse(raw), startsAt = new Date(values.startsAt), endsAt = new Date(values.endsAt);
          if (startsAt <= now()) throw new AppError(400, 'CLOSURE_DATE_INVALID', 'Ngày nghỉ mới phải ở tương lai.');
          if (values.areaId && !before.areas.some(a => a.id.toLowerCase() === values.areaId!.toLowerCase() && a.isActive)) throw conflict('Khu vực không hoạt động.');
          if (await tx.reservation.count({ where: { ...liveWhere(now()), ...(values.areaId ? { areaId: values.areaId } : {}), occupiedFrom: { lt: endsAt }, occupiedUntil: { gt: startsAt } } })) throw conflict('Ngày nghỉ trùng đặt bàn đang hiệu lực, bao gồm thời gian đệm.');
          // Dine-in service can overrun its reserved window. Never assume an open table order has ended.
          if (await tx.order.count({ where: { ...openOrder, tableId: { not: null }, ...(values.areaId ? { table: { areaId: values.areaId } } : {}) } })) throw conflict('Còn đơn tại bàn đang phục vụ trong phạm vi ngày nghỉ. Hãy xử lý đơn trước.');
          if (!values.areaId && await tx.order.count({ where: { ...openOrder, requestedReadyAt: { gte: startsAt, lt: endsAt } } })) throw conflict('Ngày nghỉ trùng giờ giao/nhận của đơn đang mở.');
          const data = { ...values, startsAt, endsAt };
          const saved = row ? await tx.restaurantClosure.update({ where: { id: row.id }, data }) : await tx.restaurantClosure.create({ data });
          after = saved; entityId = saved.id;
        }
      }
      await tx.auditLog.create({ data: { actorId: actor.user.id, action: `CONFIG.${kind.toUpperCase()}.${kind === 'remove' ? 'REMOVE' : id ? 'UPDATE' : 'SAVE'}`, entityType: 'RestaurantConfig', entityId, beforeJson: old === null ? null : JSON.stringify(old), afterJson: JSON.stringify({ values: after }), reason: common.reason, correlationId: context.requestId.slice(0, 100) } });
      return publicState(await read(tx));
    });
  };
  return { get: (actor: SessionActor) => run(async tx => { await identity(tx, actor, false); return publicState(await read(tx)); }), mutate };
}
export type RestaurantConfigService = ReturnType<typeof createRestaurantConfigService>;
