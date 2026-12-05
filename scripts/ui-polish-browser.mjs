import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
/* global document, window, getComputedStyle */

const require = createRequire(import.meta.url);
const base = 'http://localhost:5173';
const api = 'http://127.0.0.1:3000/api/v1';
const output = 'artifacts/ui-polish';
await mkdir(output, { recursive: true });
const checks = [], screenshots = [], errors = [];
function pass(name, detail = {}) { checks.push({ name, status: 'PASS', ...detail }); }
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ reducedMotion: 'reduce' });
const page = await context.newPage();
page.on('pageerror', error => errors.push(error.message));
async function photoCheck(selector) {
  const photos = page.locator(selector);
  assert.ok(await photos.count() > 0, 'Expected photographs');
  for (const photo of await photos.all()) {
    await photo.scrollIntoViewIfNeeded();
    await photo.evaluate(image => image.decode());
    // naturalWidth is density-corrected for width-descriptor srcSet (335px on a 375px screen).
    assert.ok(await photo.evaluate(image => image.complete && image.naturalWidth > 0 && image.width > 0 && image.height > 0));
    assert.match(await photo.evaluate(image => image.currentSrc), /-(640|1280)\.webp$/);
    assert.equal(await photo.evaluate(image => getComputedStyle(image).objectFit), 'cover');
  }
  return photos.count();
}
async function audit(label, width) {
  await page.evaluate(() => document.fonts.ready);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${label}: horizontal overflow`);
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  const result = await page.evaluate(async () => (await window.axe.run(document.querySelector('main'), { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })).violations.map(v => ({ id: v.id, nodes: v.nodes.length })));
  assert.deepEqual(result, [], `${label}: accessibility/contrast`);
  await page.evaluate(() => window.scrollTo(0, 0));
  const path = `${output}/${width}-${label}.png`;
  await page.screenshot({ path, fullPage: true });
  screenshots.push(path);
  pass(`${width}px ${label}: images/layout/overflow/axe/contrast`, { screenshot: path });
}
try {
  assert.equal((await context.request.get(`${api}/health/ready`)).status(), 200);
  pass('Real SQL readiness HTTP 200');
  const response = await context.request.get(`${api}/menu-items?pageSize=100&sort=name_asc`);
  assert.equal(response.status(), 200);
  const menu = await response.json();
  assert.equal(menu.data.length, 30);
  assert.equal(new Set(menu.data.map(item => item.imageUrl)).size, 30);
  for (const item of menu.data) {
    assert.equal(item.imageUrl, `/images/demo-images/${item.slug}-1280.webp`);
    const asset = await context.request.get(`${base}${item.imageUrl}`);
    assert.equal(asset.status(), 200);
    assert.match(asset.headers()['content-type'], /image\/webp/);
    const detail = await (await context.request.get(`${api}/menu-items/${item.slug}`)).json();
    assert.equal(detail.data.imageUrl, item.imageUrl);
    assert.equal(detail.data.images.find(image => image.isPrimary)?.url, item.imageUrl);
  }
  pass('All 30 SQL menu URLs/primary images agree with detail API and load real local WebP');
  const manifest = JSON.parse(await readFile('client/public/images/demo-images/manifest.json', 'utf8'));
  assert.equal(manifest.images.length, 34);
  for (const image of manifest.images) for (const variant of image.files) assert.ok(variant.bytes < 250_000, 'Image payload budget');
  pass('34 illustrative assets / 68 optimized variants; each under 250 kB');
  const first = menu.data[0];
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    await page.goto(`${base}/gioi-thieu`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    assert.equal(await photoCheck('.maison-story img'), 4);
    await audit('story', width);
    await page.locator('main .back-link').focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('href')), '/thuc-don');
    assert.ok(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle !== 'none'));
    pass(`${width}px story keyboard order and visible focus`);

    await page.goto(`${base}/thuc-don`);
    await page.locator('.dish-card').first().waitFor();
    assert.equal(await photoCheck('.dish-card img'), 12);
    await audit('menu', width);
    await page.getByRole('searchbox').focus(); await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), 'Tìm món');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Danh mục');
    pass(`${width}px menu keyboard search/filter order`);

    await page.goto(`${base}/thuc-don/${first.slug}`);
    await page.getByRole('heading', { name: first.name, exact: true }).waitFor();
    assert.ok(await photoCheck('.dish-detail img') >= 1);
    await audit('detail', width);
  }

  await page.goto(`${base}/thuc-don`);
  await page.locator('.dish-card').first().waitFor();
  await page.getByRole('combobox', { name: 'Danh mục', exact: true }).selectOption('mon-au');
  await page.waitForFunction(() => document.querySelector('.menu-count')?.textContent === '5 món trong thực đơn');
  await page.getByRole('searchbox').fill('Pasta');
  await page.getByRole('button', { name: 'Tìm món', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.menu-count')?.textContent === '2 món trong thực đơn');
  await page.getByRole('combobox', { name: 'Sắp xếp', exact: true }).selectOption('price_desc');
  await page.waitForFunction(() => document.querySelector('.dish-card h2')?.textContent === 'Pasta tôm sốt cà chua');
  await page.getByRole('combobox', { name: 'Sắp xếp', exact: true }).selectOption('price_asc');
  await page.waitForFunction(() => document.querySelector('.dish-card h2')?.textContent === 'Pasta sốt kem nấm');
  pass('Search/category/ascending and descending price use live SQL catalog');

  await page.goto(`${base}/thuc-don`);
  await page.locator('.dish-card').first().waitFor();
  const seen = new Set(await page.locator('.dish-image-link').evaluateAll(links => links.map(link => link.getAttribute('href'))));
  for (const expected of [2, 3]) {
    await page.getByRole('button', { name: 'Trang sau', exact: true }).click();
    await page.waitForFunction(n => document.querySelector('.menu-pagination span')?.textContent === `Trang ${n} / 3`, expected);
    await photoCheck('.dish-card img');
    for (const href of await page.locator('.dish-image-link').evaluateAll(links => links.map(link => link.getAttribute('href')))) seen.add(href);
  }
  assert.equal(seen.size, 30);
  pass('Pagination displays all 30 distinct SQL dishes with decoded photographs');

  await page.locator('.dish-image-link').first().click();
  await page.locator('.dish-detail').waitFor();
  await page.getByRole('button', { name: 'Thêm vào giỏ', exact: true }).click();
  assert.ok(await page.locator('.cart-add').getByText(/Đã thêm vào giỏ/).isVisible());
  const cart = await page.evaluate(() => JSON.parse(sessionStorage.getItem('md.cart.guest') ?? '[]'));
  assert.equal(cart.length, 1); assert.equal(cart[0].quantity, 1);
  await page.locator('.dish-detail .cart-add').getByRole('link', { name: 'Xem giỏ hàng' }).click();
  await page.waitForURL(url => url.pathname === '/dang-nhap');
  pass('Photo/detail navigation and guest add-to-cart preserve the login guard');

  // Negative UI asset test only; the catalog API is never mocked.
  const broken = first.slug;
  await page.route(`**/images/demo-images/${broken}-*.webp`, route => route.abort());
  await page.goto(`${base}/thuc-don/${broken}`);
  await page.getByRole('img', { name: `Ảnh ${first.name} chưa sẵn sàng` }).waitFor();
  assert.equal(await page.locator('.dish-detail img').count(), 0);
  assert.ok(await page.locator('.menu-photo').evaluate(element => element.getBoundingClientRect().height > 100));
  pass('Broken photo keeps accessible fallback, layout and ordering actions');
  assert.ok(await page.getByRole('button', { name: 'Thêm vào giỏ', exact: true }).isEnabled());
  assert.deepEqual(errors, []);
  pass('No browser runtime errors');
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, screenshots: screenshots.length }));
} catch (error) {
  checks.push({ name: error.message, status: 'FAIL' }); process.exitCode = 1;
  console.error(JSON.stringify({ status: 'FAIL', message: error.message }));
} finally {
  await writeFile(`${output}/browser-report.json`, JSON.stringify({ date: new Date().toISOString(), source: 'Local Chrome / React -> Axios -> running Express -> SQL Server; no auth or financial writes', checks, screenshots, runtimeErrors: errors }, null, 2) + '\n');
  await browser.close();
}
