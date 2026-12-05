import { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../middlewares/error-handler.js';
import { databaseUnavailableError } from '../../services/database-error.js';
import type { AuthDatabase } from './auth.types.js';

export async function authTransaction<T>(database: AuthDatabase, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await database.$transaction(work, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 20000 }); }
    catch (error) {
      if (error instanceof AppError) throw error;
      const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
      const safeDatabaseError = databaseUnavailableError(error);
      // SQL Server may surface a serialization conflict/deadlock via P2034.
      if ((code === 'P2034' || code === 'P2002' || safeDatabaseError.diagnostics?.sqlErrorNumber === 1205) && attempt < 2) {
        await new Promise(resolve => setTimeout(resolve, (attempt + 1) * 20));
        continue;
      }
      throw safeDatabaseError;
    }
  }
}

export async function acquireAuthLocks(tx: Prisma.TransactionClient, resources: string[]): Promise<void> {
  for (const resource of [...new Set(resources)].sort()) {
    const rows = await tx.$queryRaw<Array<{ result: number }>>`
      DECLARE @result int;
      EXEC @result=sys.sp_getapplock @Resource=${resource},@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
      SELECT @result AS result;
    `;
    if ((rows[0]?.result ?? -999) < 0) throw new AppError(503, 'AUTH_BUSY', 'Hệ thống xác thực đang bận. Vui lòng thử lại.');
  }
}

export async function requireAttemptBudget(tx: Prisma.TransactionClient, values: { action: string; identifierHash: string; ipHash: string; now: Date; perIp: number; perIdentity: number }): Promise<void> {
  const [byIp, byIdentity] = await Promise.all([
    tx.authAttempt.count({ where: { action: values.action, ipHash: values.ipHash, createdAt: { gte: new Date(values.now.getTime() - 15 * 60_000) } } }),
    tx.authAttempt.count({ where: { action: values.action, identifierHash: values.identifierHash, createdAt: { gte: new Date(values.now.getTime() - 60 * 60_000) } } }),
  ]);
  if (byIp >= values.perIp || byIdentity >= values.perIdentity) throw new AppError(429, 'AUTH_RATE_LIMITED', 'Bạn đã thử quá nhiều lần. Vui lòng chờ rồi thử lại.');
}
