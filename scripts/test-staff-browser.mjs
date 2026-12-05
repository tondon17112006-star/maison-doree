import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { parse } from 'dotenv';
import { chromium } from 'playwright';
/* global document, window */
const require = createRequire(import.meta.url), output = 'artifacts/staff-management';
const config = parse(await readFile('.env', 'utf8'));
if (config.NODE_ENV === 'production' || !config.SEED_ADMIN_PASSWORD) throw new Error('DEVELOPMENT_DEMO_PASSWORD_REQUIRED');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true }), page = await browser.newPage({ reducedMotion: 'reduce' });
const checks = [], errors = [];
page.on('pageerror', () => errors.push('BROWSER_RUNTIME_ERROR'));
function pass(name) { checks.push({ name, status: 'PASS' }); }
try {
  await page.goto('http://localhost:5173/quan-tri/nhan-su');
  await page.waitForURL(url => url.pathname === '/dang-nhap');
  await page.getByLabel('Email hoặc số điện thoại').fill('admin@demo.maisondoree.invalid');
  await page.locator('#login-password').fill(config.SEED_ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.waitForURL(url => url.pathname === '/quan-tri/nhan-su');
  await page.getByRole('heading', { name: 'Quản lý nhân sự', exact: true }).waitFor();
  await page.getByRole('button', { name: /Quản lý staff@demo/ }).waitFor();
  pass('Anonymous login guard, development demo ADMIN login and real SQL staff list');
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
    const issues = await page.evaluate(async () => (await window.axe.run(document.querySelector('main'), { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })).violations.map(v => v.id));
    assert.deepEqual(issues, []);
    await page.screenshot({ path: `${output}/${width}-staff-admin.png`, fullPage: true });
    pass(`${width}px staff management: no overflow or axe/contrast errors`);
  }
  await page.getByLabel('Họ và tên', { exact: true }).fill('QA read only');
  await page.getByLabel('Email nhân viên').fill('qa@example.com');
  await page.getByRole('button', { name: 'Tạo & mời STAFF', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'Nhập mật khẩu ADMIN' }).waitFor();
  pass('UI requires administrator reauthentication before sending an invitation; no staff write performed');
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await page.waitForURL(url => url.pathname === '/');
  // Capability is a controlled layout fixture. No acceptance request is sent.
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    await page.goto(`http://localhost:5173/nhan-loi-moi#challengeId=a1111111-1111-4111-8111-111111111111&verificationToken=${'x'.repeat(60)}`);
    await page.getByLabel('Mã OTP trong email').waitFor();
    await page.waitForURL(url => !url.hash);
    assert.equal(new URL(page.url()).hash, '');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
    const issues = await page.evaluate(async () => (await window.axe.run(document.querySelector('main'), { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })).violations.map(v => v.id));
    assert.deepEqual(issues, []);
    await page.screenshot({ path: `${output}/${width}-staff-invitation.png`, fullPage: true });
    pass(`${width}px invitation: fragment scrubbed, no overflow or axe/contrast errors (UI fixture)`);
  }
  assert.deepEqual(errors, []); pass('No browser runtime errors');
} catch (error) { checks.push({ name: 'Browser verification', status: 'FAIL', reason: error instanceof assert.AssertionError ? error.message : 'BROWSER_CHECK_FAILED' }); process.exitCode = 1; }
finally { await browser.close(); await writeFile(`${output}/browser-report.json`, JSON.stringify({ checks, pass: checks.filter(c => c.status === 'PASS').length, fail: checks.filter(c => c.status === 'FAIL').length }, null, 2) + '\n'); console.log(JSON.stringify({ pass: checks.filter(c => c.status === 'PASS').length, fail: checks.filter(c => c.status === 'FAIL').length })); }
