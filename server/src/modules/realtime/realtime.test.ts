import { describe, expect, it } from 'vitest';
import { decodeRealtime, subscriptionSchema } from './realtime.contract.js';
const id = 'a1111111-1111-4111-8111-111111111111', other = 'b1111111-1111-4111-8111-111111111111';
const row = { id, aggregateType: 'Order', aggregateId: other, eventType: 'ORDER_CHANGED', payload: JSON.stringify({ orderId: other, status: 'CONFIRMED', version: 2 }) };
describe('realtime minimal contracts', () => {
  it('decodes only the allowed minimal versioned event', () => { expect(decodeRealtime(row)).toEqual({ eventId: id, type: 'ORDER_CHANGED', entityId: other, status: 'CONFIRMED', version: 2 }); });
  it.each([{ ...row, eventType: 'AUTH_OTP' }, { ...row, aggregateType: 'OTPVerification' }, { ...row, aggregateId: id }, { ...row, payload: JSON.stringify({ orderId: other, status: 'CONFIRMED', version: 2, email: 'private@example.invalid' }) }, { ...row, payload: JSON.stringify({ orderId: other, status: '<script>', version: 2 }) }, { ...row, payload: JSON.stringify({ orderId: other, status: 'CONFIRMED', version: 0 }) }, { ...row, payload: null }, { ...row, payload: 'x'.repeat(2049) }])('rejects OTP/PII/forged or invalid envelopes %#', bad => { expect(() => decodeRealtime(bad)).toThrow(); });
  it('requires a server-checked typed entity subscription', () => { expect(subscriptionSchema.parse({ kind: 'booking', id: other })).toEqual({ kind: 'booking', id: other }); });
  it.each([{ room: 'role:staff' }, { kind: 'order', id: other, userId: id }, { kind: 'order', id: other, role: 'ADMIN' }, { kind: 'role', id: other }, { kind: 'booking', id: '../other' }])('rejects arbitrary room/user/role subscription %#', bad => { expect(subscriptionSchema.safeParse(bad).success).toBe(false); });
});
