import { z } from 'zod';
import { authenticatedApi, csrfHeaders } from './session';

export const policyLabels = {
  durationMinutes: 'Thời lượng dùng bàn (phút)', bufferBeforeMinutes: 'Đệm trước (phút)', bufferAfterMinutes: 'Đệm sau (phút)',
  pendingMinutes: 'Giữ chỗ chờ xác nhận (phút)', minAdvanceMinutes: 'Đặt trước tối thiểu (phút)', maxAdvanceDays: 'Đặt trước tối đa (ngày)',
  changeCutoffMinutes: 'Hạn hủy / đổi trước giờ đến (phút)', maxPartySize: 'Số khách tối đa / đặt bàn', idempotencyHours: 'Lưu mã chống gửi trùng (giờ)',
} as const;
export type PolicyKey = keyof typeof policyLabels;
const area = z.object({ id: z.uuid(), code: z.string(), name: z.string(), description: z.string().nullable(), isActive: z.boolean(), sortOrder: z.number(), version: z.number() });
const table = z.object({ id: z.uuid(), code: z.string(), areaId: z.uuid(), capacity: z.number(), minPartySize: z.number(), status: z.enum(['ACTIVE','MAINTENANCE','INACTIVE']), version: z.number(), codeLocked: z.boolean() });
const hour = z.object({ dayOfWeek: z.number(), opensAtLocal: z.string(), closesAtLocal: z.string(), closesNextDay: z.boolean(), isClosed: z.boolean() });
const closure = z.object({ id: z.uuid(), areaId: z.uuid().nullable(), startsAt: z.string(), endsAt: z.string(), reason: z.string() });
const policy = z.object(Object.fromEntries(Object.keys(policyLabels).map(k => [k, z.number().int()])) as Record<PolicyKey,z.ZodNumber>);
export const configSchema = z.object({ revision: z.string(), timezone: z.literal('Asia/Ho_Chi_Minh'), areas: z.array(area), tables: z.array(table), hours: z.array(hour), closures: z.array(closure), policy, policyLimits: z.record(z.string(), z.tuple([z.number(),z.number()])), developmentPolicy: z.boolean() });
export type RestaurantConfig = z.infer<typeof configSchema>;
export type Area = z.infer<typeof area>;
export type Table = z.infer<typeof table>;
export type Hour = z.infer<typeof hour>;
export type Closure = z.infer<typeof closure>;
export const getRestaurantConfig = async (signal?: AbortSignal) => configSchema.parse((await authenticatedApi.get('/restaurant-config', { signal })).data.data);
export async function saveRestaurantConfig(kind: 'areas'|'tables'|'hours'|'policy'|'closures', body: unknown, id?: string, remove = false) {
  const method = remove ? 'delete' : kind === 'hours' || kind === 'policy' ? 'put' : id ? 'patch' : 'post';
  return configSchema.parse((await authenticatedApi.request({ method, url: `/restaurant-config/${kind}${id ? `/${id}` : ''}`, data: body, headers: await csrfHeaders() })).data.data);
}
export const toVnInput = (value: string) => new Date(Date.parse(value) + 7 * 3600000).toISOString().slice(0,16);
export const fromVnInput = (value: string) => `${value}:00+07:00`;
