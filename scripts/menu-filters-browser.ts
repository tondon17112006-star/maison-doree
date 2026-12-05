import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import type { Express } from 'express';

export async function menuFiltersBrowser(args: { app: Express; origin: string; apiUrl: string; categorySlug: string; categoryName: string; combinedNames: string[]; europeanNames: string[]; check: (name: string, work: () => Promise<void>) => Promise<void> }) {
  const server = args.app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', reducedMotion: 'reduce' });
  const api = new URL(args.apiUrl), web = new URL(args.origin); assert.ok(['localhost', '127.0.0.1'].includes(api.hostname) && ['localhost', '127.0.0.1'].includes(web.hostname));
  let delayAsian = false, failedRequests = 0, releaseDelay = () => {}, asianReady = () => {};
  let delayed: Promise<void> = Promise.resolve();
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === api.origin && url.pathname.startsWith('/api/v1')) {
      const target = `http://localhost:${address.port}${url.pathname}${url.search}`;
      if (url.pathname === '/api/v1/menu-items' && failedRequests > 0) { failedRequests--; await route.abort('failed'); return; }
      if (delayAsian && url.pathname === '/api/v1/menu-items' && url.searchParams.get('cuisineType') === 'ASIAN') {
        delayAsian = false; const response = await route.fetch({ url: target }); asianReady(); await delayed;
        try { await route.fulfill({ response }); } catch { /* Axios can cancel the obsolete request before delivery. */ }
        return;
      }
      await route.continue({ url: target }); return;
    }
    if (url.origin !== web.origin) { await route.abort(); return; }
    await route.continue();
  });
  const page = await context.newPage(); page.setDefaultTimeout(12000); const errors: string[] = []; page.on('pageerror', () => errors.push('RUNTIME_ERROR'));
  const linkParams = new URLSearchParams({ q: 'QA13 Menu', category: args.categorySlug, minPrice: '50000', maxPrice: '150000', cuisineType: 'ASIAN', isAvailable: 'false', sort: 'price_asc' });
  const shared = `${args.origin}/thuc-don?${linkParams}`;
  async function names(expected: string[]) { await page.waitForFunction(wanted => JSON.stringify([...document.querySelectorAll('.dish-card h2')].map(n => n.textContent)) === JSON.stringify(wanted), expected); }
  async function search(text: string) { await page.getByRole('searchbox').fill(text); await page.getByRole('button', { name: 'Tìm món', exact: true }).click(); }
  try {
    await args.check('Browser shared combined filter link shows SQL-backed results and sold-out actions', async () => {
      await page.goto(shared); await names(args.combinedNames); assert.equal(await page.getByLabel('Giá từ', { exact: true }).inputValue(), '50000'); assert.equal(await page.getByLabel('Giá đến', { exact: true }).inputValue(), '150000'); assert.equal(await page.getByLabel('Loại ẩm thực').inputValue(), 'ASIAN'); assert.equal(await page.getByLabel('Tình trạng món').inputValue(), 'false');
      assert.equal(await page.getByRole('button', { name: 'Tạm hết món', exact: true }).count(), 3); for (const b of await page.getByRole('button', { name: 'Tạm hết món', exact: true }).all()) assert.ok(await b.isDisabled());
    });
    await args.check('Browser reload preserves every active URL filter', async () => { await page.reload(); await names(args.combinedNames); assert.equal(await page.getByLabel('Danh mục', { exact: true }).inputValue(), args.categorySlug); assert.equal(await page.getByLabel('Sắp xếp', { exact: true }).inputValue(), 'price_asc'); });
    await args.check('Browser combines new price/cuisine/status controls with search and category', async () => {
      await page.getByRole('button', { name: 'Xóa toàn bộ bộ lọc' }).click(); await search('QA13 Menu'); await page.getByLabel('Danh mục', { exact: true }).selectOption(args.categorySlug);
      await page.getByLabel('Giá từ', { exact: true }).fill('50000'); await page.getByLabel('Giá đến', { exact: true }).fill('150000'); await page.getByRole('button', { name: 'Áp dụng giá' }).click(); await page.getByLabel('Loại ẩm thực').selectOption('ASIAN'); await page.getByLabel('Tình trạng món').selectOption('false'); await page.getByLabel('Sắp xếp', { exact: true }).selectOption('price_asc'); await names(args.combinedNames);
      const url = new URL(page.url()); for (const [key, value] of linkParams) assert.equal(url.searchParams.get(key), value);
    });
    await args.check('Browser minimum/maximum validation does not replace valid results', async () => {
      await page.getByLabel('Giá từ', { exact: true }).fill('200000'); await page.getByLabel('Giá đến', { exact: true }).fill('100000'); await page.getByRole('button', { name: 'Áp dụng giá' }).click(); assert.match(await page.getByRole('alert').innerText(), /Giá tối đa/); await names(args.combinedNames); await page.getByLabel('Giá từ', { exact: true }).fill('50000'); await page.getByLabel('Giá đến', { exact: true }).fill('150000'); await page.getByRole('button', { name: 'Áp dụng giá' }).click();
    });
    const axe = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
    for (const width of [375, 768, 1440]) await args.check(`Browser advanced filters ${width}px no overflow/axe/contrast error`, async () => {
      await page.setViewportSize({ width, height: 1000 }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); await page.addScriptTag({ content: axe });
      const issues = await page.evaluate(async () => { const w = window as typeof window & { axe: { run(element: Element, options: object): Promise<{ violations: Array<{ id: string }> }> } }; return (await w.axe.run(document.querySelector('main')!, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })).violations.map(v => v.id); }); assert.deepEqual(issues, []); await page.screenshot({ path: `artifacts/prompt13/${width}-filters.png`, fullPage: true });
    });
    await args.check('Browser pagination keeps filters, correct totals and restores Back URL', async () => {
      await page.goto(`${args.origin}/thuc-don?${new URLSearchParams({ q: 'QA13 Menu', category: args.categorySlug, sort: 'name_asc' })}`);
      await page.waitForFunction(() => document.querySelectorAll('.dish-card').length === 12); await page.getByRole('button', { name: 'Trang sau', exact: true }).click(); await names(['QA13 Menu 12', 'QA13 Menu 13', 'QA13 Menu 14']);
      assert.equal(new URL(page.url()).searchParams.get('page'), '2'); assert.equal(new URL(page.url()).searchParams.get('category'), args.categorySlug); assert.match(await page.locator('.menu-count').innerText(), /15/);
      await page.goBack(); await page.waitForFunction(() => document.querySelectorAll('.dish-card').length === 12); assert.equal(new URL(page.url()).searchParams.get('page'), null);
    });
    await args.check('Browser delayed old SQL response is cancelled/ignored after selecting another cuisine', async () => {
      await page.getByRole('button', { name: 'Xóa toàn bộ bộ lọc' }).click(); await search('QA13 Menu 0');
      const ready = new Promise<void>(resolve => { asianReady = resolve; }); delayed = new Promise<void>(resolve => { releaseDelay = resolve; }); delayAsian = true;
      await page.getByLabel('Loại ẩm thực').selectOption('ASIAN'); await ready; await page.getByText('Đang chuẩn bị thực đơn…', { exact: true }).waitFor(); assert.equal(await page.locator('.dish-card').count(), 0);
      await page.getByLabel('Loại ẩm thực').selectOption('EUROPEAN'); await names(args.europeanNames); releaseDelay(); await names(args.europeanNames); assert.equal(new URL(page.url()).searchParams.get('cuisineType'), 'EUROPEAN');
    });
    await args.check('Browser unavailable-only empty state and reset clear all controls', async () => {
      await search('QA13 no matching item'); await page.getByRole('heading', { name: 'Chưa tìm thấy món phù hợp.' }).waitFor(); await page.getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click(); await page.waitForURL(u => u.search === ''); assert.equal(await page.getByRole('searchbox').inputValue(), ''); assert.equal(await page.getByLabel('Giá từ', { exact: true }).inputValue(), ''); assert.equal(await page.getByLabel('Loại ẩm thực').inputValue(), ''); assert.equal(await page.getByLabel('Tình trạng món').inputValue(), '');
    });
    await args.check('Browser network error is honest and retry recovers real SQL results', async () => {
      failedRequests = 2; await search('QA13 Menu 14'); await page.getByRole('button', { name: 'Thử tải lại' }).waitFor(); assert.equal(await page.locator('.dish-card').count(), 0); await page.getByRole('button', { name: 'Thử tải lại' }).click(); await names(['QA13 Menu 14']);
    });
    await args.check('Browser filter keyboard interaction and JavaScript runtime checks', async () => {
      await page.getByLabel('Loại ẩm thực').focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); assert.deepEqual(errors, []);
    });
  } catch (e) { await page.screenshot({ path: 'artifacts/prompt13/browser-failure.png', fullPage: true }).catch(() => {}); throw e; }
  finally { releaseDelay(); await writeFile('artifacts/prompt13/browser-runtime.json', JSON.stringify({ runtimeErrors: errors.length, source: 'SQL-backed Express; delayed/aborted transport only, no mock product response' })); await context.close(); await browser.close(); await new Promise<void>(resolve => server.close(() => resolve())); }
}
