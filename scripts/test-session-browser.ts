import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { parse } from 'dotenv';
import { chromium } from 'playwright';
import type { Prisma } from '../server/src/generated/prisma/client.js';
import type { SessionDatabase } from '../server/src/modules/session/session.types.js';
import type { OtpOutboxInput } from '../server/src/modules/messaging/otp-outbox.js';

const local = parse(fs.readFileSync(new URL('../.env', import.meta.url)));
if (local.NODE_ENV === 'production' || process.env.NODE_ENV === 'production') { console.error('SESSION_BROWSER_TEST_PRODUCTION_FORBIDDEN'); process.exit(2); }
process.env.NODE_ENV = 'test';
const { getPrismaClient, disconnectDatabase } = await import('../server/src/config/prisma.js');
const { createSessionService } = await import('../server/src/modules/session/session.service.js');
const { createOtpMessaging } = await import('../server/src/modules/messaging/otp-outbox.js');
const { createApp } = await import('../server/src/app.js');
const { AppError } = await import('../server/src/middlewares/error-handler.js');
const { hash, compare } = await import('bcryptjs');
const require = createRequire(import.meta.url);
const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const output = path.resolve('artifacts/prompt04');
fs.mkdirSync(output, { recursive: true });
const base = new URL(local.WEB_ORIGIN || 'http://localhost:5173');
const api = new URL(local.VITE_API_URL || 'http://localhost:3000/api/v1');
if (![base, api].every(url => ['localhost', '127.0.0.1'].includes(url.hostname) && url.protocol === 'http:')) throw new Error('Local browser tests require localhost HTTP.');
const db = getPrismaClient();
let passed = 0, failed = 0, blocked = false;
const checks: Array<{ name: string; result: string }> = [];
function record(name: string) { passed++; checks.push({ name, result: 'PASS' }); console.log(JSON.stringify({ check: name, result: 'PASS' })); }
const schema = fs.readFileSync(new URL('../database/schema.prisma', import.meta.url), 'utf8');
const tables = [...schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)].map(m => /@@map\("(\w+)"\)/.exec(m[2]!)?.[1] ?? m[1]!);
async function inventory() { const result: Record<string, number> = {}; for (const table of [...tables, '_prisma_migrations']) { assert.match(table, /^\w+$/); result[table] = (await db.$queryRawUnsafe<Array<{ n: number }>>(`SELECT COUNT(*) AS n FROM [dbo].[${table}]`))[0]!.n; } return result; }
const before = await inventory();
const usersBefore = JSON.stringify(await db.user.findMany({ orderBy: { id: 'asc' } }));
const rollback = new Error('SESSION_BROWSER_ROLLBACK');
let stage = 'launch';
const safeHttpErrors: Array<{ status: number; code: string }> = [];
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
try {
  try { browser = await chromium.launch({ channel: 'chrome', headless: true }); } catch { blocked = true; throw new Error('BROWSER_UNAVAILABLE'); }
  // Force a failure after an actual INSERT in an independent real transaction.
  stage = 'SQL atomic rollback after OTP insert failure';
  const faultDb: SessionDatabase = { user: db.user, refreshToken: db.refreshToken, oTPVerification: db.oTPVerification, passwordResetGrant: db.passwordResetGrant, oAuthFlow: db.oAuthFlow,
    $transaction: async (work, options) => db.$transaction(tx => work(new Proxy(tx, { get(target, key) {
      if (key === 'oTPVerification') return new Proxy(target.oTPVerification, { get(delegate, name) { if (name === 'create') return async (args: Prisma.OTPVerificationCreateArgs) => { await delegate.create(args); throw new AppError(503, 'SESSION_TEST_ABORT', 'Controlled transaction failure.'); }; return Reflect.get(delegate, name); } });
      return Reflect.get(target, key);
    } })), options),
  };
  const faultService = createSessionService({ db: faultDb });
  await assert.rejects(() => faultService.requestReset({ email: `rollback-${randomUUID()}@example.invalid` }, { ip: randomUUID(), requestId: randomUUID() }), (error: unknown) => error instanceof AppError && error.code === 'SESSION_TEST_ABORT');
  assert.deepEqual(await inventory(), before); record(stage);
  try { await db.$transaction(async tx => {
    let clock = Date.now();
    const now = () => new Date(clock);
    const sql: SessionDatabase = { $transaction: async <T>(work: (client: Prisma.TransactionClient) => Promise<T>) => work(tx), user: tx.user, refreshToken: tx.refreshToken, oTPVerification: tx.oTPVerification, passwordResetGrant: tx.passwordResetGrant, oAuthFlow: tx.oAuthFlow };
    const captured = new Map<string, string>();
    let providerCalls = 0;
    const sender = createOtpMessaging({ db: tx, now, provider: { async send(message) { assert.equal(message.purpose, 'RESET_PASSWORD'); providerCalls++; } } });
    const messaging = { ...sender, createOtpOutboxData(input: OtpOutboxInput) { captured.set(input.challengeId, input.code); return sender.createOtpOutboxData(input); } };
    const service = createSessionService({ db: sql, messaging, now, source: { ...process.env, JWT_ACCESS_TTL_SECONDS: '60' } });
    const password = `Browser${randomBytes(12).toString('hex')}Aa7!`;
    const nextPassword = `New${password}`;
    const user = await tx.user.create({ data: { fullName: 'Khách kiểm thử trình duyệt', email: `browser-${randomUUID()}@example.invalid`, passwordHash: await hash(password, 12), emailVerifiedAt: now(), roleCode: 'CUSTOMER' } });
    let server = createApp({ sessionService: service, logging: false }).listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
    const address = server.address(); assert.ok(address && typeof address !== 'string');
    const target = `http://localhost:${address.port}`;
    const context = await browser!.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN', reducedMotion: 'reduce' });
    let apiRequests = 0;
    const loginGate: { release?: () => void } = {};
    let holdLogin = false;
    const runtimeErrors: string[] = [];
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin === api.origin && url.pathname.startsWith(api.pathname)) { apiRequests++; if (holdLogin && url.pathname.endsWith('/login') && route.request().method() === 'POST') { holdLogin = false; await new Promise<void>(resolve => { loginGate.release = resolve; }); } await route.continue({ url: `${target}${url.pathname}${url.search}` }); return; }
      if (url.origin !== base.origin) { await route.abort(); return; }
      await route.continue();
    });
    const page = await context.newPage();
    page.on('pageerror', () => runtimeErrors.push('PAGE_RUNTIME_ERROR'));
    page.on('response', async response => { if (response.status() >= 400 && new URL(response.url()).origin === api.origin) { let code = 'HTTP_ERROR'; try { const body = await response.json() as { error?: { code?: unknown } }; if (typeof body.error?.code === 'string' && /^[A-Z_]{1,80}$/.test(body.error.code)) code = body.error.code; } catch { /* No response body is logged. */ } safeHttpErrors.push({ status: response.status(), code }); } });
    async function capture(name: string) {
      const width = page.viewportSize()!.width;
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false);
      await page.addScriptTag({ content: axe });
      const violations = await page.evaluate(async () => {
        const runtime = window as typeof window & { axe: { run(options: object): Promise<{ violations: Array<{ id: string }> }> } };
        return (await runtime.axe.run({ runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } })).violations.map(v => v.id);
      });
      assert.deepEqual(violations, []);
      await page.screenshot({ path: path.join(output, `${width}-${name}.png`), fullPage: true, animations: 'disabled' });
      record(`${width}px ${name}: no overflow, axe/contrast and screenshot`);
    }
    try {
      for (const width of [375, 768, 1440]) {
        stage = `${width}px login form validation`;
        await page.setViewportSize({ width, height: 900 }); await page.goto(new URL('/dang-nhap', base).href); await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click(); await page.getByText('Nhập email hoặc số điện thoại.', { exact: true }).waitFor(); await capture('login-validation');
        stage = `${width}px forgot password form`;
        await page.goto(new URL('/quen-mat-khau', base).href); await page.getByRole('button', { name: 'Yêu cầu mã đặt lại', exact: true }).click(); await page.getByText('Email chưa hợp lệ.', { exact: true }).waitFor(); await capture('forgot-validation');
      }
      // The six responsive cases and the interactive flow are independent test
      // cases. Give the flow a fresh app/limiter instead of weakening its policy.
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      server = createApp({ sessionService: service, logging: false }).listen(address.port, '127.0.0.1');
      await new Promise<void>(resolve => server.once('listening', resolve));
      stage = 'Browser login to SQL and HttpOnly cookie';
      await page.goto(new URL('/dang-nhap', base).href);
      holdLogin = true;
      await page.setViewportSize({ width: 375, height: 900 });
      await page.locator('#login-identifier').fill(user.email!); await page.locator('#login-password').fill(password); await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
      await page.getByRole('button', { name: 'Đang đăng nhập…', exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Đang đăng nhập…', exact: true }).isDisabled(), true);
      await capture('login-loading'); loginGate.release?.();
      await page.waitForURL(url => url.pathname === '/');
      await page.getByRole('link', { name: `Tài khoản của ${user.fullName}` }).click();
      await page.getByRole('heading', { name: `Chào ${user.fullName}.` }).waitFor();
      assert.equal((await context.cookies(`${api.origin}/api/v1/auth/refresh`)).find(c => c.name === 'md_refresh')?.httpOnly, true);
      assert.equal(await page.evaluate(() => Object.keys(localStorage).some(key => /token|session|access|refresh/i.test(key))), false);
      record(stage);
      await page.getByRole('button', { name: 'Liên kết Google', exact: true }).click();
      await page.getByRole('button', { name: 'Xác nhận liên kết Google', exact: true }).click();
      await page.getByText('Nhập mật khẩu hiện tại để liên kết Google.', { exact: true }).waitFor();
      await capture('account'); await page.setViewportSize({ width: 1440, height: 900 }); await capture('account');
      stage = 'Browser protected request refreshes expired JWT';
      clock += 61000;
      await page.getByRole('link', { name: 'Khu vực khách hàng', exact: true }).click(); await page.getByRole('status').filter({ hasText: 'Khu vực khách hàng.' }).waitFor();
      assert.ok(await tx.refreshToken.count({ where: { userId: user.id, replacedById: { not: null } } })); record(stage);
      stage = 'Browser reload restores rotated session';
      await page.goto(new URL('/tai-khoan', base).href); await page.getByRole('heading', { name: `Chào ${user.fullName}.` }).waitFor(); record(stage);
      stage = 'Browser CUSTOMER denied STAFF and ADMIN routes';
      for (const route of ['/nhan-vien', '/quan-tri']) { await page.goto(new URL(route, base).href); await page.getByRole('alert').filter({ hasText: '403' }).waitFor(); }
      record(stage);
      stage = 'Browser reset request to SQL outbox';
      await page.goto(new URL('/quen-mat-khau', base).href); await page.locator('#reset-email').fill(user.email!); await page.getByRole('button', { name: 'Yêu cầu mã đặt lại', exact: true }).click(); await page.locator('#reset-code').waitFor();
      const challenge = await tx.oTPVerification.findFirstOrThrow({ where: { userId: user.id, purpose: 'RESET_PASSWORD' }, orderBy: { createdAt: 'desc' } });
      const event = await tx.outboxEvent.findFirstOrThrow({ where: { aggregateId: challenge.id } }); assert.equal((await sender.dispatchOtpOutbox(event.id)).deliveryStatus, 'SENT'); assert.equal(providerCalls, 1); record(stage);
      stage = 'Browser reset OTP to one-time grant';
      await page.locator('#reset-code').fill(captured.get(challenge.id)!); await page.getByRole('button', { name: 'Xác minh mã', exact: true }).click(); await page.waitForURL('**/dat-lai-mat-khau'); await page.locator('#new-password').waitFor(); record(stage);
      for (const width of [375, 768, 1440]) { await page.setViewportSize({ width, height: 900 }); await capture('reset-password'); }
      stage = 'Browser password reset commits hash and revokes old sessions';
      await page.locator('#new-password').fill(nextPassword); await page.locator('#confirm-new-password').fill(nextPassword); await page.getByRole('button', { name: 'Lưu mật khẩu mới', exact: true }).click(); await page.getByRole('heading', { name: 'Mật khẩu đã cập nhật.' }).waitFor();
      assert.equal(await compare(nextPassword, (await tx.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash!), true); assert.equal(await tx.refreshToken.count({ where: { userId: user.id, revokedAt: null } }), 0); record(stage);
      stage = 'Browser rejects old password then accepts new password';
      await page.getByRole('link', { name: 'Đăng nhập lại', exact: true }).click(); await page.locator('#login-identifier').fill(user.email!); await page.locator('#login-password').fill(password); await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click(); await page.getByRole('alert').waitFor(); await capture('login-error');
      await page.locator('#login-password').fill(nextPassword); await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click(); await page.waitForURL(url => url.pathname === '/'); record(stage);
      stage = 'Browser logout revokes SQL family';
      await page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: 'Đăng xuất', exact: true }).click(); await page.waitForURL(url => url.pathname === '/'); assert.equal(await tx.refreshToken.count({ where: { userId: user.id, revokedAt: null } }), 0); record(stage);
      assert.deepEqual(runtimeErrors, []); assert.ok(apiRequests > 10); record('Browser uses real API/SQL with zero runtime errors');
    } finally { loginGate.release?.(); await context.close(); await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
    throw rollback;
  }, { timeout: 240000, maxWait: 10000 }); } catch (error) { if (error !== rollback) throw error; }
} catch (error) { if (!blocked) failed++; checks.push({ name: stage, result: blocked ? 'BLOCKED_ENVIRONMENT' : 'FAIL' }); console.error(JSON.stringify({ check: stage, result: blocked ? 'BLOCKED_ENVIRONMENT' : 'FAIL', errorType: error instanceof Error ? error.name : 'UNKNOWN', safeHttpErrors })); }
finally {
  if (browser) await browser.close();
  try { assert.deepEqual(await inventory(), before); assert.equal(JSON.stringify(await db.user.findMany({ orderBy: { id: 'asc' } })), usersBefore); record('All browser test writes rolled back, original users and 37 table counts unchanged'); } catch { failed++; checks.push({ name: 'SQL rollback verification', result: 'FAIL' }); }
  await disconnectDatabase();
  const sourceHashes = Object.fromEntries(['client/src/pages/SessionPages.tsx', 'client/src/styles/auth.css', 'client/src/components/Header.tsx', 'client/src/services/session.ts', 'server/src/modules/session/session.service.ts', 'server/src/modules/session/session.http.ts', 'server/src/modules/session/session.routes.ts', 'server/src/modules/session/google.service.ts'].map(file => [file, createHash('sha256').update(fs.readFileSync(file)).digest('hex')]));
  const report = { status: failed ? 'FAIL' : blocked ? 'BLOCKED_ENVIRONMENT' : 'PASS', passed, failed, checks, sourceHashes, provider: 'CONTROLLED_TEST_ONLY', smtpDelivery: 'NOT_RUN', googleLogin: 'NOT_RUN', secretsPrinted: false };
  fs.writeFileSync(path.join(output, 'browser-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report)); process.exitCode = failed ? 1 : blocked ? 2 : 0;
}
