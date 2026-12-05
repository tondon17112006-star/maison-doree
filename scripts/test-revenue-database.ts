import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { parse } from 'dotenv';
import ExcelJS from 'exceljs';
import type { Prisma, User } from '../server/src/generated/prisma/client.js';
import type { SessionDatabase, SessionActor } from '../server/src/modules/session/session.types.js';
const local = parse(readFileSync(new URL('../.env', import.meta.url)));
if (process.env.NODE_ENV === 'production' || local.NODE_ENV === 'production') throw new Error('REVENUE_TEST_PRODUCTION_FORBIDDEN');
process.env.NODE_ENV = 'test';
const { getPrismaClient, disconnectDatabase } = await import('../server/src/config/prisma.js');
const { createRevenueService } = await import('../server/src/modules/revenue/revenue.service.js');
const { buildRevenueXlsx } = await import('../server/src/modules/revenue/revenue.xlsx.js');
const { createSessionService, publicUser } = await import('../server/src/modules/session/session.service.js');
const { createApp } = await import('../server/src/app.js');
const { default: request } = await import('supertest');
const { hash } = await import('bcryptjs');
const db = getPrismaClient(), checks: Array<{ name: string; status: string; code?: string }> = [], fixtureIds: string[] = [];
const context = () => ({ ip: `revenue-qa:${randomUUID()}`, requestId: randomUUID() });
const actor = (user: User): SessionActor => ({ user: publicUser(user, false), familyId: randomUUID() });
const code = (e: unknown) => typeof e === 'object' && e !== null && 'code' in e ? String(e.code) : 'ASSERTION_FAILED';
async function check(name: string, work: () => Promise<void>) { try { await work(); checks.push({ name, status: 'PASS' }); } catch (e) { checks.push({ name, status: 'FAIL', code: code(e) }); console.log(e instanceof assert.AssertionError ? e.message : code(e)); } console.log(JSON.stringify(checks.at(-1))); }
const q = { from: '2040-01-15', to: '2040-01-15' }, both = { ...q, to: '2040-01-16' };
const rollback = new Error('REVENUE_FIXTURE_ROLLBACK');
let evidence: unknown;
try {
  await mkdir('artifacts/prompt12', { recursive: true });
  const originals = await db.$transaction(async tx => ({ payments: await tx.$queryRaw`SELECT id,status,CONVERT(varchar(48),amount) AS amount,version,paidAt FROM dbo.Payments ORDER BY id`, refunds: await tx.refund.findMany({ orderBy: { id: 'asc' } }), orders: await tx.$queryRaw`SELECT id,status,version,CONVERT(varchar(48),totalAmount) AS amount FROM dbo.Orders ORDER BY id`, items: await tx.$queryRaw`SELECT id,quantity,CONVERT(varchar(48),lineTotal) AS amount FROM dbo.OrderItems ORDER BY id`, history: await tx.$queryRaw`SELECT migration_name,checksum,finished_at,rolled_back_at FROM dbo._prisma_migrations ORDER BY migration_name` }));
  const realAdmin = await db.user.findFirstOrThrow({ where: { roleCode: 'ADMIN', isDemo: false, status: 'ACTIVE', emailVerifiedAt: { not: null }, deletedAt: null } });
  const realService = createRevenueService();
  await check('Actual SQL report includes reference order 776000 exactly once, without assuming overall revenue', async () => {
    const reference = await db.$queryRaw<Array<{ id: string; code: string; status: string; amount: string }>>`SELECT id,code,status,CONVERT(varchar(48),totalAmount) AS amount FROM dbo.Orders WHERE code='MD-O-20261130-EE224E18FE'`;
    assert.equal(reference.length, 1); assert.equal(reference[0]!.amount, '776000');
    const real = await realService.report({ from: '2026-01-01', to: '2026-12-31', pageSize: 100 }, actor(realAdmin), context(), true);
    const found = real.transactions.filter(r => r.orderId.toLowerCase() === reference[0]!.id.toLowerCase() && r.kind === 'PAYMENT');
    assert.equal(found.length, 1); assert.equal(found[0]!.amount, '776000');
    const [independent] = await db.$queryRaw<Array<{ collected: string; refunded: string; transactionCount: number }>>`
      SELECT (SELECT CONVERT(varchar(48),COALESCE(SUM(CAST(amount AS decimal(38,0))),0)) FROM dbo.Payments WHERE status IN ('SUCCEEDED','REFUNDED') AND paidAt>='2025-12-31T17:00:00' AND paidAt<'2026-12-31T17:00:00') AS collected,
      (SELECT CONVERT(varchar(48),COALESCE(SUM(CAST(amount AS decimal(38,0))),0)) FROM dbo.Refunds WHERE status='SUCCEEDED' AND verifiedAt>='2025-12-31T17:00:00' AND verifiedAt<'2026-12-31T17:00:00') AS refunded,
      (SELECT COUNT(*) FROM dbo.Payments WHERE status IN ('SUCCEEDED','REFUNDED') AND paidAt>='2025-12-31T17:00:00' AND paidAt<'2026-12-31T17:00:00') AS transactionCount`;
    assert.equal(real.summary.collected, independent!.collected); assert.equal(real.summary.refunded, independent!.refunded); assert.equal(real.summary.transactionCount, independent!.transactionCount);
    assert.equal(real.summary.netRevenue, (BigInt(independent!.collected) - BigInt(independent!.refunded)).toString());
    const bytes = await buildRevenueXlsx(real); await writeFile('artifacts/prompt12/revenue-2026.xlsx', bytes);
    const book = new ExcelJS.Workbook(); await book.xlsx.load(Uint8Array.from(bytes).buffer);
    assert.equal(String(book.getWorksheet('Tong hop')!.getCell('C8').value), real.summary.collected); assert.equal(String(book.getWorksheet('Tong hop')!.getCell('C9').value), real.summary.refunded);
    const detail = book.getWorksheet('Chi tiet')!, sums = { PAYMENT: 0n, REFUND: 0n };
    detail.eachRow((row, n) => { if (n >= 8) sums[row.getCell(2).value === 'Thu tiền' ? 'PAYMENT' : 'REFUND'] += BigInt(String(row.getCell(7).value)); });
    assert.equal(sums.PAYMENT.toString(), real.summary.collected); assert.equal(sums.REFUND.toString(), real.summary.refunded);
    evidence = { referenceOrder: { ...reference[0], paymentRows: found.length, collected: found[0]!.amount }, actual2026: real.summary, actualRefundRows: originals.refunds.length, generatedAt: real.generatedAt, xlsxRows: real.transactions.length, migrationCount: (originals.history as unknown[]).length };
  });
  try { await db.$transaction(async tx => {
    const facade: SessionDatabase = { $transaction: async <T>(work: (t: Prisma.TransactionClient) => Promise<T>) => work(tx), user: tx.user, refreshToken: tx.refreshToken, passwordResetGrant: tx.passwordResetGrant, oTPVerification: tx.oTPVerification, oAuthFlow: tx.oAuthFlow };
    const service = createRevenueService({ db: facade }), session = createSessionService({ db: facade });
    const password = `QA12-${randomBytes(18).toString('base64url')}aA1`, passwordHash = await hash(password, 4);
    async function user(roleCode: string) { const u = await tx.user.create({ data: { fullName: 'QA12 report fixture', email: `qa12-${randomUUID()}@example.invalid`, roleCode, passwordHash, isDemo: true, emailVerifiedAt: new Date() } }); fixtureIds.push(u.id); return u; }
    const admin = await user('ADMIN'), customer = await user('CUSTOMER'), staff = await user('STAFF');
    const menu = await tx.menuItem.findFirstOrThrow({ where: { deletedAt: null } });
    async function order(name = 'QA12 snapshot') { return tx.order.create({ data: { code: `QA12-${randomUUID().slice(0, 28)}`, createdById: customer.id, customerId: customer.id, type: 'TAKEAWAY', status: 'COMPLETED', contactName: 'QA12', contactPhone: '0901234567', subtotal: 120000, totalAmount: 120000, items: { create: [{ menuItemId: menu.id, itemNameSnapshot: name, quantity: 2, unitPrice: 40000, lineSubtotal: 80000, lineTotal: 80000 }, { menuItemId: menu.id, itemNameSnapshot: name, quantity: 1, unitPrice: 40000, lineSubtotal: 40000, lineTotal: 40000 }] } } }); }
    async function payment(orderId: string, amount: string, paidAt: string, status = 'SUCCEEDED') {
      const id = randomUUID(), reference = `QA12-${randomUUID()}`;
      await tx.$executeRaw`INSERT INTO dbo.Payments(id,orderId,method,status,amount,currency,merchantReference,providerTransactionId,paidAt,updatedAt) VALUES(${id},${orderId},'CASH',${status},CAST(${amount} AS decimal(18,0)),'VND',${reference},${reference},${new Date(paidAt)},SYSUTCDATETIME())`; return id;
    }
    async function refund(paymentId: string, amount: string, date: string, status = 'SUCCEEDED') { return tx.refund.create({ data: { paymentId, amount, status, reason: 'QA12 rollback-only refund fixture', requestedById: admin.id, verifiedById: admin.id, verifiedAt: new Date(date), idempotencyKey: randomUUID() } }); }
    const a = await order(), b = await order(), c = await order('=HYPERLINK("https://invalid")'), other = await order();
    const p1 = await payment(a.id, '100000', '2040-01-14T17:00:00Z'), p2 = await payment(a.id, '20000', '2040-01-15T16:59:59.999Z');
    await refund(p1, '20000', '2040-01-15T05:00:00Z'); await refund(p2, '5000', '2040-01-15T06:00:00Z', 'FAILED');
    const prior = await payment(b.id, '40000', '2040-01-14T16:59:59.999Z', 'REFUNDED'); await refund(prior, '40000', '2040-01-15T08:00:00Z');
    const full = await payment(c.id, '50000', '2040-01-15T10:00:00Z', 'REFUNDED'); await refund(full, '50000', '2040-01-16T09:00:00Z');
    for (const status of ['PENDING', 'FAILED', 'CANCELLED', 'PROCESSING']) await payment(other.id, '990000', '2040-01-15T03:00:00Z', status);
    await payment(other.id, '30000', '2040-01-16T17:00:00Z');
    for (let i = 0; i < 3; i++) await tx.paymentEvent.create({ data: { paymentId: p1, provider: 'CASH', externalEventKey: randomUUID(), payloadHash: 'a'.repeat(64), verificationStatus: 'VALID' } });
    const report = () => service.report(q, actor(admin), context());
    await check('SQL Vietnam midnight bounds, successful payments/refunds and cross-period refund are exact', async () => {
      assert.deepEqual((await report()).summary, { collected: '170000', refunded: '60000', netRevenue: '110000', orderCount: 2, transactionCount: 3, refundCount: 2 });
    });
    await check('SQL distinct paid orders prevent multiple payments/items/events multiplying sales or totals', async () => {
      const r = await report(); assert.equal(r.total, 5); assert.equal(r.topItems[0]!.quantity, '6'); assert.equal(r.topItems[0]!.itemTotal, '240000'); assert.equal(r.topItems[0]!.orderCount, 2);
      assert.equal(new Set(r.transactions.map(t => `${t.kind}:${t.id}`)).size, 5);
    });
    await check('SQL REFUNDED keeps original gross; later refund-only day can have negative net', async () => {
      const r = await service.report({ from: '2040-01-16', to: '2040-01-16' }, actor(admin), context()); assert.equal(r.summary.collected, '0'); assert.equal(r.summary.refunded, '50000'); assert.equal(r.summary.netRevenue, '-50000');
    });
    await check('SQL monthly grouping equals daily totals; pagination never changes summary', async () => {
      const r = await service.report({ ...both, groupBy: 'month', page: 2, pageSize: 1 }, actor(admin), context()); assert.equal(r.summary.netRevenue, '60000'); assert.equal(r.series.length, 1); assert.equal(r.series[0]!.period, '2040-01'); assert.equal(r.transactions.length, 1); assert.equal(r.total, 6);
    });
    await check('SQL empty period has genuine zero values without invented refunds', async () => {
      const r = await service.report({ from: '2040-03-01', to: '2040-03-02' }, actor(admin), context()); assert.equal(r.total, 0); assert.equal(r.summary.netRevenue, '0'); assert.equal(r.summary.refundCount, 0); assert.equal(r.topItems.length, 0);
    });
    await check('SQL amounts beyond JS/Excel safe precision retain every digit', async () => {
      const big = await order(); const pid = await payment(big.id, '999999999999999997', '2040-02-01T01:00:00Z'); await payment(big.id, '2', '2040-02-01T02:00:00Z'); await refund(pid, '1', '2040-02-01T03:00:00Z');
      const r = await service.report({ from: '2040-02-01', to: '2040-02-01' }, actor(admin), context()); assert.equal(r.summary.collected, '999999999999999999'); assert.equal(r.summary.netRevenue, '999999999999999998');
    });
    await check('SQL service rechecks current ADMIN role, denies forged CUSTOMER/STAFF role', async () => {
      for (const u of [customer, staff]) await assert.rejects(() => service.report(q, { ...actor(u), user: { ...publicUser(u, false), roleCode: 'ADMIN' } }, context()), e => code(e) === 'ROLE_FORBIDDEN');
    });
    await check('SQL creates view/export audits with filters/totals and no contact/token secrets', async () => {
      await service.report(q, actor(admin), context(), true); const rows = await tx.auditLog.findMany({ where: { actorId: admin.id, action: { in: ['REVENUE.VIEW', 'REVENUE.EXPORT'] } } }); assert.ok(rows.some(r => r.action === 'REVENUE.EXPORT')); assert.ok(rows.some(r => r.afterJson?.includes('170000'))); assert.ok(!JSON.stringify(rows).includes(admin.email!));
    });
    await check('SQL export includes all pages and workbook amounts reconcile with filtered SQL', async () => {
      const r = await service.report({ ...q, pageSize: 1, page: 2 }, actor(admin), context(), true); assert.equal(r.transactions.length, 5);
      const book = new ExcelJS.Workbook(); await book.xlsx.load(Uint8Array.from(await buildRevenueXlsx(r)).buffer); assert.equal(book.getWorksheet('Chi tiet')!.rowCount - 7, 5); assert.equal(book.getWorksheet('Tong hop')!.getCell('C10').value, 110000);
    });
    const app = createApp({ logging: false, sessionService: session, revenueService: service });
    await check('HTTP ADMIN-only dashboard/export enforce 401/403, strict dates and safe XLSX headers', async () => {
      for (const endpoint of ['/api/v1/admin/revenue', '/api/v1/admin/revenue/export']) {
        assert.equal((await request(app).get(endpoint).query(q)).status, 401);
        for (const u of [customer, staff]) { const s = await session.login({ identifier: u.email!, password }, context()); assert.equal((await request(app).get(endpoint).query(q).set('Authorization', `Bearer ${s.accessToken}`)).status, 403); }
      }
      const s = await session.login({ identifier: admin.email!, password }, context()), header = { Authorization: `Bearer ${s.accessToken}` };
      assert.equal((await request(app).get('/api/v1/admin/revenue').query({ ...q, from: "' OR 1=1--" }).set(header)).status, 400);
      assert.equal((await request(app).get('/api/v1/admin/revenue').query({ ...q, role: 'ADMIN' }).set(header)).status, 400);
      const res = await request(app).get('/api/v1/admin/revenue').query(q).set(header); assert.equal(res.status, 200); assert.equal(res.body.data.summary.netRevenue, '110000');
      const exportRes = await request(app).get('/api/v1/admin/revenue/export').query(q).set(header); assert.equal(exportRes.status, 200); assert.match(exportRes.headers['content-type'], /spreadsheetml/); assert.match(exportRes.headers['content-disposition'], /2040-01-15-2040-01-15.xlsx/); assert.match(exportRes.headers['cache-control'], /no-store/);
    });
    if (process.argv.includes('--browser')) {
      const { revenueBrowser } = await import('./revenue-browser.js');
      await revenueBrowser({ app, origin: local.WEB_ORIGIN ?? 'http://localhost:5173', apiUrl: local.VITE_API_URL ?? 'http://localhost:3000/api/v1', adminEmail: admin.email!, customerEmail: customer.email!, password, check });
    }
    await check('SQL inconsistent successful refund blocks report instead of inventing revenue', async () => {
      const bad = await payment(other.id, '1000', '2040-04-01T00:00:00Z', 'FAILED'); await refund(bad, '1000', '2040-04-01T01:00:00Z');
      await assert.rejects(() => service.report({ from: '2040-04-01', to: '2040-04-01' }, actor(admin), context()), e => code(e) === 'REVENUE_RECONCILIATION_REQUIRED');
    });
    throw rollback;
  }, { isolationLevel: 'Serializable', timeout: 240000, maxWait: 10000 }); } catch (e) { if (e !== rollback) throw e; }
  await check('SQL fixture rollback preserves real Orders/Items/Payments/Refunds and migration history', async () => {
    const after = await db.$transaction(async tx => ({ payments: await tx.$queryRaw`SELECT id,status,CONVERT(varchar(48),amount) AS amount,version,paidAt FROM dbo.Payments ORDER BY id`, refunds: await tx.refund.findMany({ orderBy: { id: 'asc' } }), orders: await tx.$queryRaw`SELECT id,status,version,CONVERT(varchar(48),totalAmount) AS amount FROM dbo.Orders ORDER BY id`, items: await tx.$queryRaw`SELECT id,quantity,CONVERT(varchar(48),lineTotal) AS amount FROM dbo.OrderItems ORDER BY id`, history: await tx.$queryRaw`SELECT migration_name,checksum,finished_at,rolled_back_at FROM dbo._prisma_migrations ORDER BY migration_name` }));
    assert.deepEqual(after, originals); assert.equal(await db.user.count({ where: { id: { in: fixtureIds } } }), 0);
  });
} catch (e) { checks.push({ name: 'Revenue SQL harness', status: 'FAIL', code: code(e) }); console.log(e instanceof Error ? e.message : code(e)); }
finally {
  await disconnectDatabase(); await mkdir('artifacts/prompt12', { recursive: true });
  const report = { finishedAt: new Date().toISOString(), pass: checks.filter(c => c.status === 'PASS').length, fail: checks.filter(c => c.status === 'FAIL').length, source: 'Prisma/SQL Server; synthetic successful payments/refunds exist only inside rollback transaction; actual 2026 export is real SQL; no gateway/provider called', evidence, checks };
  await writeFile('artifacts/prompt12/revenue-report.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify({ pass: report.pass, fail: report.fail })); if (report.fail) process.exitCode = 1;
}
