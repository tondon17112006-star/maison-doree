import { z } from 'zod';
const eventSchema = z.object({ eventId: z.uuid().transform(v => v.toLowerCase()), type: z.enum(['ORDER_CHANGED', 'RESERVATION_CHANGED', 'PAYMENT_CHANGED']), entityId: z.uuid().transform(v => v.toLowerCase()), orderId: z.uuid().transform(v => v.toLowerCase()).optional(), version: z.number().int().positive(), status: z.string().regex(/^[A-Z_]{1,25}$/) }).strict().superRefine((v, ctx) => { if ((v.type === 'PAYMENT_CHANGED') !== Boolean(v.orderId)) ctx.addIssue({ code: 'custom', path: ['orderId'], message: 'Invalid event target' }); });
export type RealtimeEvent = z.infer<typeof eventSchema>;
export function createEventGate() {
  const seen = new Map<string, true>(), versions = new Map<string, number>();
  return { accept(raw: unknown): RealtimeEvent | null {
    const parsed = eventSchema.safeParse(raw); if (!parsed.success) return null;
    const event = parsed.data, key = `${event.type}:${event.entityId}`;
    if (seen.has(event.eventId) || event.version <= (versions.get(key) ?? 0)) return null;
    seen.set(event.eventId, true); versions.delete(key); versions.set(key, event.version);
    if (seen.size > 500) seen.delete(seen.keys().next().value!);
    if (versions.size > 500) versions.delete(versions.keys().next().value!);
    return event;
  } };
}
export function realtimeQueryKeys(event?: RealtimeEvent): readonly (readonly string[])[] {
  if (!event) return [['food-order'], ['food-orders'], ['order-payments'], ['reservation'], ['reservations']];
  if (event.type === 'RESERVATION_CHANGED') return [['reservation', event.entityId], ['reservations']];
  const id = event.orderId ?? event.entityId;
  return [['food-order', id], ['food-orders'], ...(event.type === 'PAYMENT_CHANGED' ? [['order-payments', id]] : [])];
}
export function realtimeTarget(pathname: string) {
  const match = /^\/(?:tai-khoan|nhan-vien)\/(don-hang|dat-ban)\/([\da-f-]+)$/i.exec(pathname);
  const payment = /^\/thanh-toan\/([\da-f-]+)$/i.exec(pathname);
  const id = match?.[2] ?? payment?.[1]; if (!id || !z.uuid().safeParse(id).success) return null;
  return { kind: match?.[1] === 'dat-ban' ? 'booking' as const : 'order' as const, id: id.toLowerCase() };
}
