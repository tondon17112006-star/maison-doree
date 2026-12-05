import { z } from 'zod';
import { localInstant, policyLimits } from '../reservations/reservation.rules.js';

const text = (max: number) => z.string().trim().min(1, 'Không được để trống.').max(max).refine(v => !/[<>]/.test(v) && ![...v].some(c => c.charCodeAt(0) < 32), 'Không dùng HTML hoặc ký tự điều khiển.');
const code = z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{1,30}$/, 'Mã gồm tối đa 30 chữ, số, gạch nối hoặc gạch dưới.');
export const approval = z.object({ revision: z.string().regex(/^[a-f0-9]{64}$/), confirmed: z.literal(true), reason: text(500).refine(v => v.length >= 5, 'Lý do cần ít nhất 5 ký tự.') });
export const areaFields = z.object({ code, name: text(150), description: text(1000).nullable(), isActive: z.boolean(), sortOrder: z.number().int().min(0).max(10000) }).strict();
export const tableFields = z.object({ code, areaId: z.uuid(), capacity: z.number().int().min(1).max(100), minPartySize: z.number().int().min(1).max(100), status: z.enum(['ACTIVE', 'MAINTENANCE', 'INACTIVE']) }).strict().refine(v => v.minPartySize <= v.capacity, 'Số khách tối thiểu không được vượt sức chứa.');
export const hourFields = z.object({ dayOfWeek: z.number().int().min(0).max(6), opensAtLocal: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), closesAtLocal: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), closesNextDay: z.boolean(), isClosed: z.boolean() }).strict().refine(v => v.isClosed || (v.closesNextDay ? v.closesAtLocal <= v.opensAtLocal : v.closesAtLocal > v.opensAtLocal), 'Khung giờ phải dài hơn 0 và tối đa 24 giờ.');
export const hoursFields = z.array(hourFields).length(7).refine(v => new Set(v.map(h => h.dayOfWeek)).size === 7, 'Cần đúng 7 thứ, không trùng.');
export const policyFields = z.object(Object.fromEntries(Object.entries(policyLimits).map(([k, [min, max]]) => [k, z.number().int().min(min).max(max)])) as { [K in keyof typeof policyLimits]: z.ZodNumber }).strict().refine(v => v.minAdvanceMinutes <= v.maxAdvanceDays * 1440, 'Khoảng đặt trước không hợp lệ.');
export const closureFields = z.object({ areaId: z.uuid().nullable(), startsAt: localInstant, endsAt: localInstant, reason: text(500) }).strict().refine(v => Date.parse(v.endsAt) > Date.parse(v.startsAt) && Date.parse(v.endsAt) - Date.parse(v.startsAt) <= 366 * 86400000, 'Ngày nghỉ cần có khoảng thời gian hợp lệ, tối đa 366 ngày.');
export const commands = {
  area: approval.extend({ values: areaFields, version: z.number().int().positive().optional() }).strict(),
  table: approval.extend({ values: tableFields, version: z.number().int().positive().optional() }).strict(),
  hours: approval.extend({ values: hoursFields }).strict(),
  policy: approval.extend({ values: policyFields }).strict(),
  closure: approval.extend({ values: closureFields }).strict(),
  remove: approval.strict(),
};
