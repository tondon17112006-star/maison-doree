import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { parse } from 'dotenv';
import type { PrismaClient } from '../server/src/generated/prisma/client.js';
const local = parse(readFileSync(new URL('../.env', import.meta.url)));
if (process.env.NODE_ENV === 'production' || local.NODE_ENV === 'production') throw new Error('MENU_FILTER_TEST_PRODUCTION_FORBIDDEN');
process.env.NODE_ENV = 'test';
const { getPrismaClient, disconnectDatabase } = await import('../server/src/config/prisma.js');
const { createPrismaCatalogRepository } = await import('../server/src/modules/catalog/catalog.repository.js');
const { createApp } = await import('../server/src/app.js');
const { default: request } = await import('supertest');
const db = getPrismaClient(), root = 'artifacts/prompt13', checks: Array<{ name: string; status: string; code?: string }> = [];
const rollback = new Error('MENU_FILTER_ROLLBACK');
const fixtures: Array<{ id: string; name: string; categorySlug: string; price: string; cuisineType: string; isAvailable: boolean; isFeatured: boolean; visible: boolean }> = [];
let evidence: unknown;
async function check(name: string, work: () => Promise<void>) { await work(); checks.push({ name, status: 'PASS' }); console.log(JSON.stringify(checks.at(-1))); }
async function snapshot() { return { items: await db.$queryRaw`SELECT id,slug,name,description,CONVERT(varchar(32),price) AS price,cuisineType,isAvailable,isFeatured,imageUrl,categoryId,deletedAt,version,updatedAt FROM dbo.MenuItems ORDER BY id`, categories: await db.category.findMany({ orderBy: { id: 'asc' } }), images: await db.menuItemImage.findMany({ orderBy: { id: 'asc' } }), history: await db.$queryRaw`SELECT migration_name,checksum,finished_at,rolled_back_at FROM dbo._prisma_migrations ORDER BY migration_name` }; }
const original = await snapshot();
try {
  await mkdir(root, { recursive: true });
  await check('Actual SQL menu combined filters match independent SQL without fixture substitution', async () => {
    const rows = await db.$queryRaw<Array<{ id: string; name: string; price: string; cuisineType: string; isAvailable: boolean; categorySlug: string }>>`SELECT i.id,i.name,CONVERT(varchar(32),i.price) AS price,i.cuisineType,i.isAvailable,c.slug AS categorySlug FROM dbo.MenuItems i INNER JOIN dbo.Categories c ON c.id=i.categoryId WHERE i.deletedAt IS NULL AND c.deletedAt IS NULL AND c.isActive=1 ORDER BY i.id`;
    const target = rows[0]; assert.ok(target);
    const filter = { minPrice: target.price, maxPrice: target.price, cuisineType: target.cuisineType, isAvailable: String(target.isAvailable), categorySlug: target.categorySlug, pageSize: 100, sort: 'price_asc' };
    const res = await request(createApp({ logging: false })).get('/api/v1/menu-items').query(filter); assert.equal(res.status, 200);
    const expected = rows.filter(r => r.price === target.price && r.cuisineType === target.cuisineType && r.isAvailable === target.isAvailable && r.categorySlug === target.categorySlug);
    assert.equal(res.body.meta.total, expected.length); assert.deepEqual(res.body.data.map((r: { id: string }) => r.id.toLowerCase()).sort(), expected.map(r => r.id.toLowerCase()).sort());
    evidence = { visibleSqlRows: rows.length, filter, matches: expected.length, matchedIds: expected.map(r => r.id), allFixtureWritesRollback: true };
  });
  try { await db.$transaction(async tx => {
    const readDb = new Proxy(tx, { get(target, key) { if (key === '$transaction') return async (queries: Array<Promise<unknown>>) => Promise.all(queries); return Reflect.get(target, key); } }) as unknown as PrismaClient;
    const app = createApp({ logging: false, catalogRepository: createPrismaCatalogRepository(() => readDb) });
    const slug = `qa13-${randomUUID()}`, categoryA = await tx.category.create({ data: { name: 'QA13 menu filter A', slug, isActive: true, isDemo: true } });
    const categoryB = await tx.category.create({ data: { name: 'QA13 menu filter B', slug: `${slug}-b`, isActive: true, isDemo: true } });
    const inactive = await tx.category.create({ data: { name: 'QA13 inactive', slug: `${slug}-inactive`, isActive: false, isDemo: true } });
    const deleted = await tx.category.create({ data: { name: 'QA13 archived', slug: `${slug}-deleted`, isActive: true, isDemo: true, deletedAt: new Date() } });
    async function item(index: number, price: string, cuisineType: string, isAvailable: boolean, category = categoryA, archived = false) {
      const id = randomUUID(), name = `QA13 Menu ${String(index).padStart(2, '0')}`, itemSlug = `${slug}-${index}`;
      await tx.$executeRaw`INSERT INTO dbo.MenuItems(id,categoryId,slug,name,description,price,cuisineType,isAvailable,isFeatured,isDemo,deletedAt,updatedAt) VALUES(${id},${category.id},${itemSlug},${name},'Rollback-only menu filtering fixture',CAST(${price} AS decimal(18,0)),${cuisineType},${isAvailable},${index === 0},1,${archived ? new Date() : null},SYSUTCDATETIME())`;
      fixtures.push({ id, name, categorySlug: category.slug, price, cuisineType, isAvailable, isFeatured: index === 0, visible: category.isActive && !category.deletedAt && !archived });
    }
    const examples: Array<[string, string, boolean]> = [['0', 'ASIAN', true], ['50000', 'ASIAN', false], ['100000', 'ASIAN', true], ['100000', 'EUROPEAN', false], ['150000', 'EUROPEAN', true], ['200000', 'FUSION', false], ['300000', 'OTHER', true], ['999999999999999997', 'EUROPEAN', true], ['999999999999999998', 'ASIAN', true], ['999999999999999999', 'ASIAN', false]];
    for (let i = 0; i < examples.length; i++) await item(i, ...examples[i]!);
    for (let i = 10; i < 15; i++) await item(i, '100000', 'ASIAN', i % 2 === 0);
    for (let i = 15; i < 18; i++) await item(i, '100000', 'ASIAN', false, categoryB);
    await item(18, '100000', 'ASIAN', false, inactive); await item(19, '100000', 'ASIAN', false, deleted); await item(20, '100000', 'ASIAN', false, categoryA, true);
    const scenarios: Array<[string, Record<string, string | number>]> = [
      ['single minimum price', { minPrice: '100000' }], ['single maximum price', { maxPrice: '100000' }], ['inclusive exact price', { minPrice: '100000', maxPrice: '100000' }], ['free item lower boundary', { minPrice: '0', maxPrice: '0' }], ['18-digit price boundaries', { minPrice: '999999999999999998', maxPrice: '999999999999999999' }],
      ...['ASIAN', 'EUROPEAN', 'FUSION', 'OTHER'].map(type => [`single cuisine ${type}`, { cuisineType: type }] as [string, Record<string, string | number>]),
      ['single available true', { isAvailable: 'true' }], ['single available false', { isAvailable: 'false' }], ['single category', { categorySlug: categoryB.slug }], ['search', { q: 'QA13 Menu 1' }],
      ['combined search/category/price/cuisine/status', { minPrice: '50000', maxPrice: '150000', cuisineType: 'ASIAN', isAvailable: 'false', categorySlug: slug, sort: 'price_asc' }],
      ['price descending exact and stable ties', { sort: 'price_desc' }], ['name ordering', { sort: 'name_asc' }], ['default featured ordering', { sort: 'featured' }],
      ['pagination first page', { categorySlug: slug, page: 1, pageSize: 12 }], ['pagination second page', { categorySlug: slug, page: 2, pageSize: 12 }], ['out-of-range page keeps exact total', { categorySlug: slug, page: 1000000, pageSize: 12 }], ['empty combination', { cuisineType: 'OTHER', maxPrice: '1' }],
    ];
    for (const [name, changes] of scenarios) await check(`SQL/API ${name}; hidden/deleted rows excluded`, async () => {
      const q = { q: 'QA13 Menu', sort: 'featured', page: 1, pageSize: 100, ...changes };
      const expected = fixtures.filter(r => r.visible && r.name.toLowerCase().includes(q.q.toLowerCase()) && (!('categorySlug' in q) || r.categorySlug === q.categorySlug) && (!('cuisineType' in q) || r.cuisineType === q.cuisineType) && (!('isAvailable' in q) || String(r.isAvailable) === q.isAvailable) && (!('minPrice' in q) || BigInt(r.price) >= BigInt(String(q.minPrice))) && (!('maxPrice' in q) || BigInt(r.price) <= BigInt(String(q.maxPrice))));
      expected.sort((a, b) => { const money = BigInt(a.price) < BigInt(b.price) ? -1 : BigInt(a.price) > BigInt(b.price) ? 1 : 0; return (q.sort === 'price_asc' ? money : q.sort === 'price_desc' ? -money : q.sort === 'featured' ? Number(b.isFeatured) - Number(a.isFeatured) : 0) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id); });
      const res = await request(app).get('/api/v1/menu-items').query(q); assert.equal(res.status, 200); assert.equal(res.body.meta.total, expected.length); assert.equal(res.body.meta.totalPages, Math.ceil(expected.length / Number(q.pageSize)));
      assert.deepEqual(res.body.data.map((r: { id: string }) => r.id.toLowerCase()), expected.slice((Number(q.page) - 1) * Number(q.pageSize), Number(q.page) * Number(q.pageSize)).map(r => r.id.toLowerCase()));
      for (const r of res.body.data as Array<{ id: string; price: string }>) assert.equal(r.price, fixtures.find(f => f.id.toLowerCase() === r.id.toLowerCase())!.price);
    });
    await check('SQL/API malformed/duplicate/privileged filter parameters return 400, never 500', async () => {
      for (const bad of ['minPrice=oops&maxPrice=100000', 'minPrice=1.5&maxPrice=2', 'minPrice=2&maxPrice=1', 'maxPrice=1000000000000000000', 'cuisineType=ADMIN', 'isAvailable=0', 'page=0', 'pageSize=101', 'isAvailable=true&isAvailable=false', 'role=ADMIN', 'minPrice=1%3BDROP%20TABLE%20MenuItems&maxPrice=2']) assert.equal((await request(app).get(`/api/v1/menu-items?${bad}`)).status, 400);
    });
    if (process.argv.includes('--browser')) {
      const { menuFiltersBrowser } = await import('./menu-filters-browser.js');
      await menuFiltersBrowser({ app, origin: local.WEB_ORIGIN ?? 'http://localhost:5173', apiUrl: local.VITE_API_URL ?? 'http://localhost:3000/api/v1', categorySlug: slug, categoryName: categoryA.name, combinedNames: ['QA13 Menu 01', 'QA13 Menu 11', 'QA13 Menu 13'], europeanNames: ['QA13 Menu 03', 'QA13 Menu 04', 'QA13 Menu 07'], check });
    }
    throw rollback;
  }, { isolationLevel: 'Serializable', timeout: 240000, maxWait: 10000 }); } catch (e) { if (e !== rollback) throw e; }
} catch (e) {
  const code = typeof e === 'object' && e !== null && 'code' in e ? String(e.code) : 'ASSERTION_FAILED'; checks.push({ name: 'Menu filter verification harness', status: 'FAIL', code }); console.log(e instanceof Error ? e.message : code);
} finally {
  try { await check('SQL rollback preserves all original menu/category/image rows and migration history', async () => { assert.deepEqual(await snapshot(), original); assert.equal(await db.menuItem.count({ where: { id: { in: fixtures.map(f => f.id) } } }), 0); }); }
  catch { checks.push({ name: 'Original data preservation', status: 'FAIL' }); }
  await disconnectDatabase(); await mkdir(root, { recursive: true });
  const report = { finishedAt: new Date().toISOString(), pass: checks.filter(c => c.status === 'PASS').length, fail: checks.filter(c => c.status === 'FAIL').length, evidence, source: 'Existing Catalog API / Prisma / real SQL Server; all fixtures rollback, no mocked business responses', checks };
  await writeFile(`${root}/filters-report.json`, JSON.stringify(report, null, 2)); console.log(JSON.stringify({ pass: report.pass, fail: report.fail })); if (report.fail) process.exitCode = 1;
}
