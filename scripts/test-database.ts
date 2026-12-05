import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { Prisma } from '../server/src/generated/prisma/client.js';
import { createApp } from '../server/src/app.js';
import { env } from '../server/src/config/env.js';
import { disconnectDatabase, getPrismaClient } from '../server/src/config/prisma.js';
import { databaseUnavailableError } from '../server/src/services/database-error.js';

// Real SQL Server integration checks. Every test write is enclosed in a
// transaction that is rolled back, including successful constraint probes.
// No database reset, row cleanup, mock repository or seed mutation is used.
const db = getPrismaClient();
const tag = randomUUID().replaceAll('-', '');
const email = (suffix: string) => `it-${tag}-${suffix}@integration.invalid`;
const code = (suffix: string) => `IT-${tag.slice(0, 20)}-${suffix}`;
const phoneBase = BigInt(`0x${tag}`) % 10000000000n;
const phone = (index: number) => `+1999${((phoneBase + BigInt(index)) % 10000000000n).toString().padStart(10, '0')}`;
const outcomes: { check: string; result: 'PASS' | 'FAIL'; prismaCode?: string; sqlErrorNumber?: number }[] = [];
let server: Server | undefined;
let phase = 'preflight';

class RollbackProbe extends Error {}

function safeDiagnostics(error: unknown): { prismaCode?: string; sqlErrorNumber?: number } {
  const diagnostics: { prismaCode?: string; sqlErrorNumber?: number } = {};
  if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' && /^P\d{4}$/.test(error.code)) diagnostics.prismaCode = error.code;
  const sqlErrorNumber = databaseUnavailableError(error).diagnostics?.sqlErrorNumber;
  if (sqlErrorNumber !== undefined) diagnostics.sqlErrorNumber = sqlErrorNumber;
  return diagnostics;
}

async function check(name: string, task: () => Promise<void>): Promise<void> {
  phase = name;
  try {
    await task();
    outcomes.push({ check: name, result: 'PASS' });
  } catch (error: unknown) {
    outcomes.push({ check: name, result: 'FAIL', ...safeDiagnostics(error) });
  }
}

async function rollback(task: (tx: Prisma.TransactionClient) => Promise<void>): Promise<void> {
  const marker = new RollbackProbe();
  try {
    await db.$transaction(async tx => {
      await task(tx);
      throw marker;
    }, { timeout: 20000, maxWait: 10000 });
  } catch (error: unknown) {
    if (error !== marker) throw error;
  }
}

async function rejectsConstraint(
  task: (tx: Prisma.TransactionClient) => Promise<unknown>,
  sqlNumbers: readonly number[],
  prismaCodes: readonly string[],
): Promise<void> {
  // The pinned MSSQL adapter maps SQL 547 (both CHECK and FK failures) to
  // Prisma P2003. Constraint probes therefore accept P2003 for SQL CHECKs.
  let rejected = false;
  try {
    await rollback(async tx => { await task(tx); });
  } catch (error: unknown) {
    const details = safeDiagnostics(error);
    rejected = (details.sqlErrorNumber !== undefined && sqlNumbers.includes(details.sqlErrorNumber))
      || (details.prismaCode !== undefined && prismaCodes.includes(details.prismaCode));
    if (!rejected) throw error;
  }
  assert.equal(rejected, true, 'Expected an actual SQL constraint rejection, not a successful write or network failure.');
}

function object(value: unknown): Record<string, unknown> {
  assert.ok(typeof value === 'object' && value !== null && !Array.isArray(value));
  return value as Record<string, unknown>;
}

function rows(value: unknown): Record<string, unknown>[] {
  assert.ok(Array.isArray(value));
  return value.map(object);
}

function assertPublicDto(value: unknown): void {
  if (Array.isArray(value)) { value.forEach(assertPublicDto); return; }
  if (typeof value !== 'object' || value === null) return;
  for (const [key, entry] of Object.entries(value)) {
    assert.ok(!['passwordHash', 'tokenHash', 'codeHmac', 'safePayload', 'contactPhone', 'contactName', 'deliveryAddress', 'reservations', 'orders'].includes(key));
    assertPublicDto(entry);
  }
}

async function persistedCounts() {
  return {
    users: await db.user.count(), categories: await db.category.count(), menuItems: await db.menuItem.count(),
    tables: await db.restaurantTable.count(), reservations: await db.reservation.count(), orders: await db.order.count(),
    orderItems: await db.orderItem.count(), payments: await db.payment.count(), promotions: await db.promotion.count(),
  };
}

try {
  assert.ok(['development', 'test'].includes(env.NODE_ENV), 'Integration writes are restricted to development/test.');
  assert.equal(env.DB_NAME, 'MaisonDoreeDB');
  const database = await db.$queryRaw<Array<{ name: string }>>`SELECT DB_NAME() AS name`;
  assert.equal(database[0]?.name, 'MaisonDoreeDB');
  const [customer, category, area, item] = await Promise.all([
    db.user.findFirst({ where: { isDemo: true, roleCode: 'CUSTOMER' }, select: { id: true } }),
    db.category.findFirst({ where: { isActive: true, deletedAt: null }, select: { id: true } }),
    db.diningArea.findFirst({ where: { isActive: true, deletedAt: null }, select: { id: true } }),
    db.menuItem.findFirst({ where: { isDemo: true, deletedAt: null, category: { isActive: true, deletedAt: null } }, select: { id: true, slug: true, price: true, categoryId: true, cuisineType: true } }),
  ]);
  assert.ok(customer && category && area && item, 'Migration and seed must complete before test:db.');
  const before = await persistedCounts();
  const baseUser = { roleCode: 'CUSTOMER', fullName: 'ROLLBACK ONLY integration probe', isDemo: true };
  const baseItem = { categoryId: category.id, name: 'ROLLBACK ONLY item', description: 'SQL constraint probe, never committed.', cuisineType: 'ASIAN', price: new Prisma.Decimal('100000') };
  const baseOrder = { createdById: customer.id, customerId: customer.id, type: 'TAKEAWAY', contactName: 'ROLLBACK ONLY', contactPhone: phone(20), subtotal: new Prisma.Decimal('100000'), totalAmount: new Prisma.Decimal('100000') };

  await check('SQL filtered email index permits multiple NULL emails', () => rollback(async tx => {
    await tx.user.create({ data: { ...baseUser, phone: phone(1) } });
    await tx.user.create({ data: { ...baseUser, phone: phone(2) } });
  }));
  await check('SQL filtered phone index permits multiple NULL phones', () => rollback(async tx => {
    await tx.user.create({ data: { ...baseUser, email: email('null-phone-1') } });
    await tx.user.create({ data: { ...baseUser, email: email('null-phone-2') } });
  }));
  await check('SQL rejects duplicate non-NULL email', () => rejectsConstraint(async tx => {
    await tx.user.create({ data: { ...baseUser, email: email('duplicate') } });
    await tx.user.create({ data: { ...baseUser, email: email('duplicate') } });
  }, [2601, 2627], ['P2002']));
  await check('SQL rejects duplicate non-NULL phone', () => rejectsConstraint(async tx => {
    await tx.user.create({ data: { ...baseUser, phone: phone(3) } });
    await tx.user.create({ data: { ...baseUser, phone: phone(3) } });
  }, [2601, 2627], ['P2002']));
  await check('SQL rejects negative menu price', () => rejectsConstraint(tx => tx.menuItem.create({ data: { ...baseItem, slug: `it-${tag}-negative`, price: new Prisma.Decimal('-1') } }), [547], ['P2003', 'P2004']));
  await check('SQL rejects zero table capacity', () => rejectsConstraint(tx => tx.restaurantTable.create({ data: { code: code('cap'), areaId: area.id, capacity: 0 } }), [547], ['P2003', 'P2004']));
  await check('SQL rejects unrecognized status', () => rejectsConstraint(tx => tx.user.create({ data: { ...baseUser, email: email('invalid-status'), status: 'INVALID' } }), [547], ['P2003', 'P2004']));
  await check('SQL rejects missing category foreign key', () => rejectsConstraint(tx => tx.menuItem.create({ data: { ...baseItem, categoryId: randomUUID(), slug: `it-${tag}-missing-fk` } }), [547], ['P2003']));
  await check('SQL rejects reversed reservation interval', () => rejectsConstraint(async tx => {
    const startsAt = new Date(Date.now() + 86400000);
    const endsAt = new Date(startsAt.getTime() - 60000);
    await tx.reservation.create({ data: { code: code('interval'), createdById: customer.id, customerId: customer.id, areaId: area.id, startsAt, endsAt, occupiedFrom: startsAt, occupiedUntil: endsAt, partySize: 2, status: 'CONFIRMED', contactName: 'ROLLBACK ONLY', contactPhone: phone(4) } });
  }, [547], ['P2003', 'P2004']));
  await check('SQL rejects promotion quota overflow', () => rejectsConstraint(tx => tx.promotion.create({ data: { code: code('quota'), name: 'ROLLBACK ONLY', discountType: 'FIXED', discountValue: new Prisma.Decimal('1000'), startsAt: new Date(), endsAt: new Date(Date.now() + 3600000), totalUsageLimit: 2, reservedCount: 3 } }), [547], ['P2003', 'P2004']));
  await check('SQL rejects nonpositive order-item quantity', () => rejectsConstraint(async tx => {
    const order = await tx.order.create({ data: { ...baseOrder, code: code('quantity') } });
    await tx.orderItem.create({ data: { orderId: order.id, menuItemId: item.id, itemNameSnapshot: 'ROLLBACK ONLY', unitPrice: new Prisma.Decimal('100000'), quantity: 0, lineSubtotal: new Prisma.Decimal('0'), lineTotal: new Prisma.Decimal('0') } });
  }, [547], ['P2003', 'P2004']));
  await check('Order item keeps its price snapshot after menu price changes', () => rollback(async tx => {
    const menu = await tx.menuItem.create({ data: { ...baseItem, slug: `it-${tag}-snapshot` } });
    const order = await tx.order.create({ data: { ...baseOrder, code: code('snapshot') } });
    const line = await tx.orderItem.create({ data: { orderId: order.id, menuItemId: menu.id, itemNameSnapshot: menu.name, unitPrice: menu.price, quantity: 1, lineSubtotal: menu.price, lineTotal: menu.price } });
    await tx.menuItem.update({ where: { id: menu.id }, data: { price: new Prisma.Decimal('150000') } });
    const saved = await tx.orderItem.findUniqueOrThrow({ where: { id: line.id } });
    assert.equal(saved.unitPrice.toFixed(0), '100000');
    assert.equal(saved.lineSubtotal.toFixed(0), '100000');
  }));
  await check('SQL blocks hard deletion of an order history row', () => rejectsConstraint(async tx => {
    const order = await tx.order.create({ data: { ...baseOrder, code: code('delete') } });
    // Only this newly inserted probe row is targeted; the transaction always rolls back.
    await tx.$executeRaw`DELETE FROM [dbo].[Orders] WHERE [id] = CAST(${order.id} AS UNIQUEIDENTIFIER)`;
  }, [51001], []));
  await check('All SQL test writes rolled back without changing persisted row counts', async () => {
    assert.deepEqual(await persistedCounts(), before);
    assert.equal(await db.user.count({ where: { email: { startsWith: `it-${tag}-` } } }), 0);
    assert.equal(await db.menuItem.count({ where: { slug: { startsWith: `it-${tag}-` } } }), 0);
    assert.equal(await db.order.count({ where: { code: { startsWith: `IT-${tag.slice(0, 20)}-` } } }), 0);
  });

  server = createApp({ logging: false }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => { server!.once('listening', resolve); server!.once('error', reject); });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
  async function get(route: string) {
    const response = await fetch(`${baseUrl}${route}`, { signal: AbortSignal.timeout(15000) });
    return { status: response.status, body: object(await response.json()) };
  }

  await check('Real API readiness succeeds after a SQL query', async () => {
    const response = await get('/health/ready');
    assert.equal(response.status, 200);
    assert.deepEqual(response.body.data, { status: 'ready', database: 'connected' });
  });
  await check('GET categories reads active records from SQL Server', async () => {
    const response = await get('/categories?pageSize=100');
    assert.equal(response.status, 200);
    const data = rows(response.body.data);
    const expected = await db.category.findMany({ where: { isActive: true, deletedAt: null }, select: { id: true, name: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }], take: 100 });
    assert.ok(expected.length >= 6);
    assert.deepEqual(data.map(row => ({ id: row.id, name: row.name })), expected);
    assert.equal(object(response.body.meta).total, await db.category.count({ where: { isActive: true, deletedAt: null } }));
    assertPublicDto(response.body);
  });
  await check('GET menu-items reads SQL prices as exact VND strings', async () => {
    const response = await get('/menu-items?pageSize=100');
    assert.equal(response.status, 200);
    const data = rows(response.body.data);
    assert.ok(Number(object(response.body.meta).total) >= 30);
    for (const row of data) {
      assert.equal(typeof row.price, 'string');
      assert.match(String(row.price), /^\d+$/);
      assert.equal(typeof row.id, 'string');
      const persisted = await db.menuItem.findUniqueOrThrow({ where: { id: String(row.id) }, select: { price: true } });
      assert.equal(row.price, persisted.price.toFixed(0));
    }
    assertPublicDto(response.body);
  });
  await check('GET menu detail matches its persisted slug, price and images', async () => {
    const response = await get(`/menu-items/${encodeURIComponent(item.slug)}`);
    assert.equal(response.status, 200);
    const data = object(response.body.data);
    assert.equal(data.id, item.id);
    assert.equal(data.price, item.price.toFixed(0));
    assert.ok(rows(data.images).length >= 1);
    assertPublicDto(response.body);
  });
  await check('GET dining-areas reads active SQL records', async () => {
    const response = await get('/dining-areas?pageSize=100');
    assert.equal(response.status, 200);
    const expected = await db.diningArea.findMany({ where: { isActive: true, deletedAt: null }, select: { id: true }, orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }, { id: 'asc' }], take: 100 });
    assert.ok(expected.length >= 3);
    assert.deepEqual(rows(response.body.data).map(row => row.id), expected.map(row => row.id));
    assertPublicDto(response.body);
  });
  await check('GET restaurant-tables reads only active table metadata from SQL', async () => {
    const response = await get('/restaurant-tables?pageSize=100');
    assert.equal(response.status, 200);
    const where = { deletedAt: null, status: 'ACTIVE', area: { isActive: true, deletedAt: null } };
    const expected = await db.restaurantTable.findMany({ where, select: { id: true, capacity: true }, orderBy: [{ code: 'asc' }, { id: 'asc' }], take: 100 });
    assert.ok(expected.length >= 20);
    assert.deepEqual(rows(response.body.data).map(row => ({ id: row.id, capacity: row.capacity })), expected);
    assertPublicDto(response.body);
  });
  await check('Menu pagination is bounded and does not repeat adjacent-page records', async () => {
    const first = await get('/menu-items?page=1&pageSize=2&sort=name_asc');
    const second = await get('/menu-items?page=2&pageSize=2&sort=name_asc');
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    const firstRows = rows(first.body.data);
    const secondRows = rows(second.body.data);
    assert.equal(firstRows.length, 2);
    assert.equal(secondRows.length, 2);
    assert.ok(firstRows.every(row => !secondRows.some(next => next.id === row.id)));
    assert.equal(object(second.body.meta).page, 2);
  });
  await check('Combined category and exact-price API filters match SQL rows', async () => {
    const price = item.price.toFixed(0);
    const response = await get(`/menu-items?categoryId=${item.categoryId}&minPrice=${price}&maxPrice=${price}&pageSize=100`);
    assert.equal(response.status, 200);
    const expected = await db.menuItem.count({ where: { categoryId: item.categoryId, price: item.price, deletedAt: null, category: { isActive: true, deletedAt: null } } });
    assert.ok(expected >= 1);
    assert.equal(object(response.body.meta).total, expected);
    assert.ok(rows(response.body.data).every(row => row.categoryId === item.categoryId && row.price === price));
  });
  await check('Malformed pagination and reversed price filters return safe HTTP 400', async () => {
    for (const path of ['/menu-items?pageSize=101', '/menu-items?minPrice=500&maxPrice=1', '/restaurant-tables?areaId=invalid']) {
      const response = await get(path);
      assert.equal(response.status, 400);
      assert.equal(object(response.body.error).code, 'VALIDATION_ERROR');
      assert.equal(response.body.data, undefined);
    }
  });
  await check('Missing menu slug returns HTTP 404 without invented data', async () => {
    const response = await get(`/menu-items/it-missing-${tag}`);
    assert.equal(response.status, 404);
    assert.equal(object(response.body.error).code, 'MENU_ITEM_NOT_FOUND');
    assert.equal(response.body.data, undefined);
  });
} catch (error: unknown) {
  outcomes.push({ check: `preflight-or-setup: ${phase}`, result: 'FAIL', ...safeDiagnostics(error) });
} finally {
  if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve())).catch(() => { outcomes.push({ check: 'close test listener', result: 'FAIL' }); });
  await disconnectDatabase().catch(() => { outcomes.push({ check: 'close test database connection', result: 'FAIL' }); });
}

const passed = outcomes.filter(result => result.result === 'PASS').length;
const failed = outcomes.length - passed;
for (const outcome of outcomes) console.log(JSON.stringify(outcome));
console.log(JSON.stringify({ check: 'real-sql-server-and-api-integration', status: failed === 0 ? 'PASS' : 'FAIL', passed, failed, testWrites: 'transaction rollback only', mockRepository: false }));
if (failed > 0) process.exitCode = 1;
