/* global document, window, getComputedStyle */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';

// User-authorized local Playwright QA. Every browser gets isolated storage;
// all API requests are blocked. Preview states are UI fixtures, never delivery
// or SQL evidence. This runner does not read .env or an existing Chrome profile.
const require = createRequire(import.meta.url);
const registrationOnly = process.argv.includes('--registration-only');
const args = process.argv.slice(2).filter(argument => argument !== '--registration-only');
const phaseIndex = args.indexOf('--phase');
const phase = phaseIndex >= 0 ? args[phaseIndex + 1] : 'final';
if (!['baseline', 'final'].includes(phase) || (args.length > 0 && (args.length !== 2 || args[0] !== '--phase'))) throw new Error('Use --phase baseline|final.');
const baseUrl = new URL(process.env.VISUAL_QA_BASE_URL ?? 'http://localhost:5173');
if (!['localhost', '127.0.0.1'].includes(baseUrl.hostname) || baseUrl.protocol !== 'http:') throw new Error('Visual QA requires the local development server.');
const output = path.resolve('artifacts/visual-qa/2026-11-29', `${phase}${registrationOnly ? '-registration' : ''}`);
fs.mkdirSync(output, { recursive: true });
const sourceFiles = ['client/src/styles/auth.css', 'client/src/styles.css', 'client/src/components/Header.tsx', 'client/src/components/BrandLogo.tsx', 'client/src/pages/RegistrationPage.tsx', 'client/src/pages/VerificationPage.tsx', 'client/qa/auth-preview.html', 'client/qa/auth-preview.tsx'];
const sourceHashes = Object.fromEntries(sourceFiles.map(file => [file, createHash('sha256').update(fs.readFileSync(file)).digest('hex')]));
const report = { date: '2026-11-29', phase, browser: null, status: 'IN_PROGRESS', sourceHashes, viewports: [375, 768, 1440], passed: 0, failed: 0, apiRequestsBlocked: 0, externalRequestsBlocked: 0, fixtureWarning: 'Preview screenshots exercise React/CSS only; no SMTP/SMS/SQL success claim.', scenarios: [], failures: [] };
let browser;

function record(name, pass, details) {
  if (pass) report.passed++;
  else { report.failed++; report.failures.push({ name, ...details }); }
  return pass;
}
async function assertion(name, work) {
  try { await work(); return record(name, true); }
  catch (error) { return record(name, false, { message: error instanceof Error ? error.message.slice(0, 500) : 'Assertion failed' }); }
}
async function geometry(page) {
  return page.evaluate(() => {
    const visible = element => { const box = element.getBoundingClientRect(); const style = getComputedStyle(element); return box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && style.display !== 'none'; };
    const controls = [...document.querySelectorAll('.auth-page input:not([type=hidden]),.auth-page button,.auth-shell,.auth-intro,.auth-form-panel,.auth-verification-card')].filter(visible);
    const outside = controls.map(element => ({ selector: element.id ? `#${element.id}` : element.className, left: element.getBoundingClientRect().left, right: element.getBoundingClientRect().right })).filter(box => box.left < -1 || box.right > window.innerWidth + 1);
    const fields = [...document.querySelectorAll('.auth-field')].filter(visible).map(element => element.getBoundingClientRect());
    const overlappingFields = fields.flatMap((box, index) => index > 0 && fields[index - 1].bottom > box.top + 1 ? [{ previous: index - 1, next: index }] : []);
    return { innerWidth: window.innerWidth, clientWidth: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth, horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, outside, overlappingFields };
  });
}
async function formContrastMetadata(page) {
  const sample = await page.evaluate(() => {
    const input = [...document.querySelectorAll('.auth-field input:not(:disabled)')].find(element => element.getBoundingClientRect().width > 0);
    if (!input) return null;
    const style = getComputedStyle(input);
    const placeholder = getComputedStyle(input, '::placeholder');
    return { input: input.id, background: style.backgroundColor, border: style.borderTopColor, placeholder: placeholder.color, placeholderFontSize: placeholder.fontSize };
  });
  if (!sample) return null;
  const rgb = color => {
    const match = /^rgba?\(([^)]+)\)$/.exec(color);
    if (!match) throw new Error('Unsupported computed CSS color.');
    const values = match[1].split(/[\s,/]+/).map(Number);
    return { channels: values.slice(0, 3), alpha: values[3] ?? 1 };
  };
  const luminance = channels => channels.map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  const background = rgb(sample.background).channels;
  const ratio = color => {
    const foreground = rgb(color);
    const composite = foreground.channels.map((value, index) => value * foreground.alpha + background[index] * (1 - foreground.alpha));
    const levels = [luminance(composite), luminance(background)].sort((left, right) => right - left);
    return Math.round(((levels[0] + 0.05) / (levels[1] + 0.05)) * 1000) / 1000;
  };
  return { ...sample, borderContrast: ratio(sample.border), placeholderContrast: ratio(sample.placeholder), source: 'Browser computed CSS, alpha composited against input background; metadata rather than an extra assertion.' };
}
async function capture(page, width, name, options = {}) {
  await page.evaluate(() => document.fonts.ready);
  const item = { width, name, screenshot: `${width}-${name}.png`, layout: await geometry(page), formContrast: await formContrastMetadata(page), axeViolations: [], runtimeErrors: options.errors ?? [] };
  await page.screenshot({ path: path.join(output, item.screenshot), fullPage: options.fullPage ?? true, animations: 'disabled' });
  record(`${width}/${name}: viewport`, item.layout.innerWidth === width, item.layout);
  record(`${width}/${name}: horizontal overflow`, !item.layout.horizontalOverflow && item.layout.outside.length === 0, item.layout);
  record(`${width}/${name}: form fields do not overlap`, item.layout.overlappingFields.length === 0, item.layout);
  record(`${width}/${name}: no runtime error`, item.runtimeErrors.length === 0, { errors: item.runtimeErrors });
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  const axeResult = await page.evaluate(async () => {
    const results = await window.axe.run(document, { resultTypes: ['violations'] });
    return results.violations.map(violation => ({ id: violation.id, impact: violation.impact, description: violation.description, nodes: violation.nodes.map(node => ({ target: node.target, failureSummary: node.failureSummary })) }));
  });
  item.axeViolations = axeResult;
  record(`${width}/${name}: axe including color contrast`, axeResult.length === 0, { violations: axeResult });
  report.scenarios.push(item);
  return item;
}
async function fillFixtureRegistration(page) {
  await page.locator('#registration-name').fill('Nguyễn Kiểm Thử UI');
  await page.locator('#registration-contact').fill('visual-qa@example.invalid');
  await page.locator('#registration-password').fill('MaisonVisual2026!');
  await page.locator('#registration-confirm').fill('MaisonVisual2026!');
  await page.getByRole('checkbox').check();
}
async function openPage(context, relative) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message.slice(0, 300)));
  await page.goto(new URL(relative, baseUrl).href, { waitUntil: 'networkidle' });
  await page.locator('.auth-page').waitFor({ state: 'visible' });
  return { page, errors };
}

try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  report.browser = await browser.version();
  for (const width of report.viewports) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, locale: 'vi-VN', reducedMotion: 'reduce' });
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith('/api/')) { report.apiRequestsBlocked++; await route.abort('blockedbyclient'); return; }
      if (!['localhost', '127.0.0.1'].includes(url.hostname)) { report.externalRequestsBlocked++; await route.abort('blockedbyclient'); return; }
      await route.continue();
    });

    let { page, errors } = await openPage(context, '/dang-ky');
    await capture(page, width, 'register-empty', { errors });
    await assertion(`${width}/keyboard: skip link and visible focus`, async () => {
      await page.keyboard.press('Tab');
      assert.equal(await page.locator('.skip-link').evaluate(element => element === document.activeElement), true);
      const focus = await page.locator('.skip-link').evaluate(element => { const style = getComputedStyle(element); return { outline: style.outlineStyle, top: element.getBoundingClientRect().top }; });
      assert.notEqual(focus.outline, 'none'); assert.ok(focus.top >= 0);
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.activeElement?.id === 'noi-dung');
    });
    if (width === 375) {
      await assertion('375/keyboard: mobile menu Escape returns focus', async () => {
        const toggle = page.getByRole('button', { name: 'Mở điều hướng' });
        await toggle.click();
        await page.keyboard.press('Tab');
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: 'Mở điều hướng' }).waitFor();
        assert.equal(await page.getByRole('button', { name: 'Mở điều hướng' }).evaluate(element => element === document.activeElement), true);
      });
    }
    await page.getByRole('button', { name: 'Tạo tài khoản khách hàng' }).click();
    await page.getByText('Nhập họ và tên từ 2 ký tự.', { exact: true }).waitFor();
    await assertion(`${width}/validation: Vietnamese errors and ARIA`, async () => {
      assert.equal(await page.locator('#registration-name').getAttribute('aria-invalid'), 'true');
      assert.equal(await page.locator('#registration-name-error').isVisible(), true);
      assert.equal(await page.getByText('Bạn cần đồng ý điều khoản để đăng ký.', { exact: true }).isVisible(), true);
    });
    await capture(page, width, 'register-validation', { errors });
    await page.getByRole('button', { name: 'điều khoản đăng ký', exact: true }).click();
    await page.getByRole('dialog', { name: 'Điều khoản đăng ký' }).waitFor();
    await assertion(`${width}/keyboard: modal focus trap`, async () => {
      const close = page.getByRole('button', { name: 'Đóng điều khoản' });
      assert.equal(await close.evaluate(element => element === document.activeElement), true);
      await page.keyboard.press('Tab');
      assert.equal(await close.evaluate(element => element === document.activeElement), true);
      await page.keyboard.press('Shift+Tab');
      assert.equal(await close.evaluate(element => element === document.activeElement), true);
    });
    await capture(page, width, 'register-terms-dialog', { errors, fullPage: false });
    await assertion(`${width}/keyboard: modal Escape restores focus`, async () => {
      await page.keyboard.press('Escape');
      assert.equal(await page.getByRole('dialog').count(), 0);
      assert.equal(await page.getByRole('button', { name: 'điều khoản đăng ký', exact: true }).evaluate(element => element === document.activeElement), true);
    });
    await page.close();

    if (!registrationOnly) {
    ({ page, errors } = await openPage(context, '/xac-thuc'));
    await assertion(`${width}/verification: no capability restart`, async () => {
      assert.equal(await page.getByRole('link', { name: 'Đến trang đăng ký' }).isVisible(), true);
      assert.equal(await page.locator('#verification-code').count(), 0);
    });
    await capture(page, width, 'verify-empty', { errors });
    await page.close();

    for (const state of ['queued', 'loading', 'failed', 'expired', 'success', 'api-error']) {
      ({ page, errors } = await openPage(context, `/qa/auth-preview.html?screen=verify&state=${state}`));
      const expected = { queued: /Yêu cầu đang chờ gửi/, loading: /Đang lấy trạng thái xác thực/, failed: /Gửi mã chưa thành công/, expired: /Mã đã hết hạn/, success: 'ĐÃ XÁC THỰC', 'api-error': /Máy chủ fixture chưa thể xử lý/ }[state];
      await page.getByText(expected, { exact: state === 'success' }).waitFor();
      await assertion(`${width}/verify-${state}: correct state, no capability rendered`, async () => {
        assert.equal((await page.locator('body').innerText()).includes('UI-FIXTURE-ONLY-NOT-A-REAL-CAPABILITY'), false);
        if (['loading', 'expired'].includes(state)) assert.equal(await page.getByRole('button', { name: 'Xác thực thông tin', exact: true }).isDisabled(), true);
        if (state === 'success') assert.equal(await page.locator('#verification-code').count(), 0);
        if (state === 'queued') assert.equal(await page.getByRole('button', { name: /Gửi lại sau/ }).isDisabled(), true);
        if (state === 'api-error') assert.equal(await page.getByRole('button', { name: 'Kiểm tra lại trạng thái' }).isEnabled(), true);
      });
      await capture(page, width, `verify-${state}`, { errors });
      if (state === 'queued') {
        await page.locator('#verification-code').fill('12');
        await page.getByRole('button', { name: 'Xác thực thông tin', exact: true }).click();
        await page.getByText('Nhập đủ 6 chữ số của mã xác thực.', { exact: true }).waitFor();
        await capture(page, width, 'verify-invalid-code', { errors });
      }
      await page.close();
    }

    }
    for (const state of ['loading', 'failed']) {
      ({ page, errors } = await openPage(context, `/qa/auth-preview.html?screen=register&state=${state}`));
      await fillFixtureRegistration(page);
      await page.getByRole('button', { name: 'Tạo tài khoản khách hàng' }).click();
      if (state === 'loading') {
        await page.getByRole('button', { name: 'Đang gửi yêu cầu…', exact: true }).waitFor();
        await assertion(`${width}/register-loading: controls disabled`, async () => {
          assert.equal(await page.getByRole('button', { name: 'Đang gửi yêu cầu…', exact: true }).isDisabled(), true);
          assert.equal(await page.locator('#registration-name').isDisabled(), true);
        });
      } else {
        await page.getByText(/Kênh gửi fixture chưa sẵn sàng/).waitFor();
        await assertion(`${width}/register-failed: alert and no success`, async () => {
          assert.equal(await page.getByRole('alert').isVisible(), true);
          assert.equal(await page.getByText('ĐÃ XÁC THỰC', { exact: true }).count(), 0);
        });
      }
      await capture(page, width, `register-${state}`, { errors });
      await page.close();
    }
    await context.close();
  }
  record('No application API requests escaped fixture isolation', report.apiRequestsBlocked === 0, { apiRequestsBlocked: report.apiRequestsBlocked });
  report.status = report.failed ? 'FAIL' : 'PASS';
} catch (error) {
  report.status = !browser ? 'BLOCKED_ENVIRONMENT' : 'FAIL';
  report.failures.push({ name: 'runner', message: error instanceof Error ? error.message.slice(0, 1200) : 'Browser runner failed' });
  report.failed++;
} finally {
  if (browser) await browser.close();
  fs.writeFileSync(path.join(output, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ check: 'local-playwright-auth-visual-qa', status: report.status, phase, browser: report.browser, screenshots: report.scenarios.length, passed: report.passed, failed: report.failed, apiRequestsBlocked: report.apiRequestsBlocked, output: path.relative(process.cwd(), output), failures: report.failures.map(item => ({ name: item.name, ...(item.message ? { message: item.message.slice(0, 250) } : {}) })) }));
  if (report.status !== 'PASS') process.exitCode = report.status === 'BLOCKED_ENVIRONMENT' ? 2 : 1;
}
