import { z } from 'zod';
import { AppError } from '../../middlewares/error-handler.js';

export const statuses = ['PENDING', 'CONFIRMED', 'SEATED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'] as const;
export const blocking = ['PENDING', 'CONFIRMED', 'SEATED'];
const text = (max: number) => z.string().trim().min(1).max(max).refine(v => !/[<>]/.test(v) && ![...v].some(c=>c.charCodeAt(0)<32), 'Không dùng ký tự điều khiển hoặc thẻ HTML.');
export const localInstant = z.iso.datetime({ offset: true }).refine(v => v.endsWith('+07:00') && !Number.isNaN(Date.parse(v)), 'Dùng thời gian Việt Nam (+07:00).');
const phone = z.string().trim().transform(v => v.replace(/[ .()-]/g, '').replace(/^0/, '+84')).pipe(z.string().regex(/^\+[1-9]\d{8,14}$/, 'Số điện thoại chưa hợp lệ.'));
export const slotSchema = z.object({ startsAt: localInstant, partySize: z.coerce.number().int().min(1).max(100), areaId: z.uuid().optional() }).strict();
export const createSchema = slotSchema.extend({ areaId: z.uuid(), contactName: text(150), contactPhone: phone, note: text(2000).optional() }).strict();
export const staffCreateSchema = createSchema.extend({ customerId: z.uuid().optional(), source: z.enum(['PHONE', 'WALK_IN']) }).strict();
export const versionSchema = z.object({ version: z.number().int().positive() });
export const changeSchema = z.object({ startsAt: localInstant.optional(), partySize: z.number().int().min(1).max(100).optional(), areaId: z.uuid().optional(), note: text(2000).optional(), reason: text(500).optional(), version: z.number().int().positive() }).strict();
export const cancelSchema = versionSchema.extend({ reason: text(500) }).strict();
export const statusSchema = versionSchema.extend({ status: z.enum(statuses), expectedStatus: z.enum(statuses), reason: text(500).optional() }).strict();
export const tableSchema = versionSchema.extend({ tableId: z.uuid(), reason: text(500) }).strict();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v));
export const listSchema = z.object({ status: z.enum(statuses).optional(), from: day.optional(), to: day.optional(), date: day.optional(), areaId: z.uuid().optional(), q: text(100).optional(), page: z.coerce.number().int().min(1).max(10000).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(10) }).strict();
export const policyLimits = { durationMinutes: [15, 720], bufferBeforeMinutes: [0, 180], bufferAfterMinutes: [0, 180], pendingMinutes: [1, 120], minAdvanceMinutes: [0, 10080], maxAdvanceDays: [1, 365], changeCutoffMinutes: [0, 10080], maxPartySize: [1, 100], idempotencyHours: [1, 168] } as const;
export type Policy = { -readonly [K in keyof typeof policyLimits]: number };
export function readPolicy(rows: Array<{ key: string; value: string; isDemo: boolean }>, production = false): Policy {
  const result = {} as Policy;
  for (const key of Object.keys(policyLimits) as Array<keyof Policy>) {
    const row = rows.find(r => r.key === `booking.${key}`); let value: unknown;
    try { value = row ? (JSON.parse(row.value) as { value?: unknown }).value : undefined; } catch { /* Invalid settings are blocked. */ }
    const [min, max] = policyLimits[key];
    if (!row || (production && row.isDemo) || typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new AppError(503, 'BOOKING_POLICY_NOT_CONFIGURED', `Chưa cấu hình chính sách hợp lệ: booking.${key}.`);
    result[key] = value;
  }
  if (result.maxAdvanceDays * 1440 < result.minAdvanceMinutes) throw new AppError(503, 'BOOKING_POLICY_NOT_CONFIGURED', 'Khoảng đặt trước chưa hợp lệ.');
  return result;
}
export const vnDay = (value: Date) => new Date(value.getTime() + 7 * 3600000).toISOString().slice(0, 10);
export function interval(start: Date, p: Policy) { const endsAt = new Date(+start + p.durationMinutes * 60000); return { startsAt: start, endsAt, occupiedFrom: new Date(+start - p.bufferBeforeMinutes * 60000), occupiedUntil: new Date(+endsAt + p.bufferAfterMinutes * 60000), bufferBeforeMinutes: p.bufferBeforeMinutes, bufferAfterMinutes: p.bufferAfterMinutes }; }
export function dayLocks(area: string, from: Date, until: Date): string[] { const result: string[] = []; for (let date = new Date(`${vnDay(from)}T00:00:00+07:00`); +date < +until; date = new Date(+date + 86400000)) result.push(`reservation:area:${area}:day:${vnDay(date)}`); return result; }
export function fitsOpeningHours(start: Date, end: Date, hours: Array<{ dayOfWeek: number; opensAtLocal: string; closesAtLocal: string; closesNextDay: boolean; isClosed: boolean }>) {
  const midnight = new Date(`${vnDay(start)}T00:00:00+07:00`);
  return [new Date(+midnight - 86400000), midnight].some(date => {
    const h = hours.find(row => row.dayOfWeek === new Date(+date + 7 * 3600000).getUTCDay());
    if (!h || h.isClosed || !/^\d\d:\d\d$/.test(h.opensAtLocal) || !/^\d\d:\d\d$/.test(h.closesAtLocal)) return false;
    const opens = new Date(`${vnDay(date)}T${h.opensAtLocal}:00+07:00`);
    const closes = new Date(+new Date(`${vnDay(date)}T${h.closesAtLocal}:00+07:00`) + (h.closesNextDay ? 86400000 : 0));
    return +start >= +opens && +end <= +closes;
  });
}
export function validateSlot(start: Date, end: Date, party: number, p: Policy, now: Date, hours: Array<{ dayOfWeek: number; opensAtLocal: string; closesAtLocal: string; closesNextDay: boolean; isClosed: boolean }>, walkIn = false) {
  if (party > p.maxPartySize) throw new AppError(400, 'PARTY_TOO_LARGE', `Tối đa ${p.maxPartySize} khách cho một đặt bàn.`);
  if (+start < +now + (walkIn ? 0 : p.minAdvanceMinutes * 60000) || +start > +now + p.maxAdvanceDays * 86400000) throw new AppError(400, 'BOOKING_DATE_INVALID', `Đặt trước từ ${p.minAdvanceMinutes} phút đến ${p.maxAdvanceDays} ngày.`);
  const fits = fitsOpeningHours(start, end, hours);
  if (!fits) throw new AppError(400, 'OUTSIDE_OPENING_HOURS', 'Thời gian dùng bàn phải nằm trong giờ hoạt động.');
}
export function allocate<T extends { id: string; capacity: number; minPartySize: number }>(tables: T[], party: number): T[] {
  // Bounded subset search: actual free tables in ONE area, respecting minimum party sizes.
  let states = new Map<string, T[]>([['0:0', []]]);
  for (const table of [...tables].sort((a,b) => a.capacity - b.capacity || a.id.localeCompare(b.id))) {
    const next = new Map(states);
    for (const [key, chosen] of states) { const [min, cap] = key.split(':').map(Number) as [number,number]; const m = min + table.minPartySize; if (m > party) continue; const k = `${m}:${Math.min(party, cap + table.capacity)}`; const candidate = [...chosen, table]; const old = next.get(k); if (!old || candidate.length < old.length || (candidate.length === old.length && candidate.reduce((s,t)=>s+t.capacity,0) < old.reduce((s,t)=>s+t.capacity,0))) next.set(k,candidate); }
    states = next;
  }
  return [...states.entries()].filter(([k]) => k.endsWith(`:${party}`)).map(([,v])=>v).sort((a,b)=>a.length-b.length || a.reduce((s,t)=>s+t.capacity,0)-b.reduce((s,t)=>s+t.capacity,0))[0] ?? [];
}
export function allowedTransition(from: string, to: string) { return ({ PENDING: ['CONFIRMED','CANCELLED'], CONFIRMED: ['SEATED','CANCELLED','NO_SHOW'], SEATED: ['COMPLETED'] } as Record<string,string[]>)[from]?.includes(to) ?? false; }
