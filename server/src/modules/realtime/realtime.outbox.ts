import { env } from '../../config/env.js';
import { getPrismaClient } from '../../config/prisma.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { AuthDatabase } from '../auth/auth.types.js';
import { decodeRealtime, type RealtimeEvent } from './realtime.contract.js';

interface Claim { id: string; aggregateId: string; aggregateType: string; eventType: string; payload: string | null; attempts: number; leasedUntil: Date }
export function createRealtimeOutbox(deliver: (event: RealtimeEvent) => Promise<void>, options: { db?: AuthDatabase; now?: () => Date; aggregateIds?: string[] } = {}) {
  if (Object.keys(options).length && env.NODE_ENV !== 'test') throw new Error('Realtime outbox injection requires NODE_ENV=test.');
  const database = () => options.db ?? getPrismaClient(), now = options.now ?? (() => new Date());
  async function drain() {
    const at = now(), lease = new Date(at.getTime() + 60000);
    const scope = options.aggregateIds ? options.aggregateIds.length ? Prisma.sql`AND aggregateId IN (${Prisma.join(options.aggregateIds)})` : Prisma.sql`AND 1=0` : Prisma.empty;
    // UPDATE/READPAST cannot observe an uncommitted business outbox insert.
    // This claim transaction must finish BEFORE any socket delivery.
    const rows = await database().$transaction(tx => tx.$queryRaw<Claim[]>(Prisma.sql`
      ;WITH ready AS (SELECT TOP(20) id FROM dbo.OutboxEvents WITH (UPDLOCK,READPAST,READCOMMITTEDLOCK)
        WHERE dispatchedAt IS NULL AND availableAt<=${at} AND attempts<10 AND (leasedUntil IS NULL OR leasedUntil<=${at})
        AND eventType IN ('ORDER_CHANGED','RESERVATION_CHANGED','PAYMENT_CHANGED') ${scope} ORDER BY createdAt,id)
      UPDATE o SET leasedUntil=${lease},attempts=attempts+1
      OUTPUT inserted.id,inserted.aggregateId,inserted.aggregateType,inserted.eventType,inserted.payload,inserted.attempts,inserted.leasedUntil
      FROM dbo.OutboxEvents o INNER JOIN ready r ON r.id=o.id`), { isolationLevel: 'ReadCommitted', maxWait: 5000, timeout: 10000 });
    let processed = 0;
    for (const row of rows) {
      const fence = { id: row.id, dispatchedAt: null, attempts: row.attempts, leasedUntil: row.leasedUntil };
      try {
        await deliver(decodeRealtime(row));
        await database().$transaction(tx => tx.outboxEvent.updateMany({ where: fence, data: { dispatchedAt: now(), leasedUntil: null, lastErrorCode: null } })); processed++;
      } catch {
        await database().$transaction(tx => tx.outboxEvent.updateMany({ where: fence, data: { leasedUntil: null, lastErrorCode: row.attempts >= 10 ? 'REALTIME_DEAD_LETTER' : 'REALTIME_RETRY', availableAt: new Date(now().getTime() + Math.min(60000, 1000 * 2 ** row.attempts)) } }));
      }
    }
    return { claimed: rows.length, processed };
  }
  return { drain };
}
