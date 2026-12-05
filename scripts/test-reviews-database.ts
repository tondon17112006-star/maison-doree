import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { parse } from 'dotenv';
import type { Prisma } from '../server/src/generated/prisma/client.js';
import type { SessionActor, SessionDatabase } from '../server/src/modules/session/session.types.js';
import type { ReviewDatabase } from '../server/src/modules/reviews/review.service.js';

const local = parse(readFileSync(new URL('../.env', import.meta.url)));
if (process.env.NODE_ENV === 'production' || local.NODE_ENV === 'production') throw new Error('REVIEW_TEST_PRODUCTION_FORBIDDEN');
process.env.NODE_ENV = 'test';
const { getPrismaClient, disconnectDatabase } = await import('../server/src/config/prisma.js');
const { createReviewService } = await import('../server/src/modules/reviews/review.service.js');
const { createSessionService, publicUser } = await import('../server/src/modules/session/session.service.js');
const { createOrderService } = await import('../server/src/modules/orders/order.service.js');
const { createCashService } = await import('../server/src/modules/payments/cash.service.js');
const { createApp } = await import('../server/src/app.js');
const { env } = await import('../server/src/config/env.js');
const { default: request } = await import('supertest');
const { hash } = await import('bcryptjs');
const db = getPrismaClient(), checks: Array<{ name: string; status: string; code?: string }> = [], fixtureIds: string[] = [];
const context = () => ({ ip: `review-test:${randomUUID()}`, requestId: randomUUID() });
const errorCode = (error: unknown) => typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' ? error.code : 'ASSERTION_FAILED';
async function check(name: string, work: () => Promise<void>) { try { await work(); checks.push({ name, status: 'PASS' }); } catch (e) { checks.push({ name, status: 'FAIL', code: errorCode(e) }); } console.log(JSON.stringify(checks.at(-1))); }
async function rejects(work: () => Promise<unknown>, code: string) { await assert.rejects(work, error => errorCode(error) === code); }
const rollback = new Error('REVIEWS_ROLLBACK');
try {
  const originalReviews = await db.review.findMany({ orderBy: { id: 'asc' } });
  const originalOrders = await db.order.findMany({ orderBy: { id: 'asc' } });
  const originalPayments = await db.payment.findMany({ orderBy: { id: 'asc' } });
  const history = await db.$queryRaw`SELECT migration_name,checksum,finished_at,rolled_back_at FROM dbo._prisma_migrations ORDER BY migration_name`;
  try { await db.$transaction(async tx => {
    let clock = Date.now(); const now = () => new Date(clock);
    const facade: SessionDatabase & ReviewDatabase = { $transaction: async <T>(work: (client: Prisma.TransactionClient) => Promise<T>) => work(tx), user: tx.user, refreshToken: tx.refreshToken, passwordResetGrant: tx.passwordResetGrant, oTPVerification: tx.oTPVerification, oAuthFlow: tx.oAuthFlow, review: tx.review };
    const service = createReviewService({ db: facade, now }), session = createSessionService({ db: facade, now });
    const password = `QAReview${randomBytes(12).toString('hex')}A7`, passwordHash = await hash(password, 12);
    async function user(roleCode = 'CUSTOMER', verified = true) { const row = await tx.user.create({ data: { fullName: 'QA11 review fixture', email: `qa11-${randomUUID()}@example.invalid`, roleCode, isDemo: true, passwordHash, emailVerifiedAt: verified ? now() : null } }); fixtureIds.push(row.id); return row; }
    const customer = await user(), other = await user(), admin = await user('ADMIN'), staff = await user('STAFF'), unverified = await user('CUSTOMER', false);
    const actor = (u: typeof customer): SessionActor => ({ user: publicUser(u, false), familyId: randomUUID() });
    const owner = actor(customer), outsider = actor(other), moderator = actor(admin);
    const menu = await tx.menuItem.findFirstOrThrow({ where: { deletedAt: null, category: { isActive: true, deletedAt: null } } });
    async function order(status = 'COMPLETED', ownerId = customer.id) { return tx.order.create({ data: { code: `QA11-${randomUUID().slice(0, 28)}`, customerId: ownerId, createdById: ownerId, type: 'TAKEAWAY', status, contactName: 'QA11 review eligibility fixture', contactPhone: '0901234567', subtotal: 0, totalAmount: 0, items: { create: [{ menuItemId: menu.id, itemNameSnapshot: menu.name, unitPrice: 0, quantity: 1, lineSubtotal: 0, lineTotal: 0 }, { menuItemId: menu.id, itemNameSnapshot: `${menu.name} second portion`, unitPrice: 0, quantity: 1, lineSubtotal: 0, lineTotal: 0 }] } }, include: { items: { orderBy: { id: 'asc' } } } }); }
    const completed = await order(), pending = await order('PENDING'), cancelled = await order('CANCELLED'), otherOrder = await order('COMPLETED', other.id);
    const input = { reviewType: 'DISH', orderItemId: completed.items[0]!.id, rating: 5, comment: 'QA11 mon an ngon, phuc vu chu dao.' };
    const baseline = await tx.review.aggregate({ where: { menuItemId: menu.id, reviewType: 'DISH', moderationStatus: 'PUBLISHED' }, _count: { _all: true }, _sum: { rating: true } });
    let dish = await service.create(completed.id, input, owner, context());
    await check('SQL completed-order owner creates PENDING dish review from actual order item', async () => { const r = await tx.review.findUniqueOrThrow({ where: { id: dish.id } }); assert.equal(r.customerId, customer.id); assert.equal(r.orderItemId, input.orderItemId); assert.equal(r.menuItemId, menu.id); assert.equal(r.moderationStatus, 'PENDING'); assert.equal(dish.version, 1); assert.equal(await tx.auditLog.count({ where: { entityId: r.id, action: 'REVIEW.CREATE' } }), 1); });
    await check('SQL pending review is excluded from public list and average', async () => { const r = await service.published(menu.slug, {}); assert.equal(r.total, baseline._count._all); assert.ok(!r.data.some(v => v.id === dish.id)); });
    await check('SQL duplicate request cannot create a second review', async () => { await rejects(() => service.create(completed.id, input, owner, context()), 'REVIEW_DUPLICATE'); assert.equal(await tx.review.count({ where: { customerId: customer.id, orderItemId: input.orderItemId } }), 1); });
    await check('SQL service review has independent unique target and no item/menu override', async () => { const r = await service.create(completed.id, { reviewType: 'SERVICE', rating: 4, comment: 'QA11 dich vu chu dao.' }, owner, context()); assert.equal(r.orderItemId, null); assert.equal(r.menuItemId, null); await rejects(() => service.create(completed.id, { reviewType: 'SERVICE', rating: 4, comment: 'QA11 gui lai dich vu.' }, owner, context()), 'REVIEW_DUPLICATE'); });
    await check('SQL rejects incomplete and cancelled orders', async () => { for (const o of [pending, cancelled]) await rejects(() => service.create(o.id, { reviewType: 'SERVICE', rating: 4, comment: 'QA11 invalid eligible.' }, owner, context()), 'REVIEW_ORDER_INCOMPLETE'); });
    await check('SQL owner and bought-item checks prevent IDOR and guessed item IDs', async () => { await rejects(() => service.orderReviews(completed.id, outsider), 'REVIEW_NOT_FOUND'); await rejects(() => service.create(otherOrder.id, { reviewType: 'SERVICE', rating: 5, comment: 'QA11 invalid ownership.' }, owner, context()), 'REVIEW_NOT_FOUND'); await rejects(() => service.create(completed.id, { ...input, orderItemId: otherOrder.items[0]!.id }, owner, context()), 'REVIEW_ITEM_INVALID'); });
    await check('SQL STAFF/ADMIN cannot submit customer reviews or forge CUSTOMER actor role', async () => { for (const u of [staff, admin]) await rejects(() => service.create(completed.id, input, { ...actor(u), user: { ...actor(u).user, roleCode: 'CUSTOMER' } }, context()), 'ROLE_FORBIDDEN'); await rejects(() => service.list({}, owner, true), 'ROLE_FORBIDDEN'); });
    await check('SQL unverified customer is denied', () => rejects(() => service.create(completed.id, input, actor(unverified), context()), 'REVIEW_AUTH_REQUIRED'));
    await check('SQL moderator approves without changing text/rating and public summary is correct', async () => { dish = await service.moderate(dish.id, { version: dish.version, moderationStatus: 'PUBLISHED' }, moderator, context()); const published = await service.published(menu.slug, {}); assert.equal(published.total, baseline._count._all + 1); assert.equal(published.averageRating, Math.round(((baseline._sum.rating ?? 0) + 5) / (baseline._count._all + 1) * 10) / 10); const visible = published.data.find(r => r.id === dish.id)!; assert.equal(visible.comment, input.comment); assert.ok(!JSON.stringify(published).includes(customer.email!)); assert.ok(!('customerId' in visible)); assert.ok(!('orderId' in visible)); });
    await check('SQL owner edit requeues PENDING, removes published score and audits before/after', async () => { dish = await service.edit(dish.id, { version: dish.version, rating: 3, comment: 'QA11 nhan xet sua can duyet lai.' }, owner, context()); assert.equal(dish.moderationStatus, 'PENDING'); assert.equal((await service.published(menu.slug, {})).total, baseline._count._all); const audit = await tx.auditLog.findFirstOrThrow({ where: { action: 'REVIEW.EDIT', entityId: dish.id } }); assert.equal(JSON.parse(audit.beforeJson!).rating, 5); assert.equal(JSON.parse(audit.afterJson!).rating, 3); });
    await check('SQL stale version cannot overwrite customer content', () => rejects(() => service.edit(dish.id, { version: 1, rating: 1, comment: 'QA11 stale update rejected.' }, owner, context()), 'REVIEW_STALE'));
    await check('SQL only ADMIN moderates; rejection requires reason and remains private', async () => { await rejects(() => service.moderate(dish.id, { version: dish.version, moderationStatus: 'PUBLISHED' }, actor(staff), context()), 'ROLE_FORBIDDEN'); await assert.rejects(() => service.moderate(dish.id, { version: dish.version, moderationStatus: 'REJECTED' }, moderator, context())); dish = await service.moderate(dish.id, { version: dish.version, moderationStatus: 'REJECTED', reason: 'QA11 moderation reason.' }, moderator, context()); assert.equal((await service.published(menu.slug, {})).total, baseline._count._all); assert.equal(dish.rating, 3); });
    await check('SQL stale moderation conflicts and content is not administrator-editable', async () => { await rejects(() => service.moderate(dish.id, { version: 1, moderationStatus: 'PUBLISHED' }, moderator, context()), 'REVIEW_STALE'); await assert.rejects(() => service.moderate(dish.id, { version: dish.version, moderationStatus: 'PUBLISHED', rating: 1 }, moderator, context())); });
    await check('SQL edit window is enforced at the boundary', async () => { const saved = clock; clock = new Date(dish.createdAt).getTime() + 168 * 3600000; await rejects(() => service.edit(dish.id, { version: dish.version, rating: 4, comment: 'QA11 too late update.' }, owner, context()), 'REVIEW_EDIT_EXPIRED'); clock = saved; });
    await check('SQL two competing moderation versions permit only one conditional update', async () => { const results = await Promise.allSettled([service.moderate(dish.id, { version: dish.version, moderationStatus: 'PUBLISHED' }, moderator, context()), service.moderate(dish.id, { version: dish.version, moderationStatus: 'HIDDEN', reason: 'QA11 competing moderation.' }, moderator, context())]); assert.equal(results.filter(r => r.status === 'fulfilled').length, 1); assert.equal(results.filter(r => r.status === 'rejected' && errorCode(r.reason) === 'REVIEW_STALE').length, 1); dish = (await service.orderReviews(completed.id, owner)).targets.find(t => t.orderItemId === input.orderItemId)!.review!; });
    await check('SQL second independent SPID is excluded by the transaction-owned review order lock', async () => { const spid = (await tx.$queryRaw<Array<{ spid: number }>>`SELECT @@SPID AS spid`)[0]!.spid; await db.$transaction(async second => { const resource = `review:order:${completed.id.toLowerCase()}`; const rows = await second.$queryRaw<Array<{ spid: number; result: number }>>`DECLARE @r int; EXEC @r=sys.sp_getapplock @Resource=${resource},@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=100; SELECT @@SPID AS spid,@r AS result;`; assert.notEqual(spid, rows[0]!.spid); assert.equal(rows[0]!.result, -1); }); });
    await check('SQL admin filters/pagination and owner-only review history', async () => { const list = await service.list({ moderationStatus: dish.moderationStatus, reviewType: 'DISH', rating: 3, pageSize: 1 }, moderator, true); assert.ok(list.data.some(r => r.id === dish.id)); assert.equal(list.pageSize, 1); const mine = await service.list({}, owner); assert.equal(mine.total, 2); assert.ok(mine.data.every(r => !('customer' in r))); });
    const app = createApp({ logging: false, sessionService: session, reviewService: service, orderService: createOrderService({ db: facade }), cashService: createCashService({ db: facade }) });
    await check('HTTP auth, CSRF, RBAC, strict public query and published-only DTO', async () => {
      assert.equal((await request(app).get(`/api/v1/orders/${completed.id}/reviews`)).status, 401);
      const login = await session.login({ identifier: customer.email!, password }, context()); const adminLogin = await session.login({ identifier: admin.email!, password }, context());
      assert.equal((await request(app).get('/api/v1/admin/reviews').set('Authorization', `Bearer ${login.accessToken}`)).status, 403);
      assert.equal((await request(app).patch(`/api/v1/reviews/${dish.id}`).set('Authorization', `Bearer ${login.accessToken}`).send({})).status, 403);
      const csrf = await request(app).get('/api/v1/auth/csrf'); const cookies = [csrf.headers['set-cookie']].flat().map((c: string) => c.split(';')[0]).filter((c: string | undefined) => c && !c.endsWith('=')).join('; ');
      const headers = { Origin: env.WEB_ORIGIN, Cookie: cookies, 'X-CSRF-Token': csrf.body.data.csrfToken };
      assert.equal((await request(app).post(`/api/v1/orders/${completed.id}/reviews`).set(headers).set('Authorization', `Bearer ${login.accessToken}`).send({ ...input, moderationStatus: 'PUBLISHED' })).status, 400);
      assert.equal((await request(app).get('/api/v1/admin/reviews').set('Authorization', `Bearer ${adminLogin.accessToken}`)).status, 200);
      assert.equal((await request(app).get(`/api/v1/menu-items/${menu.slug}/reviews?moderationStatus=PENDING`)).status, 400);
      const pub = await request(app).get(`/api/v1/menu-items/${menu.slug}/reviews`); assert.equal(pub.status, 200); assert.ok(!JSON.stringify(pub.body).includes(customer.email!));
    });
    if (process.argv.includes('--browser')) {
      const browserOrder = await order();
      const { reviewsBrowser } = await import('./reviews-browser.js');
      await reviewsBrowser({ app, tx, origin: local.WEB_ORIGIN ?? 'http://localhost:5173', apiUrl: local.VITE_API_URL ?? 'http://localhost:3000/api/v1', customerEmail: customer.email!, adminEmail: admin.email!, password, orderId: browserOrder.id, itemId: browserOrder.items[0]!.id, itemName: browserOrder.items[0]!.itemNameSnapshot, menuSlug: menu.slug, check });
    }
    throw rollback;
  }, { isolationLevel: 'Serializable', timeout: 240000, maxWait: 10000 }); } catch (error) { if (error !== rollback) throw error; }
  await check('SQL all review fixtures rollback; original Reviews/Orders/Payments and migration checksums unchanged', async () => { assert.deepEqual(await db.review.findMany({ orderBy: { id: 'asc' } }), originalReviews); assert.deepEqual(await db.order.findMany({ orderBy: { id: 'asc' } }), originalOrders); assert.deepEqual(await db.payment.findMany({ orderBy: { id: 'asc' } }), originalPayments); assert.equal(await db.user.count({ where: { id: { in: fixtureIds } } }), 0); assert.deepEqual(await db.$queryRaw`SELECT migration_name,checksum,finished_at,rolled_back_at FROM dbo._prisma_migrations ORDER BY migration_name`, history); });
} catch (error) { checks.push({ name: 'Review SQL harness', status: 'FAIL', code: errorCode(error) }); console.log(JSON.stringify(checks.at(-1))); }
finally { await disconnectDatabase(); await mkdir('artifacts/prompt11', { recursive: true }); const report = { finishedAt: new Date().toISOString(), pass: checks.filter(c => c.status === 'PASS').length, fail: checks.filter(c => c.status === 'FAIL').length, source: 'Prisma/SQL Server rollback fixtures; browser, when enabled, forwards to real SQL-backed Express; no mock business responses; no payment confirmation or provider call', checks }; await writeFile('artifacts/prompt11/reviews-report.json', JSON.stringify(report, null, 2) + '\n'); console.log(JSON.stringify({ pass: report.pass, fail: report.fail })); if (report.fail) process.exitCode = 1; }
