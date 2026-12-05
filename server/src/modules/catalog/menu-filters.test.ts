import { describe, expect, it } from 'vitest';
import { menuQuerySchema } from './catalog.validators.js';

describe('advanced public menu query validation', () => {
  it('accepts combined filters, zero price, 18-digit exact bounds and false availability', () => {
    const result = menuQuerySchema.parse({ q: '  bò  ', categorySlug: 'mon-chinh', cuisineType: 'ASIAN', isAvailable: 'false', minPrice: '0', maxPrice: '999999999999999999', page: '2', pageSize: '12', sort: 'price_desc' });
    expect(result).toMatchObject({ q: 'bò', isAvailable: false, minPrice: '0', maxPrice: '999999999999999999', page: 2 });
  });
  it.each([{ minPrice: 'abc', maxPrice: '1' }, { minPrice: '1.2', maxPrice: '2' }, { minPrice: '-1', maxPrice: '2' }, { minPrice: '001' }, { maxPrice: '1000000000000000000' }, { minPrice: '2', maxPrice: '1' }, { minPrice: '1e2' }, { isAvailable: '0' }, { isAvailable: true }, { cuisineType: 'ADMIN' }, { page: '0' }, { pageSize: '101' }, { q: 'x'.repeat(101) }, { sort: 'price;DROP TABLE MenuItems' }, { categorySlug: '<script>' }, { isAvailable: ['true', 'false'] }, { role: 'ADMIN' }])('rejects invalid input without throwing outside Zod %#', raw => {
    expect(menuQuerySchema.safeParse(raw).success).toBe(false);
  });
});
