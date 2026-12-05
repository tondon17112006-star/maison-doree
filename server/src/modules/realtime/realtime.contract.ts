import { z } from 'zod';

export const realtimeTypes = ['ORDER_CHANGED', 'RESERVATION_CHANGED', 'PAYMENT_CHANGED'] as const;
export const subscriptionSchema = z.object({ kind: z.enum(['order', 'booking']), id: z.uuid().transform(v => v.toLowerCase()) }).strict();
const version = z.number().int().positive(), status = z.string().regex(/^[A-Z_]{1,25}$/);
const payloads = {
  ORDER_CHANGED: z.object({ orderId: z.uuid(), version, status }).strict(),
  RESERVATION_CHANGED: z.object({ reservationId: z.uuid(), version, status }).strict(),
  PAYMENT_CHANGED: z.object({ paymentId: z.uuid(), orderId: z.uuid(), version, status }).strict(),
};
export interface RealtimeEvent { eventId: string; type: typeof realtimeTypes[number]; entityId: string; orderId?: string; version: number; status: string }
export function decodeRealtime(row: { id: string; aggregateType: string; aggregateId: string; eventType: string; payload: string | null }): RealtimeEvent {
  if (!realtimeTypes.includes(row.eventType as typeof realtimeTypes[number]) || !row.payload || row.payload.length > 2048) throw new Error('REALTIME_ENVELOPE_INVALID');
  const type = row.eventType as typeof realtimeTypes[number];
  const payload: { version: number; status: string; orderId?: string; reservationId?: string; paymentId?: string } = payloads[type].parse(JSON.parse(row.payload));
  const target = payload.paymentId ?? payload.reservationId ?? payload.orderId;
  if (!target) throw new Error('REALTIME_ENVELOPE_INVALID');
  const entityId = target.toLowerCase();
  if (entityId !== row.aggregateId.toLowerCase() || row.aggregateType !== { ORDER_CHANGED: 'Order', RESERVATION_CHANGED: 'Reservation', PAYMENT_CHANGED: 'Payment' }[type]) throw new Error('REALTIME_ENVELOPE_INVALID');
  return { eventId: z.uuid().parse(row.id), type, entityId, version: payload.version, status: payload.status, ...(payload.paymentId ? { orderId: payload.orderId!.toLowerCase() } : {}) };
}
