import { z } from 'zod';

const pagination = {
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};
const queryText = z.string().trim().min(1).max(100).optional();
const slug = z.string().min(1).max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const money = z.string().regex(/^(0|[1-9]\d{0,17})$/);

export const categoryQuerySchema = z.strictObject({ ...pagination, q: queryText });
export const diningAreaQuerySchema = z.strictObject({ ...pagination, q: queryText });
export const restaurantTableQuerySchema = z.strictObject({
  ...pagination,
  q: queryText,
  areaId: z.uuid().optional(),
  minCapacity: z.coerce.number().int().min(1).max(100).optional(),
});
export const menuQuerySchema = z.strictObject({
  ...pagination,
  q: queryText,
  categoryId: z.uuid().optional(),
  categorySlug: slug.optional(),
  cuisineType: z.enum(['ASIAN', 'EUROPEAN', 'FUSION', 'OTHER']).optional(),
  minPrice: money.optional(),
  maxPrice: money.optional(),
  isAvailable: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  sort: z.enum(['featured', 'name_asc', 'price_asc', 'price_desc']).default('featured'),
}).superRefine((query, ctx) => {
  if (query.minPrice !== undefined && query.maxPrice !== undefined && money.safeParse(query.minPrice).success && money.safeParse(query.maxPrice).success && BigInt(query.minPrice) > BigInt(query.maxPrice)) {
    ctx.addIssue({ code: 'custom', path: ['maxPrice'], message: 'Giá tối đa phải lớn hơn hoặc bằng giá tối thiểu.' });
  }
});
export const menuSlugSchema = z.strictObject({ slug });

export type CategoryQuery = z.infer<typeof categoryQuerySchema>;
export type MenuQuery = z.infer<typeof menuQuerySchema>;
export type DiningAreaQuery = z.infer<typeof diningAreaQuerySchema>;
export type RestaurantTableQuery = z.infer<typeof restaurantTableQuerySchema>;
