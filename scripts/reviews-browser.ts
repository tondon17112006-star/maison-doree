import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import type { Express } from 'express';
import type { Prisma } from '../server/src/generated/prisma/client.js';

export async function reviewsBrowser(args: { app: Express; tx: Prisma.TransactionClient; origin: string; apiUrl: string; customerEmail: string; adminEmail: string; password: string; orderId: string; itemId: string; itemName: string; menuSlug: string; check: (name: string, work: () => Promise<void>) => Promise<void> }) {
  const { app, tx, origin } = args, server = app.listen(0, '127.0.0.1');
  const check = async (name: string, work: () => Promise<void>) => {
    let failure: unknown;
    await args.check(name, async () => { try { await work(); } catch (error) { failure = error; throw error; } });
    if (failure) throw failure;
  };
  await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', reducedMotion: 'reduce' });
  const api = new URL(args.apiUrl), web = new URL(origin);
  assert.ok(['localhost', '127.0.0.1'].includes(web.hostname) && ['localhost', '127.0.0.1'].includes(api.hostname));
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === api.origin && url.pathname.startsWith('/api/v1')) { await route.continue({ url: `http://localhost:${address.port}${url.pathname}${url.search}` }); return; }
    if (url.origin !== web.origin) { await route.abort(); return; }
    await route.continue();
  });
  const page = await context.newPage(); page.setDefaultTimeout(12000);
  const runtime: string[] = []; page.on('pageerror', () => runtime.push('BROWSER_RUNTIME_ERROR'));
  const axe = await fs.readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
  const dishComment = `QA11 browser dish ${args.orderId.slice(0, 8)}`, editedComment = `${dishComment} edited`, serviceComment = `QA11 browser service ${args.orderId.slice(0, 8)}`;
  // Match persisted text only; a draft textarea must not satisfy the post-save wait.
  const card = (text: string) => page.locator('.review-card').filter({ has: page.locator('.review-comment').filter({ hasText: text }) });
  async function login(email: string) {
    await page.getByRole('link', { name: 'Đăng nhập', exact: true }).click();
    await page.locator('#login-identifier').fill(email); await page.locator('#login-password').fill(args.password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click(); await page.waitForURL(url => url.pathname === '/');
  }
  async function capture(name: string) {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.addScriptTag({ content: axe });
    const issues = await page.evaluate(async () => {
      const w = window as typeof window & { axe: { run(element: Element, options: object): Promise<{ violations: Array<{ id: string; nodes: Array<{ target: unknown }> }> }> } };
      return (await w.axe.run(document.querySelector('main')!, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })).violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) }));
    });
    assert.deepEqual(issues, []);
    await page.screenshot({ path: `artifacts/prompt11/${page.viewportSize()!.width}-${name}.png`, fullPage: true, animations: 'disabled' });
  }
  try {
    await page.goto(origin); await page.getByRole('link', { name: 'Đăng nhập', exact: true }).waitFor(); await login(args.customerEmail);
    await page.goto(`${origin}/tai-khoan/don-hang/${args.orderId}`);
    await check('Browser CUSTOMER submits a dish review once via real Axios/Express/SQL, initially PENDING', async () => {
      await page.getByRole('button', { name: `Viết đánh giá ${args.itemName}`, exact: true }).click();
      await page.getByRole('radio', { name: '3 sao', exact: true }).check();
      await page.getByLabel(`Nhận xét ${args.itemName}`, { exact: true }).fill(dishComment);
      const form = page.getByRole('button', { name: 'Gửi đánh giá chờ duyệt', exact: true }).locator('..').locator('..');
      await form.evaluate(element => { (element as HTMLFormElement).requestSubmit(); (element as HTMLFormElement).requestSubmit(); });
      await card(dishComment).getByText('Chờ duyệt', { exact: true }).waitFor();
      assert.equal(await tx.review.count({ where: { orderId: args.orderId, orderItemId: args.itemId } }), 1);
      assert.equal((await tx.review.findFirstOrThrow({ where: { orderId: args.orderId, orderItemId: args.itemId } })).moderationStatus, 'PENDING');
    });
    await check('Browser service validation and independent service review persist to SQL', async () => {
      await page.getByRole('button', { name: 'Viết đánh giá Trải nghiệm dịch vụ', exact: true }).click();
      await page.getByLabel('Nhận xét Trải nghiệm dịch vụ', { exact: true }).fill('x');
      await page.getByRole('button', { name: 'Gửi đánh giá chờ duyệt', exact: true }).click();
      await page.getByRole('alert').filter({ hasText: 'ít nhất 5' }).waitFor();
      await page.getByLabel('Nhận xét Trải nghiệm dịch vụ', { exact: true }).fill(serviceComment);
      await page.getByRole('button', { name: 'Gửi đánh giá chờ duyệt', exact: true }).click();
      await card(serviceComment).getByText('Chờ duyệt', { exact: true }).waitFor();
      assert.equal(await tx.review.count({ where: { orderId: args.orderId, reviewType: 'SERVICE', moderationStatus: 'PENDING' } }), 1);
    });
    await check('Browser owner edits persisted version and remains queued for moderation', async () => {
      await card(dishComment).getByRole('button', { name: `Sửa đánh giá ${args.itemName}`, exact: true }).click();
      await page.getByRole('radio', { name: '5 sao', exact: true }).check();
      await page.getByLabel(`Nhận xét ${args.itemName}`, { exact: true }).fill(editedComment);
      await page.getByRole('button', { name: 'Gửi đánh giá chờ duyệt', exact: true }).click();
      await card(editedComment).getByText('Chờ duyệt', { exact: true }).waitFor();
      const row = await tx.review.findFirstOrThrow({ where: { orderId: args.orderId, orderItemId: args.itemId } }); assert.equal(row.version, 2); assert.equal(row.rating, 5);
    });
    await card(editedComment).getByRole('button', { name: `Sửa đánh giá ${args.itemName}`, exact: true }).click();
    for (const width of [375, 768, 1440]) await check(`Browser CUSTOMER review form ${width}px keyboard/overflow/axe/contrast`, async () => {
      await page.setViewportSize({ width, height: 960 }); await capture('customer-reviews');
      await page.getByRole('radio', { name: '5 sao', exact: true }).focus(); await page.keyboard.press('ArrowLeft'); assert.ok(await page.getByRole('radio', { name: '4 sao', exact: true }).isChecked()); await page.keyboard.press('ArrowRight');
    });
    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click(); await page.waitForURL(url => url.pathname === '/'); await login(args.adminEmail);
    await page.goto(`${origin}/quan-tri/danh-gia`);
    await check('Browser ADMIN approves dish/service; filter and SQL moderation/audit match', async () => {
      await page.getByLabel('Trạng thái đánh giá', { exact: true }).selectOption('');
      await card(editedComment).getByRole('button', { name: `Duyệt ${args.itemName}`, exact: true }).click();
      await card(editedComment).getByText('Đã duyệt', { exact: true }).waitFor();
      await card(serviceComment).getByRole('button', { name: 'Duyệt Trải nghiệm dịch vụ', exact: true }).click();
      await card(serviceComment).getByText('Đã duyệt', { exact: true }).waitFor();
      assert.equal(await tx.review.count({ where: { orderId: args.orderId, moderationStatus: 'PUBLISHED' } }), 2);
      const row = await tx.review.findFirstOrThrow({ where: { orderId: args.orderId, orderItemId: args.itemId } }); assert.equal(row.rating, 5); assert.equal(row.comment, editedComment); assert.equal(await tx.auditLog.count({ where: { entityId: row.id, action: 'REVIEW.MODERATE' } }), 1);
    });
    for (const width of [375, 768, 1440]) await check(`Browser ADMIN moderation ${width}px overflow/axe/contrast`, async () => { await page.setViewportSize({ width, height: 960 }); await capture('admin-reviews'); });
    await page.goto(`${origin}/thuc-don/${args.menuSlug}`);
    await check('Browser public dish review and average reflect approved SQL data', async () => {
      await page.getByText(editedComment, { exact: true }).waitFor();
      const aggregate = await tx.review.aggregate({ where: { menuItemId: (await tx.orderItem.findUniqueOrThrow({ where: { id: args.itemId } })).menuItemId, reviewType: 'DISH', moderationStatus: 'PUBLISHED' }, _avg: { rating: true }, _count: { _all: true } });
      const average = Math.round(aggregate._avg.rating! * 10) / 10;
      await page.locator('.review-summary').getByLabel(`${average} trên 5 sao`, { exact: true }).waitFor();
      assert.equal(await page.locator('.review-public-list').getByText(args.customerEmail, { exact: true }).count(), 0);
    });
    for (const width of [375, 768, 1440]) await check(`Browser public review ${width}px overflow/axe/contrast`, async () => { await page.setViewportSize({ width, height: 960 }); await capture('published-reviews'); });
    await page.goto(`${origin}/gioi-thieu`); await page.getByText(serviceComment, { exact: true }).waitFor();
    await check('Browser approved SERVICE review is shown on the restaurant story page', async () => { assert.ok(await page.getByText(serviceComment, { exact: true }).isVisible()); });
    await page.goto(`${origin}/quan-tri/danh-gia`); await page.getByLabel('Trạng thái đánh giá', { exact: true }).selectOption('');
    await check('Browser ADMIN hides/rejects with a reason; content is preserved in SQL', async () => {
      await card(editedComment).getByLabel(`Lý do kiểm duyệt ${args.itemName}`, { exact: true }).fill('QA11 hide policy example.');
      await card(editedComment).getByRole('button', { name: `Ẩn ${args.itemName}`, exact: true }).click();
      await card(editedComment).getByText('Đã ẩn', { exact: true }).waitFor();
      await card(serviceComment).getByLabel('Lý do kiểm duyệt Trải nghiệm dịch vụ', { exact: true }).fill('QA11 reject policy example.');
      await card(serviceComment).getByRole('button', { name: 'Từ chối Trải nghiệm dịch vụ', exact: true }).click();
      await card(serviceComment).getByText('Từ chối', { exact: true }).waitFor();
      assert.equal(await tx.review.count({ where: { orderId: args.orderId, moderationStatus: 'PUBLISHED' } }), 0);
    });
    await page.goto(`${origin}/thuc-don/${args.menuSlug}`); await page.getByRole('heading', { name: 'Cảm nhận về món ăn', exact: true }).waitFor();
    await check('Browser hidden review is removed from public results and summary; no runtime errors', async () => { await page.waitForFunction(text => !document.querySelector('.reviews-section')?.textContent?.includes(text), editedComment); assert.equal(await page.getByText(editedComment, { exact: true }).count(), 0); assert.deepEqual(runtime, []); });
  } catch (error) {
    await page.screenshot({ path: 'artifacts/prompt11/reviews-browser-failure.png', fullPage: true }).catch(() => {});
    console.log(JSON.stringify({ browserError: error instanceof Error ? error.name : 'UNKNOWN', waitingFor: error instanceof Error ? error.message.split('\n').find(v => v.includes('waiting for')) : undefined, alerts: await page.getByRole('alert').allTextContents().catch(() => []) }));
    throw error;
  } finally { await context.close(); await browser.close(); await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}
