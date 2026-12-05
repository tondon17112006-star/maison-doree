import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium, type BrowserContext, type Page } from 'playwright';
import { getPrismaClient } from '../server/src/config/prisma.js';
import type { createRealtimeServer } from '../server/src/modules/realtime/realtime.server.js';
import type { RealtimeEvent } from '../server/src/modules/realtime/realtime.contract.js';

export async function realtimeBrowser(args: { httpPort: number; hub: ReturnType<typeof createRealtimeServer>; origin: string; apiUrl: string; customerEmail: string; staffEmail: string; password: string; newOrder: () => Promise<{ id: string; code: string }>; newBooking: () => Promise<{ id: string; code: string }>; check: (name: string, work: () => Promise<void>) => Promise<void> }) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true }), db = getPrismaClient();
  let offline = false, flight: Promise<unknown> | undefined;
  const tick = setInterval(() => { if (!flight) flight = args.hub.drain().catch(() => {}).finally(() => { flight = undefined; }); }, 300);
  const api = new URL(args.apiUrl), web = new URL(args.origin); assert.ok(['localhost', '127.0.0.1'].includes(api.hostname) && ['localhost', '127.0.0.1'].includes(web.hostname));
  const contexts: BrowserContext[] = [], runtime: string[] = [], frames: Record<string, RealtimeEvent[]> = { customer: [], staff: [] };
  let customerNavigation = 0;
  async function context(customer: boolean) {
    const c = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', reducedMotion: 'reduce' }); contexts.push(c);
    await c.route('**/*', async route => { const url = new URL(route.request().url()); if (url.origin === api.origin && url.pathname.startsWith('/api/v1')) { if (customer && offline && url.pathname.startsWith('/api/v1/socket.io')) { await route.abort('failed'); return; } await route.continue({ url: `http://localhost:${args.httpPort}${url.pathname}${url.search}` }); return; } if (url.origin !== web.origin) { await route.abort(); return; } await route.continue(); });
    // Network routing only: use the real Socket.IO server for native WebSocket upgrades too.
    // No server events, JWT results or business HTTP responses are mocked.
    await c.addInitScript(({ apiOrigin, port }) => {
      const Native = window.WebSocket;
      window.WebSocket = class extends Native {
        constructor(input: string | URL, protocols?: string | string[]) {
          const url = new URL(String(input), location.href), expected = new URL(apiOrigin); expected.protocol = expected.protocol === 'https:' ? 'wss:' : 'ws:';
          let destination = input;
          if (url.origin === expected.origin && url.pathname.startsWith('/api/v1/socket.io')) {
            if ((window as typeof window & { __qa14Offline?: boolean }).__qa14Offline) throw new DOMException('QA transport offline', 'NetworkError');
            url.protocol = 'ws:'; url.host = `localhost:${port}`; destination = url.href;
          }
          super(destination, protocols);
        }
      };
    }, { apiOrigin: api.origin, port: args.httpPort });
    const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', () => runtime.push('RUNTIME_ERROR'));
    p.on('websocket', ws => ws.on('framereceived', ({ payload }) => { if (typeof payload === 'string' && payload.startsWith('42["rt:event",')) { const parsed = JSON.parse(payload.slice(2)) as [string, RealtimeEvent]; frames[customer ? 'customer' : 'staff']!.push(parsed[1]); } }));
    if (customer) p.on('framenavigated', f => { if (f === p.mainFrame()) customerNavigation++; });
    return p;
  }
  const customer = await context(true), staff = await context(false);
  async function login(page: Page, email: string) { await page.goto(`${args.origin}/dang-nhap`); await page.locator('#login-identifier').fill(email); await page.locator('#login-password').fill(args.password); await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click(); await page.waitForURL(u => u.pathname === '/'); await page.getByText('Đã kết nối cập nhật trực tiếp.', { exact: true }).waitFor(); }
  async function frame(kind: 'customer' | 'staff', id: string, version: number) { const end = Date.now() + 5000; while (Date.now() < end) { if (frames[kind]!.some(e => e.entityId === id && e.version === version)) return; await new Promise(resolve => setTimeout(resolve, 20)); } throw new Error('REAL_WEBSOCKET_EVENT_TIMEOUT'); }
  try {
    await args.check('Browser two independent CUSTOMER/STAFF sessions authenticate real WebSocket connections', async () => {
      await login(customer, args.customerEmail); await login(staff, args.staffEmail);
      const end = Date.now() + 5000; while (Date.now() < end && [...args.hub.io.sockets.sockets.values()].filter(s => [args.customerEmail, args.staffEmail].includes(s.data.actor.user.email ?? '') && s.conn.transport.name === 'websocket').length < 2) await new Promise(resolve => setTimeout(resolve, 30));
      assert.equal([...args.hub.io.sockets.sockets.values()].filter(s => [args.customerEmail, args.staffEmail].includes(s.data.actor.user.email ?? '') && s.conn.transport.name === 'websocket').length, 2);
    });
    await staff.goto(`${args.origin}/nhan-vien/don-hang`); await customer.goto(`${args.origin}/tai-khoan/don-hang`); await customer.getByText('Đã kết nối cập nhật trực tiếp.', { exact: true }).waitFor(); await staff.getByText('Đã kết nối cập nhật trực tiếp.', { exact: true }).waitFor();
    await staff.locator('.menu-loading').waitFor({ state: 'hidden' }).catch(() => {});
    let order: { id: string; code: string };
    await args.check('Browser new committed order appears in STAFF and CUSTOMER boards via socket without reload', async () => {
      const before = customerNavigation, at = Date.now(); order = await args.newOrder(); await frame('staff', order.id, 1); await frame('customer', order.id, 1);
      await staff.locator('.order-card').filter({ hasText: order.code }).waitFor(); await customer.locator('.order-card').filter({ hasText: order.code }).waitFor(); assert.ok(Date.now() - at < 6000); assert.equal(customerNavigation, before);
    });
    await customer.locator('.order-card').filter({ hasText: order!.code }).getByRole('link', { name: 'Chi tiết đơn' }).click(); await staff.locator('.order-card').filter({ hasText: order!.code }).getByRole('link', { name: 'Chi tiết đơn' }).click();
    await customer.locator('.order-card').filter({ hasText: 'Chờ xác nhận' }).waitFor();
    await args.check('Browser STAFF confirmation updates CUSTOMER order status immediately and matches SQL', async () => {
      const nav = customerNavigation, at = Date.now(); await staff.locator('.order-actions').getByRole('button', { name: 'Đã xác nhận', exact: true }).click(); await frame('customer', order!.id, 2); await customer.locator('.order-card').filter({ hasText: 'Đã xác nhận' }).waitFor(); assert.ok(Date.now() - at < 5000); assert.equal(customerNavigation, nav); const row = await db.order.findUniqueOrThrow({ where: { id: order!.id } }); assert.equal(row.status, 'CONFIRMED'); assert.equal(row.version, 2);
    });
    await args.check('Browser socket loss keeps real 15-second HTTP polling fallback without reload', async () => {
      offline = true; await customer.evaluate(() => { (window as typeof window & { __qa14Offline?: boolean }).__qa14Offline = true; });
      for (const s of args.hub.io.sockets.sockets.values()) if (s.data.actor.user.email === args.customerEmail) s.conn.close();
      await customer.getByText(/vẫn cập nhật định kỳ 15 giây/).waitFor(); const nav = customerNavigation;
      await staff.locator('.order-actions').getByRole('button', { name: 'Đang chế biến', exact: true }).click(); await customer.locator('.order-card').filter({ hasText: 'Đang chế biến' }).waitFor({ timeout: 22000 }); assert.equal(customerNavigation, nav); assert.equal((await db.order.findUniqueOrThrow({ where: { id: order!.id } })).status, 'PREPARING');
    });
    await args.check('Browser reconnect synchronizes a missed committed version from authoritative SQL', async () => {
      await staff.locator('.order-actions').getByRole('button', { name: 'Sẵn sàng', exact: true }).click();
      const end = Date.now() + 5000; while (Date.now() < end && (await db.order.findUniqueOrThrow({ where: { id: order!.id } })).status !== 'READY') await new Promise(resolve => setTimeout(resolve, 20));
      const nav = customerNavigation; offline = false; await customer.evaluate(() => { (window as typeof window & { __qa14Offline?: boolean }).__qa14Offline = false; }); await customer.getByText('Đã kết nối cập nhật trực tiếp.', { exact: true }).waitFor({ timeout: 15000 }); await customer.locator('.order-card').filter({ hasText: 'Sẵn sàng' }).waitFor(); assert.equal(customerNavigation, nav); assert.equal((await db.order.findUniqueOrThrow({ where: { id: order!.id } })).version, 4);
    });
    await staff.goto(`${args.origin}/nhan-vien/dat-ban`); await customer.goto(`${args.origin}/tai-khoan/dat-ban`); await staff.getByText('Đã kết nối cập nhật trực tiếp.', { exact: true }).waitFor(); await customer.getByText('Đã kết nối cập nhật trực tiếp.', { exact: true }).waitFor();
    let booking: { id: string; code: string };
    await args.check('Browser new committed booking appears in STAFF/CUSTOMER lists without reload', async () => {
      const nav = customerNavigation; booking = await args.newBooking(); await frame('staff', booking.id, 1); await frame('customer', booking.id, 1); await staff.locator('.booking-card').filter({ hasText: booking.code }).waitFor(); await customer.locator('.booking-card').filter({ hasText: booking.code }).waitFor(); assert.equal(customerNavigation, nav);
    });
    await staff.locator('.booking-card').filter({ hasText: booking!.code }).getByRole('link', { name: 'Xem chi tiết' }).click(); await customer.locator('.booking-card').filter({ hasText: booking!.code }).getByRole('link', { name: 'Xem chi tiết' }).click();
    await args.check('Browser STAFF booking confirmation reaches CUSTOMER via real socket and matches SQL', async () => {
      const nav = customerNavigation, at = Date.now(); await staff.locator('.booking-actions').getByRole('button', { name: 'Đã xác nhận', exact: true }).click(); await frame('customer', booking!.id, 2); await customer.locator('.booking-status.status-CONFIRMED').waitFor(); assert.ok(Date.now() - at < 5000); assert.equal(customerNavigation, nav); assert.equal((await db.reservation.findUniqueOrThrow({ where: { id: booking!.id } })).status, 'CONFIRMED');
    });
    const axe = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
    for (const [page, width, label] of [[customer, 375, 'customer'], [customer, 768, 'customer'], [staff, 1440, 'staff']] as const) await args.check(`Browser realtime notice ${label} ${width}px responsive/accessible`, async () => {
      await page.setViewportSize({ width, height: 1000 }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); await page.addScriptTag({ content: axe }); const issues = await page.evaluate(async () => { const w = window as typeof window & { axe: { run(element: Element, options: object): Promise<{ violations: Array<{ id: string }> }> } }; return (await w.axe.run(document.querySelector('.realtime-panel')!, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })).violations.map(v => v.id); }); assert.deepEqual(issues, []); await page.screenshot({ path: `artifacts/prompt14/${width}-${label}.png`, fullPage: true });
    });
    await args.check('Browser native realtime frames contain only safe fields and no runtime errors', async () => { assert.ok(frames.customer!.length > 0 && frames.staff!.length > 0); assert.ok([...frames.customer!, ...frames.staff!].every(e => Object.keys(e).every(k => ['eventId', 'type', 'entityId', 'orderId', 'status', 'version'].includes(k)))); assert.deepEqual(runtime, []); });
  } catch (e) { await customer.screenshot({ path: 'artifacts/prompt14/browser-customer-failure.png', fullPage: true }).catch(() => {}); await staff.screenshot({ path: 'artifacts/prompt14/browser-staff-failure.png', fullPage: true }).catch(() => {}); throw e; }
  finally { clearInterval(tick); await flight; for (const c of contexts) await c.close(); await browser.close(); await writeFile('artifacts/prompt14/browser-evidence.json', JSON.stringify({ nativeWebSocketEvents: { customer: frames.customer!.length, staff: frames.staff!.length }, runtimeErrors: runtime.length, source: 'Two isolated browser sessions, real JWT/HTTP/SQL/Socket.IO. Endpoint routing and controlled transport loss only; no mocked event/business response.' }, null, 2)); }
}
