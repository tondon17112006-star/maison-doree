import { randomUUID } from 'node:crypto';
import { demoId, demoUsers } from '../database/seed-data.js';
import { env } from '../server/src/config/env.js';
import { getPrismaClient, disconnectDatabase } from '../server/src/config/prisma.js';
import { acquireAuthLocks } from '../server/src/modules/auth/auth.repository.js';

try {
  if (env.NODE_ENV !== 'development' || env.DB_NAME !== 'MaisonDoreeDB') throw new Error('DEVELOPMENT_ONLY');
  const result = await getPrismaClient().$transaction(async tx => {
    const database = (await tx.$queryRaw<Array<{ name: string }>>`SELECT DB_NAME() AS name`)[0]?.name;
    if (database !== 'MaisonDoreeDB') throw new Error('DATABASE_MISMATCH');
    let updated = 0;
    for (const seed of demoUsers.filter(user => user.roleCode !== 'CUSTOMER')) {
      const id = demoId('user', seed.roleCode);
      await acquireAuthLocks(tx, [`session:user:${id}`]);
      const row = await tx.user.findFirst({ where: { id, email: seed.email, roleCode: seed.roleCode, isDemo: true, deletedAt: null, status: 'ACTIVE', passwordHash: { not: null } }, select: { id: true, emailVerifiedAt: true } });
      if (!row || row.emailVerifiedAt) continue;
      await tx.user.update({ where: { id }, data: { emailVerifiedAt: new Date(), version: { increment: 1 } } });
      await tx.auditLog.create({ data: { action: 'ACCOUNTS.DEV_DEMO_VERIFIED', entityType: 'User', entityId: id, reason: 'Synthetic development-only verification for original demo identity; not real email ownership. Production rejects demo accounts.', correlationId: randomUUID() } });
      updated++;
    }
    return { status: 'PASS', updated, scope: 'original ADMIN/STAFF demos; development only; no password/status change' };
  });
  console.log(JSON.stringify(result));
} catch { console.error('DEMO_VERIFICATION_BLOCKED'); process.exitCode = 1; }
finally { await disconnectDatabase(); }
