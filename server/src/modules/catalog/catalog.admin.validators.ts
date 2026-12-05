import { z } from 'zod';
import { menuQuerySchema } from './catalog.validators.js';
export const adminMenuQuerySchema = z.strictObject({ page: menuQuerySchema.shape.page, pageSize: menuQuerySchema.shape.pageSize, q: menuQuerySchema.shape.q, categoryId: menuQuerySchema.shape.categoryId, sort: menuQuerySchema.shape.sort });
const text = (max: number) => z.string().trim().max(max).refine(value => !/[<>]/u.test(value) && [...value].every(char => !/\p{Cc}/u.test(char) || ['\n', '\r', '\t'].includes(char)), 'Nội dung chứa ký tự chưa hợp lệ.');
const slug = z.string().min(1).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug chỉ gồm chữ thường không dấu, số và dấu gạch ngang.');
export const versionSchema = z.strictObject({ version: z.number().int().positive() });
export const categoryCreateSchema = z.strictObject({ slug, name: text(150).min(2), description: text(1000).nullable().default(null), sortOrder: z.number().int().min(0).max(100000).default(0), isActive: z.boolean().default(true) });
export const categoryUpdateSchema = categoryCreateSchema.extend({ version: versionSchema.shape.version });
export const itemCreateSchema = z.strictObject({
  categoryId: z.uuid(), slug, name: text(200).min(2), description: text(2000).min(2), ingredients: text(2000).nullable().default(null), allergens: text(1000).nullable().default(null),
  cuisineType: z.enum(['ASIAN', 'EUROPEAN', 'FUSION', 'OTHER']), price: z.string().regex(/^(0|[1-9]\d{0,17})$/, 'Giá VND phải là số nguyên không âm, tối đa 18 chữ số.'),
  isAvailable: z.boolean().default(true), isFeatured: z.boolean().default(false), preparationMinutes: z.number().int().min(0).max(1440).nullable().default(null),
});
export const itemUpdateSchema = itemCreateSchema.extend({ version: versionSchema.shape.version });
export const imageCreateSchema = z.strictObject({ assetId: z.uuid(), version: versionSchema.shape.version, altText: text(300).nullable().default(null), sortOrder: z.number().int().min(0).max(100000), isPrimary: z.boolean() });
export const imageUpdateSchema = imageCreateSchema.omit({ assetId: true });
export const idSchema = z.uuid();
