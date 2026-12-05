import { describe, expect, it } from 'vitest';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { normalizeMenuImage, MAX_IMAGE_BYTES } from './catalog.images.js';
import { categoryCreateSchema, itemCreateSchema, imageCreateSchema } from './catalog.admin.validators.js';

function png() { const p = new PNG({ width: 8, height: 6 }); p.data.fill(180); return PNG.sync.write(p); }
describe('catalog input/upload security (logic, no SQL fixture claims)', () => {
  it('decodes and re-encodes PNG as a fresh bounded image', () => { const r = normalizeMenuImage(png(), 'image/png'); expect(r.width).toBe(8); expect(r.height).toBe(6); expect(PNG.sync.read(r.buffer).width).toBe(8); expect(r.mimeType).toBe('image/png'); });
  it('re-encodes JPEG and removes appended metadata/payload', () => { const input = jpeg.encode({ width: 8, height: 6, data: Buffer.alloc(8 * 6 * 4, 255) }, 80).data; const r = normalizeMenuImage(Buffer.concat([input, Buffer.from('<script>payload</script>')]), 'image/jpeg'); expect(r.buffer.includes(Buffer.from('<script>'))).toBe(false); expect(PNG.sync.read(r.buffer).height).toBe(6); });
  it.each([['image/svg+xml', '<svg onload="alert(1)"/>'], ['image/png', '<script>not an image</script>'], ['image/jpeg', 'MZfake.exe']])('rejects forged content %s', (mime, value) => { expect(() => normalizeMenuImage(Buffer.from(value), mime)).toThrow(); });
  it('rejects MIME spoofing and PNG polyglots', () => { expect(() => normalizeMenuImage(png(), 'image/jpeg')).toThrow(); expect(() => normalizeMenuImage(Buffer.concat([png(), Buffer.from('trailing')]), 'image/png')).toThrow(); });
  it('rejects excess bytes and oversized PNG headers before decoding', () => { expect(() => normalizeMenuImage(Buffer.alloc(MAX_IMAGE_BYTES + 1), 'image/png')).toThrow(); const p = png(); p.writeUInt32BE(100000, 16); expect(() => normalizeMenuImage(p, 'image/png')).toThrow(); });
  it('rejects a corrupt CRC', () => { const p = png(); p[p.length - 1] = p[p.length - 1]! ^ 255; expect(() => normalizeMenuImage(p, 'image/png')).toThrow(); });
  const item = { name: 'Bò nướng', slug: 'bo-nuong', description: 'Bò nướng sốt vang', categoryId: '723936b4-febd-4da4-841e-8c3c3e21f540', price: '180000', cuisineType: 'EUROPEAN' };
  it('validates exact Decimal(18,0) strings and never rounds through Number', () => { expect(itemCreateSchema.parse({ ...item, price: '999999999999999999' }).price).toBe('999999999999999999'); });
  it.each(['-1', '1.5', '01', '1000000000000000000', 'NaN'])('rejects invalid price %s', price => { expect(itemCreateSchema.safeParse({ ...item, price }).success).toBe(false); });
  it('rejects privileged/unknown fields and XSS-shaped metadata', () => { expect(itemCreateSchema.safeParse({ ...item, role: 'ADMIN' }).success).toBe(false); expect(categoryCreateSchema.safeParse({ name: '<script>x</script>', slug: 'bad' }).success).toBe(false); expect(imageCreateSchema.safeParse({ assetId: item.categoryId, version: 1, sortOrder: 0, isPrimary: true, url: 'file:///secret' }).success).toBe(false); });
});
