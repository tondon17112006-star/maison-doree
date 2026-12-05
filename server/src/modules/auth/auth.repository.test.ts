import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../middlewares/error-handler.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { acquireAuthLocks, authTransaction, requireAttemptBudget } from './auth.repository.js';
import type { AuthDatabase } from './auth.types.js';
import { assertVerifiedCustomer } from './auth.service.js';

describe('Auth transaction safeguards (unit fixtures, not SQL integration)', () => {
  it('retries a serialization conflict and bounds repeated failures', async () => {
    const transaction = vi.fn().mockRejectedValueOnce({ code: 'P2034' }).mockResolvedValueOnce('committed');
    const db = { $transaction: transaction } as unknown as AuthDatabase;
    expect(await authTransaction(db, async () => 'unused')).toBe('committed');
    expect(transaction).toHaveBeenCalledTimes(2);
    const unavailable = vi.fn().mockRejectedValue({ code: 'P2034', message: 'sensitive-driver-detail' });
    await expect(authTransaction({ $transaction: unavailable } as unknown as AuthDatabase, async () => null)).rejects.toMatchObject({ code: 'DATABASE_UNAVAILABLE', statusCode: 503 });
    expect(unavailable).toHaveBeenCalledTimes(3);
  });
  it('retries a SQL Server deadlock code through nested safe metadata', async () => {
    const transaction = vi.fn().mockRejectedValueOnce({ code: 'P2010', meta: { driverAdapterError: { cause: { kind: 'mssql', number: 1205 } } } }).mockResolvedValueOnce('retried');
    expect(await authTransaction({ $transaction: transaction } as unknown as AuthDatabase, async () => null)).toBe('retried');
    expect(transaction).toHaveBeenCalledTimes(2);
  });
  it('does not retry application rejections or disclose raw driver messages', async () => {
    const expected = new AppError(429, 'AUTH_RATE_LIMITED', 'Vui lòng thử lại sau.');
    const transaction = vi.fn().mockRejectedValue(expected);
    await expect(authTransaction({ $transaction: transaction } as unknown as AuthDatabase, async () => null)).rejects.toBe(expected);
    expect(transaction).toHaveBeenCalledTimes(1);
    const unsafe = vi.fn().mockRejectedValue(new Error('password-and-otp-must-never-appear'));
    let rejection: unknown;
    try { await authTransaction({ $transaction: unsafe } as unknown as AuthDatabase, async () => null); } catch (error) { rejection = error; }
    expect(rejection).toBeInstanceOf(AppError);
    expect(JSON.stringify(rejection)).not.toContain('password-and-otp-must-never-appear');
  });
  it('takes distinct application locks in stable order and rejects lock failures', async () => {
    const query = vi.fn().mockResolvedValue([{ result: 0 }]);
    await acquireAuthLocks({ $queryRaw: query } as unknown as Prisma.TransactionClient, ['auth:z', 'auth:a', 'auth:z']);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0]?.[1]).toBe('auth:a');
    expect(query.mock.calls[1]?.[1]).toBe('auth:z');
    query.mockResolvedValue([{ result: -1 }]);
    await expect(acquireAuthLocks({ $queryRaw: query } as unknown as Prisma.TransactionClient, ['auth:x'])).rejects.toMatchObject({ code: 'AUTH_BUSY' });
  });
  it('applies both durable identity and IP limits', async () => {
    const count = vi.fn().mockResolvedValueOnce(0).mockResolvedValueOnce(3);
    const tx = { authAttempt: { count } } as unknown as Prisma.TransactionClient;
    await expect(requireAttemptBudget(tx, { action: 'REGISTER', identifierHash: 'identity', ipHash: 'ip', now: new Date(), perIp: 10, perIdentity: 3 })).rejects.toMatchObject({ code: 'AUTH_RATE_LIMITED' });
    expect(count).toHaveBeenCalledTimes(2);
  });
  it('requires actual verified CUSTOMER identity before privileged customer work', () => {
    const user = { roleCode: 'CUSTOMER', status: 'ACTIVE', deletedAt: null, emailVerifiedAt: null, phoneVerifiedAt: null };
    expect(() => assertVerifiedCustomer(user)).toThrow();
    expect(() => assertVerifiedCustomer(null)).toThrow();
    expect(() => assertVerifiedCustomer({ ...user, emailVerifiedAt: new Date() })).not.toThrow();
    expect(() => assertVerifiedCustomer({ ...user, phoneVerifiedAt: new Date() })).not.toThrow();
    expect(() => assertVerifiedCustomer({ ...user, roleCode: 'ADMIN', emailVerifiedAt: new Date() })).toThrow();
    expect(() => assertVerifiedCustomer({ ...user, status: 'SUSPENDED', emailVerifiedAt: new Date() })).toThrow();
    expect(() => assertVerifiedCustomer({ ...user, deletedAt: new Date(), emailVerifiedAt: new Date() })).toThrow();
  });
});
