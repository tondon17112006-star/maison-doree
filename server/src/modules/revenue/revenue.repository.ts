import { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../middlewares/error-handler.js';
import { revenueBounds, type RevenueQuery } from './revenue.validators.js';

export interface RevenueSummary { collected: string; refunded: string; netRevenue: string; orderCount: number; transactionCount: number; refundCount: number }
export interface RevenueRow { id: string; orderId: string; orderCode: string; kind: 'PAYMENT' | 'REFUND'; method: string; occurredAt: Date; amount: string }
export interface RevenueBucket { period: string; collected: string; refunded: string; netRevenue: string }
export interface PopularItem { menuItemId: string; name: string; quantity: string; orderCount: number; itemTotal: string }
const Money = Prisma.Decimal.clone({ precision: 50 });
export const subtractMoney = (a: string, b: string) => new Money(a).minus(b).toFixed(0);
// One row per captured payment / successful refund. Never join events or order lines into this ledger.
function ledger(start: Date, end: Date) {
  return Prisma.sql`WITH Ledger AS (
    SELECT p.id,p.orderId,o.code AS orderCode,'PAYMENT' AS kind,p.method,p.paidAt AS occurredAt,CAST(p.amount AS decimal(38,0)) AS amount
    FROM dbo.Payments p INNER JOIN dbo.Orders o ON o.id=p.orderId
    WHERE p.status IN ('SUCCEEDED','REFUNDED') AND p.paidAt>=${start} AND p.paidAt<${end} AND p.currency='VND'
    UNION ALL
    SELECT r.id,p.orderId,o.code,'REFUND',p.method,r.verifiedAt,CAST(r.amount AS decimal(38,0))
    FROM dbo.Refunds r INNER JOIN dbo.Payments p ON p.id=r.paymentId INNER JOIN dbo.Orders o ON o.id=p.orderId
    WHERE r.status='SUCCEEDED' AND r.verifiedAt>=${start} AND r.verifiedAt<${end} AND p.status IN ('SUCCEEDED','REFUNDED') AND p.currency='VND'
  )`;
}
export async function readRevenue(tx: Prisma.TransactionClient, q: RevenueQuery, exporting = false) {
  const { start, end } = revenueBounds(q), cte = ledger(start, end);
  const invalid = await tx.$queryRaw<Array<{ count: number }>>`
    SELECT COUNT(*) AS count FROM dbo.Payments p LEFT JOIN dbo.Refunds r ON r.paymentId=p.id
    WHERE ((p.paidAt>=${start} AND p.paidAt<${end}) OR (r.verifiedAt>=${start} AND r.verifiedAt<${end}))
    AND ((p.status='REFUNDED' AND (r.id IS NULL OR r.status<>'SUCCEEDED'))
      OR (r.status='SUCCEEDED' AND (p.status NOT IN ('SUCCEEDED','REFUNDED') OR r.amount>p.amount OR r.verifiedAt<p.paidAt)))`;
  if (invalid[0]!.count) throw new AppError(409, 'REVENUE_RECONCILIATION_REQUIRED', 'Có dữ liệu thanh toán/hoàn tiền chưa khớp. Cần đối soát trước khi lập báo cáo.');
  const [summary] = await tx.$queryRaw<Array<Omit<RevenueSummary, 'netRevenue'> & { total: number }>>(Prisma.sql`${cte}
    SELECT CONVERT(varchar(48),COALESCE(SUM(CASE WHEN kind='PAYMENT' THEN amount ELSE 0 END),0)) AS collected,
    CONVERT(varchar(48),COALESCE(SUM(CASE WHEN kind='REFUND' THEN amount ELSE 0 END),0)) AS refunded,
    COUNT(DISTINCT CASE WHEN kind='PAYMENT' THEN orderId END) AS orderCount,
    COUNT(CASE WHEN kind='PAYMENT' THEN 1 END) AS transactionCount,COUNT(CASE WHEN kind='REFUND' THEN 1 END) AS refundCount,COUNT(*) AS total FROM Ledger`);
  if (!summary) throw new Error('Revenue SQL summary missing');
  if (exporting && summary.total > 20000) throw new AppError(413, 'REVENUE_EXPORT_TOO_LARGE', 'Tối đa 20.000 dòng mỗi file. Hãy thu hẹp khoảng ngày.');
  const buckets = await tx.$queryRaw<Array<Omit<RevenueBucket, 'netRevenue'>>>(Prisma.sql`${cte}
    SELECT period,
    CONVERT(varchar(48),SUM(CASE WHEN kind='PAYMENT' THEN amount ELSE 0 END)) AS collected,
    CONVERT(varchar(48),SUM(CASE WHEN kind='REFUND' THEN amount ELSE 0 END)) AS refunded
    FROM (SELECT LEFT(CONVERT(varchar(10),DATEADD(minute,420,occurredAt),23),CAST(${q.groupBy === 'month' ? 7 : 10} AS int)) AS period,kind,amount FROM Ledger) b GROUP BY period ORDER BY period`);
  const rows = await tx.$queryRaw<RevenueRow[]>(Prisma.sql`${cte}
    SELECT id,orderId,orderCode,kind,method,occurredAt,CONVERT(varchar(48),amount) AS amount FROM Ledger
    ORDER BY occurredAt DESC,kind,id OFFSET CAST(${exporting ? 0 : (q.page - 1) * q.pageSize} AS int) ROWS FETCH NEXT CAST(${exporting ? 20000 : q.pageSize} AS int) ROWS ONLY`);
  const topItems = await tx.$queryRaw<PopularItem[]>(Prisma.sql`
    WITH PaidOrders AS (SELECT DISTINCT orderId FROM dbo.Payments WHERE status IN ('SUCCEEDED','REFUNDED') AND paidAt>=${start} AND paidAt<${end} AND currency='VND' AND amount>0)
    SELECT TOP(10) i.menuItemId,MAX(i.itemNameSnapshot) AS name,CONVERT(varchar(48),SUM(CAST(i.quantity AS decimal(38,0)))) AS quantity,
    COUNT(DISTINCT i.orderId) AS orderCount,CONVERT(varchar(48),SUM(CAST(i.lineTotal AS decimal(38,0)))) AS itemTotal
    FROM dbo.OrderItems i INNER JOIN PaidOrders p ON p.orderId=i.orderId GROUP BY i.menuItemId ORDER BY SUM(CAST(i.quantity AS decimal(38,0))) DESC,i.menuItemId`);
  return {
    summary: { collected: summary.collected, refunded: summary.refunded, netRevenue: subtractMoney(summary.collected, summary.refunded), orderCount: summary.orderCount, transactionCount: summary.transactionCount, refundCount: summary.refundCount },
    series: buckets.map(b => ({ ...b, netRevenue: subtractMoney(b.collected, b.refunded) })),
    transactions: rows.map(r => ({ ...r, occurredAt: r.occurredAt.toISOString() })), topItems, total: summary.total,
  };
}
