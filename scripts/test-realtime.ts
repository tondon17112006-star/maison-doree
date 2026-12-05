import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { parse } from 'dotenv';
import { io, type Socket } from 'socket.io-client';
import { Prisma } from '../server/src/generated/prisma/client.js';
import type { AuthDatabase } from '../server/src/modules/auth/auth.types.js';
import type { RealtimeEvent } from '../server/src/modules/realtime/realtime.contract.js';
const local = parse(readFileSync(new URL('../.env', import.meta.url)));
if (local.NODE_ENV === 'production' || process.env.NODE_ENV === 'production') throw new Error('REALTIME_TEST_PRODUCTION_FORBIDDEN');
process.env.NODE_ENV = 'test';
const { getPrismaClient, disconnectDatabase } = await import('../server/src/config/prisma.js');
const { createSessionService } = await import('../server/src/modules/session/session.service.js');
const { sessionSettings } = await import('../server/src/modules/session/session.config.js');
const { signAccess } = await import('../server/src/modules/session/session.crypto.js');
const { createOrderService } = await import('../server/src/modules/orders/order.service.js');
const { createReservationService } = await import('../server/src/modules/reservations/reservation.service.js');
const { createRealtimeServer } = await import('../server/src/modules/realtime/realtime.server.js');
const { createRealtimeOutbox } = await import('../server/src/modules/realtime/realtime.outbox.js');
const { createApp } = await import('../server/src/app.js');
const { hash } = await import('bcryptjs');
const db = getPrismaClient(), session = createSessionService(), future = new Date('2045-01-01T00:00:00Z'), scoped: string[] = [], users: string[] = [], orders: string[] = [], bookings: string[] = [], sockets: Socket[] = [];
let clock = +future;
const checks: Array<{ name: string; status: string; code?: string }> = [], root = 'artifacts/prompt14';
const context = () => ({ ip: `qa14:${randomUUID()}`, requestId: randomUUID() });
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const code = (e: unknown) => typeof e === 'object' && e !== null && 'code' in e ? String(e.code) : 'ASSERTION_FAILED';
async function check(name: string, work: () => Promise<void>) { await work(); checks.push({ name, status: 'PASS' }); console.log(JSON.stringify(checks.at(-1))); }
// Test-only scheduling: committed QA outbox rows are not consumed by the running development API.
// All production business code, constraints, transaction commits and HTTP auth remain real.
const business: AuthDatabase = { $transaction: (work, options) => db.$transaction(tx => work(new Proxy(tx, { get(target, key) {
  if (key === 'outboxEvent') return new Proxy(tx.outboxEvent, { get(delegate, method) { if (method === 'create') return (args: Prisma.OutboxEventCreateArgs) => delegate.create({ ...args, data: { ...args.data, availableAt: future } }); return Reflect.get(delegate, method); } });
  return Reflect.get(target, key);
} })), options) };
const orderService = createOrderService({ db: business }), reservationService = createReservationService({ db: business });
const http = createServer(createApp({ logging: false, orderService, reservationService }));
const hub = createRealtimeServer(http, { now: () => new Date(clock), aggregateIds: scoped, autoStart: false, heartbeatMs: 500 });
const original = { orders: await db.order.findMany({ select: { id: true, status: true, version: true }, orderBy: { id: 'asc' } }), reservations: await db.reservation.findMany({ select: { id: true, status: true, version: true }, orderBy: { id: 'asc' } }), payments: await db.$queryRaw<Array<{ id: string; status: string; version: number; amount: string }>>`SELECT id,status,version,CONVERT(varchar(40),amount) AS amount FROM dbo.Payments ORDER BY id`, history: await db.$queryRaw`SELECT migration_name,checksum,finished_at FROM dbo._prisma_migrations ORDER BY migration_name` };
const received = new Map<Socket, RealtimeEvent[]>();
await mkdir(root, { recursive: true });
await new Promise<void>(resolve => http.listen(0, '127.0.0.1', resolve)); const address = http.address(); assert.ok(address && typeof address !== 'string'); const url = `http://127.0.0.1:${address.port}`, origin = local.WEB_ORIGIN ?? 'http://localhost:5173';
async function connect(token?: string, site = origin) {
  const socket = io(url, { path: '/api/v1/socket.io', transports: ['websocket'], auth: token ? { accessToken: token } : {}, extraHeaders: { Origin: site }, reconnection: false, autoConnect: false }); sockets.push(socket); received.set(socket, []); socket.on('rt:event', e => received.get(socket)!.push(e));
  await new Promise<void>((resolve, reject) => { const timeout = setTimeout(() => reject(new Error('SOCKET_CONNECT_TIMEOUT')), 5000); socket.once('connect', () => { clearTimeout(timeout); resolve(); }); socket.once('connect_error', () => { clearTimeout(timeout); socket.disconnect(); reject(new Error('SOCKET_CONNECT_DENIED')); }); socket.connect(); }); return socket;
}
async function waitEvent(socket: Socket, id: string, version: number) {
  const until = Date.now() + 5000; while (Date.now() < until) { const e = received.get(socket)!.find(e => e.entityId.toLowerCase() === id.toLowerCase() && e.version === version); if (e) return e; await sleep(20); } throw new Error('SOCKET_EVENT_TIMEOUT');
}
async function drainAll() { for (let i = 0; i < 8; i++) { const r = await hub.drain(); if (!r.claimed) return; } }
let evidence: unknown;
try {
  const password = `QA14-${randomBytes(18).toString('hex')}Aa1!`, passwordHash = await hash(password, 4);
  async function user(roleCode: string) { const row = await db.user.create({ data: { fullName: 'QA14 realtime acceptance', email: `qa14-${randomUUID()}@example.invalid`, passwordHash, roleCode, emailVerifiedAt: new Date(), isDemo: true } }); users.push(row.id); const result = await session.login({ identifier: row.email!, password }, context()); return { row, result, actor: await session.authenticate(result.accessToken) }; }
  const customer = await user('CUSTOMER'), outsider = await user('CUSTOMER'), staff = await user('STAFF'), admin = await user('ADMIN');
  const menu = await db.menuItem.findFirstOrThrow({ where: { isAvailable: true, deletedAt: null, category: { isActive: true, deletedAt: null } } });
  const localTomorrow = new Date(Date.now() + 86400000 + 7 * 3600000).toISOString().slice(0, 10), startsAt = `${localTomorrow}T13:00:00+07:00`;
  const orderInput = { type: 'TAKEAWAY', items: [{ menuItemId: menu.id.toLowerCase(), quantity: 1 }], requestedReadyAt: startsAt };
  async function newOrder() { const q = await orderService.quote(orderInput, customer.actor); const row = await orderService.create({ ...orderInput, quoteHash: q.quoteHash, contactName: 'QA14 realtime fixture', contactPhone: '0901234567', paymentMethod: 'CASH' }, customer.actor, randomUUID()); orders.push(row.id); scoped.push(row.id); const payment = await db.payment.findMany({ where: { orderId: row.id }, select: { id: true } }); scoped.push(...payment.map(p => p.id)); return row; }
  async function newBooking() { const free = await reservationService.availability({ startsAt, partySize: 2 }); const area = free.data.find(a => a.available); assert.ok(area); const row = await reservationService.create({ startsAt, partySize: 2, areaId: area.areaId, contactName: 'QA14 realtime fixture', contactPhone: '0901234567' }, customer.actor, randomUUID()); bookings.push(row.id); scoped.push(row.id); return row; }
  await check('Socket authentication rejects missing/forged/expired JWT and unauthorized origin', async () => {
    await assert.rejects(() => connect()); await assert.rejects(() => connect('x'.repeat(100))); await assert.rejects(() => connect(customer.result.accessToken, 'https://untrusted.invalid'));
    const expired = await signAccess(sessionSettings(), customer.row.id, customer.actor.familyId, new Date(Date.now() - 1000000)); await assert.rejects(() => connect(expired));
  });
  const ownerSocket = await connect(customer.result.accessToken), otherSocket = await connect(outsider.result.accessToken), staffSocket = await connect(staff.result.accessToken), adminSocket = await connect(admin.result.accessToken);
  const order = await newOrder(), booking = await newBooking();
  await check('Socket server-derived user/role rooms and resource ownership enforce SQL RBAC', async () => {
    const owner = hub.io.sockets.sockets.get(ownerSocket.id!)!; assert.ok(owner.rooms.has(`user:${customer.row.id.toLowerCase()}`)); assert.ok(!owner.rooms.has('role:staff'));
    assert.ok(hub.io.sockets.sockets.get(staffSocket.id!)!.rooms.has('role:staff')); assert.ok(hub.io.sockets.sockets.get(adminSocket.id!)!.rooms.has('role:admin'));
    for (const [socket, kind, id, allowed] of [[ownerSocket, 'order', order.id, true], [ownerSocket, 'booking', booking.id, true], [otherSocket, 'order', order.id, false], [otherSocket, 'booking', booking.id, false], [staffSocket, 'order', order.id, true]] as const) {
      const result = await socket.timeout(3000).emitWithAck('rt:subscribe', { kind, id }); assert.equal(result.ok, allowed);
    }
    const forged = await ownerSocket.timeout(3000).emitWithAck('rt:subscribe', { kind: 'order', id: order.id, role: 'ADMIN' }); assert.equal(forged.ok, false);
  });
  await check('Committed Orders/Reservations outbox reaches owner and STAFF/ADMIN, never other CUSTOMER', async () => {
    await drainAll(); await waitEvent(ownerSocket, order.id, 1); await waitEvent(ownerSocket, booking.id, 1); await waitEvent(staffSocket, order.id, 1); await waitEvent(staffSocket, booking.id, 1); await waitEvent(adminSocket, order.id, 1);
    assert.equal(received.get(otherSocket)!.length, 0); assert.ok(received.get(ownerSocket)!.every(e => Object.keys(e).every(k => ['eventId', 'type', 'entityId', 'orderId', 'version', 'status'].includes(k))));
  });
  await check('SQL rollback emits nothing; independent READPAST claim cannot consume uncommitted row', async () => {
    const sentinel = new Error('QA14_ROLLBACK'), eventId = randomUUID();
    try { await db.$transaction(async tx => {
      await tx.outboxEvent.create({ data: { id: eventId, aggregateType: 'Order', aggregateId: order.id, eventType: 'ORDER_CHANGED', payload: JSON.stringify({ orderId: order.id, version: 1, status: 'PENDING' }), availableAt: future } });
      const consumerSpid = await db.$queryRaw<Array<{ id: number }>>`SELECT @@SPID AS id`, writerSpid = await tx.$queryRaw<Array<{ id: number }>>`SELECT @@SPID AS id`; assert.notEqual(consumerSpid[0]!.id, writerSpid[0]!.id);
      await hub.drain(); assert.ok(!received.get(ownerSocket)!.some(e => e.eventId === eventId)); throw sentinel;
    }, { timeout: 15000 }); } catch (e) { if (e !== sentinel) throw e; }
    assert.equal(await db.outboxEvent.count({ where: { id: eventId } }), 0); await drainAll(); assert.ok(!received.get(ownerSocket)!.some(e => e.eventId === eventId));
  });
  let currentOrder = await orderService.detail(order.id, staff.actor);
  await check('STAFF status transaction COMMIT updates SQL and pushes matching order version', async () => {
    currentOrder = await orderService.status(order.id, { status: 'CONFIRMED', expectedStatus: currentOrder.status, version: currentOrder.version }, staff.actor); await drainAll(); const e = await waitEvent(ownerSocket, order.id, currentOrder.version); assert.equal(e.status, 'CONFIRMED'); assert.equal((await db.order.findUniqueOrThrow({ where: { id: order.id } })).version, e.version);
  });
  await check('STAFF booking status COMMIT pushes matching reservation version', async () => {
    const row = await reservationService.status(booking.id, { status: 'CONFIRMED', expectedStatus: 'PENDING', version: 1 }, staff.actor); await drainAll(); const e = await waitEvent(ownerSocket, booking.id, row.version); assert.equal(e.status, 'CONFIRMED');
  });
  await check('Lease races dispatch only one event and retry survives publisher failure without deleting data', async () => {
    const id = randomUUID(); await db.outboxEvent.create({ data: { id, aggregateType: 'Order', aggregateId: order.id, eventType: 'ORDER_CHANGED', payload: JSON.stringify({ orderId: order.id, status: currentOrder.status, version: currentOrder.version }), availableAt: future } });
    let calls = 0; const worker = createRealtimeOutbox(async () => { calls++; throw new Error('QA14_FAILURE'); }, { aggregateIds: [order.id], now: () => new Date(clock) });
    await Promise.all([worker.drain(), worker.drain()]); assert.equal(calls, 1); let row = await db.outboxEvent.findUniqueOrThrow({ where: { id } }); assert.equal(row.attempts, 1); assert.equal(row.dispatchedAt, null); assert.equal(row.lastErrorCode, 'REALTIME_RETRY');
    clock += 60001; await drainAll(); row = await db.outboxEvent.findUniqueOrThrow({ where: { id } }); assert.ok(row.dispatchedAt); assert.equal(row.attempts, 2);
  });
  await check('Worker crash lease is recovered; retry cap and OTP consumer isolation remain intact', async () => {
    const id = randomUUID(), otpId = randomUUID();
    await db.outboxEvent.create({ data: { id, aggregateType: 'Order', aggregateId: order.id, eventType: 'ORDER_CHANGED', payload: JSON.stringify({ orderId: order.id, status: currentOrder.status, version: currentOrder.version }), availableAt: future, leasedUntil: new Date(clock + 60000), attempts: 1 } });
    await db.outboxEvent.create({ data: { id: otpId, aggregateType: 'QA14_NO_PROVIDER', aggregateId: order.id, eventType: 'AUTH_OTP', availableAt: future } });
    await drainAll(); assert.equal((await db.outboxEvent.findUniqueOrThrow({ where: { id } })).attempts, 1); clock += 60001; await drainAll(); assert.equal((await db.outboxEvent.findUniqueOrThrow({ where: { id } })).attempts, 2); assert.equal((await db.outboxEvent.findUniqueOrThrow({ where: { id: otpId } })).attempts, 0);
    const bad = await db.outboxEvent.create({ data: { aggregateType: 'Order', aggregateId: order.id, eventType: 'ORDER_CHANGED', payload: '{}', availableAt: future, attempts: 9 } }); await drainAll(); const failed = await db.outboxEvent.findUniqueOrThrow({ where: { id: bad.id } }); assert.equal(failed.attempts, 10); assert.equal(failed.dispatchedAt, null); assert.equal(failed.lastErrorCode, 'REALTIME_DEAD_LETTER');
  });
  await check('Expired/SQL-revoked live sessions disconnect and cannot receive future events', async () => {
    const short = await signAccess({ ...sessionSettings(), accessTtl: 2 }, customer.row.id, customer.actor.familyId, new Date()), expiring = await connect(short);
    await new Promise<void>((resolve, reject) => { const t = setTimeout(() => reject(new Error('EXPIRY_TIMEOUT')), 3500); expiring.once('disconnect', () => { clearTimeout(t); resolve(); }); });
    await session.logout(outsider.result.refreshToken, context()); await new Promise<void>((resolve, reject) => { if (!otherSocket.connected) return resolve(); const t = setTimeout(() => reject(new Error('REVOCATION_TIMEOUT')), 2500); otherSocket.once('disconnect', () => { clearTimeout(t); resolve(); }); }); await assert.rejects(() => connect(outsider.result.accessToken));
  });
  for (const socket of sockets) socket.disconnect();
  if (process.argv.includes('--browser')) {
    const { realtimeBrowser } = await import('./realtime-browser.js');
    await realtimeBrowser({ httpPort: address.port, hub, origin, apiUrl: local.VITE_API_URL ?? 'http://localhost:3000/api/v1', customerEmail: customer.row.email!, staffEmail: staff.row.email!, password, newOrder, newBooking, check });
  }
  evidence = { originalOrders: original.orders.length, originalReservations: original.reservations.length, committedQaOrders: orders.length, committedQaBookings: bookings.length, socketTestsUseRealJwtAndSql: true };
} catch (e) { checks.push({ name: 'Realtime acceptance harness', status: 'FAIL', code: code(e) }); console.log(e instanceof Error ? e.message : code(e)); }
finally {
  for (const socket of sockets) socket.disconnect();
  try {
    // Immutable QA histories remain. Only newly created QA rows are cancelled/disabled; never delete real history.
    const fixtureStaff = await db.user.findFirst({ where: { id: { in: users }, roleCode: 'STAFF' } });
    if (fixtureStaff) {
      const { publicUser } = await import('../server/src/modules/session/session.service.js'); const actor = { user: publicUser(fixtureStaff, false), familyId: randomUUID() };
      for (const id of orders) { const row = await orderService.detail(id, actor); if (!['COMPLETED', 'CANCELLED'].includes(row.status)) await orderService.status(id, { status: 'CANCELLED', expectedStatus: row.status, version: row.version, reason: 'QA14 realtime cleanup - no money collected' }, actor); }
      for (const id of bookings) { const row = await reservationService.detail(id, actor); if (!['COMPLETED', 'CANCELLED'].includes(row.status)) await reservationService.status(id, { status: 'CANCELLED', expectedStatus: row.status, version: row.version, reason: 'QA14 realtime cleanup' }, actor); }
    }
    await drainAll();
    await db.$transaction(async tx => {
      await tx.outboxEvent.updateMany({ where: { aggregateId: { in: scoped }, dispatchedAt: null }, data: { dispatchedAt: new Date(), leasedUntil: null, lastErrorCode: 'QA14_TEST_ARCHIVED' } });
      await tx.refreshToken.updateMany({ where: { userId: { in: users }, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.user.updateMany({ where: { id: { in: users } }, data: { status: 'SUSPENDED', deletedAt: new Date() } });
    });
    await check('Cleanup leaves only QA cancelled/unpaid rows; original business data and migrations unchanged', async () => {
      assert.deepEqual(await db.order.findMany({ where: { id: { in: original.orders.map(r => r.id) } }, select: { id: true, status: true, version: true }, orderBy: { id: 'asc' } }), original.orders);
      assert.deepEqual(await db.reservation.findMany({ where: { id: { in: original.reservations.map(r => r.id) } }, select: { id: true, status: true, version: true }, orderBy: { id: 'asc' } }), original.reservations);
      const originalPayments = original.payments.length ? await db.$queryRaw(Prisma.sql`SELECT id,status,version,CONVERT(varchar(40),amount) AS amount FROM dbo.Payments WHERE id IN (${Prisma.join(original.payments.map(p => p.id))}) ORDER BY id`) : [];
      assert.deepEqual(originalPayments, original.payments);
      assert.equal(await db.order.count({ where: { id: { in: orders }, status: { not: 'CANCELLED' } } }), 0); assert.equal(await db.payment.count({ where: { orderId: { in: orders }, status: 'SUCCEEDED' } }), 0);
      assert.deepEqual(await db.$queryRaw`SELECT migration_name,checksum,finished_at FROM dbo._prisma_migrations ORDER BY migration_name`, original.history);
    });
  } catch (e) { checks.push({ name: 'QA cleanup/preservation', status: 'FAIL', code: code(e) }); console.log(e instanceof Error ? e.message : code(e)); }
  await hub.close(); await disconnectDatabase();
  const report = { finishedAt: new Date().toISOString(), pass: checks.filter(r => r.status === 'PASS').length, fail: checks.filter(r => r.status === 'FAIL').length, evidence, source: 'Real SQL COMMIT/rollback, JWT, Socket.IO connections. Committed QA rows retained cancelled/unpaid; no physical payment or provider call.', checks };
  await writeFile(`${root}/realtime-report.json`, JSON.stringify(report, null, 2)); console.log(JSON.stringify({ pass: report.pass, fail: report.fail })); if (report.fail) process.exitCode = 1;
}
