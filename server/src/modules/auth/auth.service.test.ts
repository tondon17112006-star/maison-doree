import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { Prisma } from '../../generated/prisma/client.js';
import type { OtpMessaging } from '../messaging/otp-outbox.js';
import type { AuthSettings } from './auth.config.js';
import { createVerificationToken, otpHash } from './auth.crypto.js';
import { createAuthService } from './auth.service.js';
import type { AuthDatabase } from './auth.types.js';

function fixture(options: { role?: string; expired?: boolean; advanceAtLockMs?: number; advanceAtBudgetMs?: number } = {}) {
  const settings: AuthSettings = { otpHmacKey: Buffer.alloc(32, 7), verificationTokenKey: Buffer.alloc(32, 8), otpTtlSeconds: 300, verificationTokenTtlSeconds: 3600, cooldownSeconds: 60, maxAttempts: 5 };
  const at = new Date('2026-11-26T00:00:00Z');
  const id = randomUUID();
  const userId = randomUUID();
  const row = { id, userId, channel: 'EMAIL', purpose: 'REGISTER', destinationNormalized: 'unit@example.invalid', codeHmac: otpHash(settings.otpHmacKey, id, '000123'), createdAt: new Date(at.getTime() - 1000), expiresAt: new Date(at.getTime() + (options.expired ? -1 : 300000)), resendAfter: new Date(at.getTime() + 60000), attempts: 0, maxAttempts: 5, consumedAt: null as Date | null,
    user: { id: userId, roleCode: options.role ?? 'CUSTOMER', status: 'ACTIVE', deletedAt: null, email: 'unit@example.invalid', phone: null, emailVerifiedAt: null, phoneVerifiedAt: null } };
  const userUpdate = vi.fn(async () => ({}));
  const updateMany = vi.fn(async (args: Prisma.OTPVerificationUpdateManyArgs) => {
    row.attempts++;
    const consumed = args.data.consumedAt;
    if (consumed instanceof Date) row.consumedAt = consumed;
    return { count: 1 };
  });
  let lockAdvanced = false;
  let budgetAdvanced = false;
  const tx = {
    $queryRaw: vi.fn(async () => {
      if (!lockAdvanced && options.advanceAtLockMs) { at.setTime(at.getTime() + options.advanceAtLockMs); lockAdvanced = true; }
      return [{ result: 0 }];
    }),
    oTPVerification: { findUnique: vi.fn(async () => row), updateMany },
    authAttempt: { count: vi.fn(async () => {
      if (!budgetAdvanced && options.advanceAtBudgetMs) { at.setTime(at.getTime() + options.advanceAtBudgetMs); budgetAdvanced = true; }
      return 0;
    }), create: vi.fn(async () => ({})) },
    outboxEvent: { findFirst: vi.fn(async () => ({ dispatchedAt: at, lastErrorCode: null, attempts: 1 })), updateMany: vi.fn(async () => ({ count: 0 })) },
    user: { update: userUpdate }, auditLog: { create: vi.fn(async () => ({})) },
  } as unknown as Prisma.TransactionClient;
  let committed = 0;
  let rolledBack = 0;
  const db: AuthDatabase = { async $transaction(work) { try { const result = await work(tx); committed++; return result; } catch (error) { rolledBack++; throw error; } } };
  const messaging = { assertChannelConfigured: vi.fn(), createOtpOutboxData: vi.fn(), dispatchOtpOutbox: vi.fn() } as unknown as OtpMessaging;
  const service = createAuthService({ db, settings, messaging, now: () => new Date(at.getTime()) });
  const input = { challengeId: id, verificationToken: createVerificationToken(settings.verificationTokenKey, id, new Date(at.getTime() + 3600000)) };
  return { service, input, row, tx, userUpdate, updateMany, counts: () => ({ committed, rolledBack }) };
}
const context = { ip: '127.0.0.1', requestId: 'unit-transaction-counter' };

describe('OTP service transaction semantics (injected SQL fixtures)', () => {
  it('commits a wrong-code attempt before rejecting the request', async () => {
    const f = fixture();
    await expect(f.service.verifyOtp({ ...f.input, code: '999999' }, context)).rejects.toMatchObject({ code: 'OTP_INVALID' });
    expect(f.row.attempts).toBe(1);
    expect(f.counts()).toEqual({ committed: 2, rolledBack: 0 });
    expect(f.userUpdate).not.toHaveBeenCalled();
  });
  it('stops guessing at five attempts without resetting counters', async () => {
    const f = fixture();
    for (let attempt = 0; attempt < 5; attempt++) await expect(f.service.verifyOtp({ ...f.input, code: '999999' }, context)).rejects.toMatchObject({ code: 'OTP_INVALID' });
    await expect(f.service.verifyOtp({ ...f.input, code: '000123' }, context)).rejects.toMatchObject({ code: 'OTP_UNAVAILABLE' });
    expect(f.row.attempts).toBe(5);
    expect(f.updateMany).toHaveBeenCalledTimes(5);
    expect(f.userUpdate).not.toHaveBeenCalled();
  });
  it('consumes and verifies exactly once, then rejects a replay', async () => {
    const f = fixture();
    const result = await f.service.verifyOtp({ ...f.input, code: '000123' }, context);
    expect(result.verified).toBe(true);
    expect(f.row.consumedAt).toBeInstanceOf(Date);
    expect(f.userUpdate).toHaveBeenCalledTimes(1);
    expect(f.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: f.row.id, consumedAt: null, attempts: { equals: 0, lt: 5 }, expiresAt: expect.objectContaining({ gt: expect.any(Date) }) }) }));
    await expect(f.service.verifyOtp({ ...f.input, code: '000123' }, context)).rejects.toMatchObject({ code: 'OTP_UNAVAILABLE' });
    expect(f.userUpdate).toHaveBeenCalledTimes(1);
    expect(result).not.toHaveProperty('user');
    expect(result).not.toHaveProperty('passwordHash');
  });
  it('rejects expired codes before changing a user or spending attempts', async () => {
    const f = fixture({ expired: true });
    await expect(f.service.verifyOtp({ ...f.input, code: '000123' }, context)).rejects.toMatchObject({ code: 'OTP_EXPIRED' });
    expect(f.updateMany).not.toHaveBeenCalled();
    expect(f.userUpdate).not.toHaveBeenCalled();
    const status = await f.service.verificationStatus(f.input, context);
    expect(status.deliveryStatus).toBe('EXPIRED');
  });
  it('refuses to verify an ADMIN even if a wrongly linked challenge exists', async () => {
    const f = fixture({ role: 'ADMIN' });
    await expect(f.service.verifyOtp({ ...f.input, code: '000123' }, context)).rejects.toMatchObject({ code: 'OTP_INVALID' });
    expect(f.userUpdate).not.toHaveBeenCalled();
    expect((await f.service.verificationStatus(f.input, context)).verified).toBe(false);
  });
  it('rejects an OTP that expires while waiting for the SQL application lock', async () => {
    const f = fixture({ advanceAtLockMs: 300001 });
    await expect(f.service.verifyOtp({ ...f.input, code: '000123' }, context)).rejects.toMatchObject({ code: 'OTP_EXPIRED' });
    expect(f.userUpdate).not.toHaveBeenCalled();
    expect(f.updateMany).not.toHaveBeenCalled();
  });
  it('rechecks OTP expiry after budget queries complete', async () => {
    const f = fixture({ advanceAtBudgetMs: 300001 });
    await expect(f.service.verifyOtp({ ...f.input, code: '000123' }, context)).rejects.toMatchObject({ code: 'OTP_EXPIRED' });
    expect(f.userUpdate).not.toHaveBeenCalled();
    expect(f.updateMany).not.toHaveBeenCalled();
  });
  it('does not accept a capability that expired while waiting for a lock', async () => {
    const f = fixture({ advanceAtLockMs: 3600001 });
    await expect(f.service.verifyOtp({ ...f.input, code: '000123' }, context)).rejects.toMatchObject({ code: 'VERIFICATION_NOT_FOUND' });
    expect(f.userUpdate).not.toHaveBeenCalled();
  });
  it('rejects a stolen UUID without the corresponding capability before querying SQL', async () => {
    const f = fixture();
    await expect(f.service.verificationStatus({ ...f.input, verificationToken: f.input.verificationToken.replace(/.$/, 'z') }, context)).rejects.toMatchObject({ code: 'VERIFICATION_NOT_FOUND' });
    expect(f.counts()).toEqual({ committed: 0, rolledBack: 0 });
  });
});
