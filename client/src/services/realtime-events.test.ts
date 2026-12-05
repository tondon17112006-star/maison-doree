import { describe, expect, it } from 'vitest';
import { createEventGate, realtimeQueryKeys, realtimeTarget } from './realtime-events';
const id = 'a1111111-1111-4111-8111-111111111111', order = 'b1111111-1111-4111-8111-111111111111';
const event = { eventId: id, entityId: order, type: 'ORDER_CHANGED', status: 'CONFIRMED', version: 2 };
describe('realtime client event ordering and synchronization', () => {
  it('drops duplicate event IDs, old/equal versions and accepts gaps for authoritative refetch', () => {
    const gate = createEventGate(); expect(gate.accept(event)).not.toBeNull(); expect(gate.accept(event)).toBeNull(); expect(gate.accept({ ...event, eventId: order, version: 1 })).toBeNull(); expect(gate.accept({ ...event, eventId: order, version: 2 })).toBeNull(); expect(gate.accept({ ...event, eventId: order, version: 8 })).not.toBeNull();
  });
  it('keeps order, booking and payment version streams independent', () => { const gate = createEventGate(); expect(gate.accept(event)).not.toBeNull(); expect(gate.accept({ ...event, eventId: order, entityId: id, type: 'PAYMENT_CHANGED', orderId: order, version: 1, status: 'PENDING' })).not.toBeNull(); });
  it.each([{ ...event, email: 'private@example.invalid' }, { ...event, role: 'ADMIN' }, { ...event, version: 0 }, { ...event, status: '<script>' }, { ...event, type: 'AUTH_OTP' }, { ...event, type: 'PAYMENT_CHANGED' }, { ...event, orderId: id }])('ignores unexpected/invalid event data %#', raw => { expect(createEventGate().accept(raw)).toBeNull(); });
  it('reconnect synchronizes all order/reservation/payment read caches', () => { expect(realtimeQueryKeys()).toEqual([['food-order'], ['food-orders'], ['order-payments'], ['reservation'], ['reservations']]); });
  it('invalidates reads only, including payment parent order', () => { expect(realtimeQueryKeys({ ...event, type: 'PAYMENT_CHANGED', orderId: id })).toEqual([['food-order', id], ['food-orders'], ['order-payments', id]]); });
  it.each(['/tai-khoan/don-hang/', '/tai-khoan/don-hang/not-id', '/quan-tri/nhan-su'])('does not subscribe invalid/unrelated route %s', path => { expect(realtimeTarget(path)).toBeNull(); });
  it('uses existing owner/staff order and booking detail paths', () => { expect(realtimeTarget(`/tai-khoan/don-hang/${id}`)).toEqual({ kind: 'order', id }); expect(realtimeTarget(`/nhan-vien/dat-ban/${id}`)).toEqual({ kind: 'booking', id }); expect(realtimeTarget(`/thanh-toan/${id}`)).toEqual({ kind: 'order', id }); });
});
