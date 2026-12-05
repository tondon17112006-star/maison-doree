import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import ExcelJS from 'exceljs';
import { chromium } from 'playwright';
import type { Express } from 'express';

export async function revenueBrowser(args: { app: Express; origin: string; apiUrl: string; adminEmail: string; customerEmail: string; password: string; check: (name: string, work: () => Promise<void>) => Promise<void> }) {
  const server = args.app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', reducedMotion: 'reduce', acceptDownloads: true });
  const api = new URL(args.apiUrl), web = new URL(args.origin); assert.ok(['localhost', '127.0.0.1'].includes(api.hostname) && ['localhost', '127.0.0.1'].includes(web.hostname));
  await context.route('**/*', async route => { const url = new URL(route.request().url()); if (url.origin === api.origin && url.pathname.startsWith('/api/v1')) { await route.continue({ url: `http://localhost:${address.port}${url.pathname}${url.search}` }); return; } if (url.origin !== web.origin) { await route.abort(); return; } await route.continue(); });
  const page = await context.newPage(); page.setDefaultTimeout(12000); const runtime: string[] = []; page.on('pageerror', () => runtime.push('RUNTIME_ERROR'));
  const check = async (name: string, work: () => Promise<void>) => { let failed: unknown; await args.check(name, async () => { try { await work(); } catch (e) { failed = e; throw e; } }); if (failed) throw failed; };
  async function login(email: string) { await page.goto(`${args.origin}/dang-nhap`); await page.getByLabel('Email hoặc số điện thoại', { exact: true }).fill(email); await page.locator('#login-password').fill(args.password); await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click(); await page.waitForURL(url => url.pathname === '/'); }
  async function range(from: string, to: string) {
    await page.getByLabel('Loại bộ lọc', { exact: true }).selectOption('range'); await page.getByLabel('Từ ngày', { exact: true }).fill(from); await page.getByLabel('Đến ngày', { exact: true }).fill(to);
    await page.getByRole('button', { name: 'Xem báo cáo', exact: true }).click();
    // A recently visited filter can legitimately use TanStack's fresh SQL-backed cache.
    await page.waitForFunction(period => document.querySelector('.revenue-toolbar p')?.textContent?.startsWith(period) && !document.querySelector<HTMLButtonElement>('.revenue-filters button')?.disabled, `Kỳ: ${from} — ${to} ·`);
    await page.getByRole('button', { name: 'Xuất Excel', exact: true }).waitFor();
  }
  try {
    await check('Browser ADMIN reaches dashboard from existing admin area', async () => { await login(args.adminEmail); await page.goto(`${args.origin}/quan-tri`); await page.getByRole('link', { name: 'Doanh thu và Excel' }).click(); await page.getByRole('heading', { name: 'Doanh thu nhà hàng' }).waitFor(); await page.getByRole('button', { name: 'Xuất Excel', exact: true }).waitFor(); });
    await check('Browser custom date range and cards/chart/detail match SQL fixture', async () => { await range('2040-01-15', '2040-01-15'); assert.match(await page.locator('.revenue-metrics').innerText(), /170\.000/); assert.match(await page.locator('.revenue-metrics').innerText(), /110\.000/); assert.equal(await page.getByRole('region', { name: 'Chi tiết doanh thu', exact: true }).locator('tbody tr').count(), 5); await page.getByRole('img', { name: 'Biểu đồ doanh thu thuần' }).waitFor(); });
    await check('Browser monthly series, cross-day refund and local-date filters match SQL', async () => { await page.getByLabel('Nhóm biểu đồ', { exact: true }).selectOption('month'); await range('2040-01-15', '2040-01-16'); assert.match(await page.locator('.revenue-metrics').innerText(), /60\.000/); const periods = page.getByRole('region', { name: 'Thu và hoàn theo kỳ', exact: true }); assert.equal(await periods.locator('tbody tr').count(), 1); assert.match(await periods.innerText(), /2040-01/); });
    await check('Browser invalid reversed dates show Vietnamese validation', async () => { await page.getByLabel('Từ ngày', { exact: true }).fill('2040-01-17'); await page.getByRole('button', { name: 'Xem báo cáo', exact: true }).click(); assert.match(await page.getByRole('alert').innerText(), /366/); });
    await check('Browser real XLSX download reconciles filtered SQL totals and all detail rows', async () => { await page.getByLabel('Nhóm biểu đồ', { exact: true }).selectOption('day'); await range('2040-01-15', '2040-01-15'); const downloading = page.waitForEvent('download'); await page.getByRole('button', { name: 'Xuất Excel', exact: true }).click(); const download = await downloading; assert.match(download.suggestedFilename(), /2040-01-15-2040-01-15\.xlsx$/); const path = await download.path(); assert.ok(path); const book = new ExcelJS.Workbook(); await book.xlsx.readFile(path); assert.equal(book.getWorksheet('Tong hop')!.getCell('C10').value, 110000); assert.equal(book.getWorksheet('Chi tiet')!.rowCount - 7, 5); });
    const axe = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
    for (const width of [375, 768, 1440]) await check(`Browser revenue ${width}px no horizontal page overflow/axe/contrast errors`, async () => {
      await page.setViewportSize({ width, height: 1000 }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await page.addScriptTag({ content: axe });
      const issues = await page.evaluate(async () => { const w = window as typeof window & { axe: { run(element: Element, options: object): Promise<{ violations: Array<{ id: string }> }> } }; return (await w.axe.run(document.querySelector('main')!, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })).violations.map(v => v.id); }); assert.deepEqual(issues, []);
      await page.screenshot({ path: `artifacts/prompt12/${width}-revenue.png`, fullPage: true });
    });
    await check('Browser empty range shows actual zero, no invented successful payment/refund', async () => { await range('2040-03-01', '2040-03-02'); await page.getByText('Chưa có giao dịch thu hoặc hoàn thành công trong khoảng này.').waitFor(); assert.equal(await page.locator('.revenue-metrics dd').nth(0).innerText(), '0 ₫'); });
    await check('Browser CUSTOMER cannot access ADMIN dashboard or export controls', async () => { await context.clearCookies(); await login(args.customerEmail); await page.goto(`${args.origin}/quan-tri/doanh-thu`); await page.getByRole('heading', { name: 'Không có quyền truy cập' }).waitFor(); assert.equal(await page.getByRole('button', { name: 'Xuất Excel', exact: true }).count(), 0); });
    await check('Browser revenue has no JavaScript runtime errors', async () => { assert.deepEqual(runtime, []); });
  } catch (e) { await page.screenshot({ path: 'artifacts/prompt12/revenue-browser-failure.png', fullPage: true }).catch(() => {}); throw e; }
  finally { await writeFile('artifacts/prompt12/browser-runtime.json', JSON.stringify({ runtimeErrors: runtime.length, backend: 'real SQL-backed Express transaction; no mock business responses' })); await context.close(); await browser.close(); await new Promise<void>(resolve => server.close(() => resolve())); }
}
