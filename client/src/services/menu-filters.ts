import { z } from 'zod';
import type { MenuFilters } from './catalog';

export const cuisineLabels = { ASIAN: 'Ẩm thực Á', EUROPEAN: 'Ẩm thực Âu', FUSION: 'Giao thoa Á–Âu', OTHER: 'Ẩm thực khác' };
const price = z.string().regex(/^(0|[1-9]\d{0,17})$/, 'Giá là số nguyên không âm, tối đa 18 chữ số, không dấu phân cách.');
export const priceRange = z.object({ minPrice: price.optional(), maxPrice: price.optional() }).superRefine((range, ctx) => {
  if (range.minPrice !== undefined && range.maxPrice !== undefined && price.safeParse(range.minPrice).success && price.safeParse(range.maxPrice).success && BigInt(range.minPrice) > BigInt(range.maxPrice)) ctx.addIssue({ code: 'custom', path: ['maxPrice'], message: 'Giá tối đa phải lớn hơn hoặc bằng giá tối thiểu.' });
});
const fields = {
  q: z.string().trim().max(100, 'Tên tìm kiếm tối đa 100 ký tự.').transform(v => v || undefined).optional(),
  category: z.string().min(1).max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  sort: z.enum(['featured', 'name_asc', 'price_asc', 'price_desc']).default('featured'),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  cuisineType: z.enum(['ASIAN', 'EUROPEAN', 'FUSION', 'OTHER']).optional(),
  isAvailable: z.enum(['true', 'false']).optional(),
};
const schema = z.object(fields).and(priceRange);
const keys = [...Object.keys(fields), 'minPrice', 'maxPrice'];
export function readMenuFilters(params: URLSearchParams): { filters: MenuFilters; error: null } | { filters: null; error: string } {
  if (keys.some(key => params.getAll(key).length > 1)) return { filters: null, error: 'Mỗi tham số lọc chỉ được xuất hiện một lần trong liên kết.' };
  const values = Object.fromEntries(keys.filter(key => params.has(key)).map(key => [key, params.get(key)!]));
  const parsed = schema.safeParse(values);
  if (!parsed.success) return { filters: null, error: parsed.error.issues.find(i => i.path[0] === 'minPrice' || i.path[0] === 'maxPrice' || i.path[0] === 'q')?.message ?? 'Bộ lọc trong liên kết không hợp lệ. Hãy chọn lại hoặc xóa bộ lọc.' };
  const { category, ...rest } = parsed.data;
  return { filters: { ...rest, ...(category ? { categorySlug: category } : {}), pageSize: 12 }, error: null };
}
