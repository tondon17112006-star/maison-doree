import { z } from 'zod';
import { apiClient, API_URL } from './api';
import { authenticatedApi, csrfHeaders } from './session';

export const categorySchema = z.object({ id: z.uuid(), slug: z.string(), name: z.string(), description: z.string().nullable(), sortOrder: z.number(), isActive: z.boolean().optional(), version: z.number().optional() });
const imageSchema = z.object({ id: z.uuid(), url: z.string(), altText: z.string().nullable(), sortOrder: z.number(), isPrimary: z.boolean() });
export const menuItemSchema = z.object({ id: z.uuid(), categoryId: z.uuid(), slug: z.string(), name: z.string(), description: z.string(), ingredients: z.string().nullable(), allergens: z.string().nullable().optional(), preparationMinutes: z.number().nullable().optional(), cuisineType: z.enum(['ASIAN', 'EUROPEAN', 'FUSION', 'OTHER']), price: z.string().regex(/^\d{1,18}$/), imageUrl: z.string().nullable(), isAvailable: z.boolean(), isFeatured: z.boolean(), isDemo: z.boolean(), category: z.object({ id: z.uuid(), name: z.string(), slug: z.string() }), images: z.array(imageSchema).optional(), version: z.number().optional() });
const metadata = z.object({ page: z.number(), pageSize: z.number(), total: z.number(), totalPages: z.number() });
export type Category = z.infer<typeof categorySchema>;
export type MenuItem = z.infer<typeof menuItemSchema>;
export interface MenuFilters { q?: string; categorySlug?: string; categoryId?: string; cuisineType?: 'ASIAN' | 'EUROPEAN' | 'FUSION' | 'OTHER'; minPrice?: string; maxPrice?: string; isAvailable?: 'true' | 'false'; sort?: string; page: number; pageSize: number }
export async function getCategories(signal?: AbortSignal) { const all: Category[] = []; for (let page = 1; ; page++) { const body = z.object({ data: z.array(categorySchema), meta: metadata }).parse((await apiClient.get('/categories', { params: { page, pageSize: 100 }, ...(signal ? { signal } : {}) })).data); all.push(...body.data); if (all.length >= body.meta.total || !body.data.length) return all; } }
export async function getMenu(filters: MenuFilters, signal?: AbortSignal) { return z.object({ data: z.array(menuItemSchema), meta: metadata }).parse((await apiClient.get('/menu-items', { params: filters, ...(signal ? { signal } : {}) })).data); }
export async function getMenuItem(slug: string, signal?: AbortSignal) { return z.object({ data: menuItemSchema.extend({ images: z.array(imageSchema) }) }).parse((await apiClient.get(`/menu-items/${encodeURIComponent(slug)}`, signal ? { signal } : {})).data).data; }
export const formatVnd = (value: string) => `${new Intl.NumberFormat('vi-VN').format(BigInt(value))} ₫`;
export function menuImageUrl(value: string | null | undefined) { if (!value) return ''; if (value.startsWith('/images/') && !/[\\\p{Cc}]/u.test(value)) return value; try { const url = new URL(value, API_URL); return ['http:', 'https:'].includes(url.protocol) ? url.href : ''; } catch { return ''; } }
export const slugify = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 120).replace(/-$/, '');
const adminItemSchema = menuItemSchema.extend({ version: z.number().int().positive(), images: z.array(imageSchema) });
const adminCategorySchema = categorySchema.extend({ version: z.number().int().positive(), isActive: z.boolean() });
export type AdminItem = z.infer<typeof adminItemSchema>;
export type AdminCategory = z.infer<typeof adminCategorySchema>;
const common = { slug: z.string().min(1).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug cần chữ thường không dấu, số và gạch ngang.'), name: z.string().trim().min(2, 'Tên cần ít nhất 2 ký tự.').max(150) };
export const categoryEditorSchema = z.object({ ...common, description: z.string().trim().max(1000).nullable(), sortOrder: z.number().int().min(0).max(100000), isActive: z.boolean() });
export const itemEditorSchema = z.object({ ...common, name: z.string().trim().min(2, 'Tên cần ít nhất 2 ký tự.').max(200), categoryId: z.uuid('Chọn danh mục.'), description: z.string().trim().min(2, 'Nhập mô tả món.').max(2000), price: z.string().regex(/^(0|[1-9]\d{0,17})$/, 'Giá VND là số nguyên không âm, tối đa 18 chữ số.'), cuisineType: z.enum(['ASIAN', 'EUROPEAN', 'FUSION', 'OTHER']), ingredients: z.string().max(2000).nullable(), allergens: z.string().max(1000).nullable(), preparationMinutes: z.number().int().min(0).max(1440).nullable(), isAvailable: z.boolean(), isFeatured: z.boolean() });
export type ItemInput = z.infer<typeof itemEditorSchema>;
export type CategoryInput = z.infer<typeof categoryEditorSchema>;
async function mutate(method: 'post' | 'patch' | 'delete', path: string, data: unknown) { return authenticatedApi.request({ method, url: `/admin/catalog${path}`, data, headers: await csrfHeaders() }); }
export const adminCatalog = {
  async categories() { const all: AdminCategory[] = []; let page = 1; for (;;) { const body = z.object({ data: z.object({ data: z.array(adminCategorySchema), total: z.number() }) }).parse((await authenticatedApi.get('/admin/catalog/categories', { params: { page, pageSize: 100 } })).data).data; all.push(...body.data); if (all.length >= body.total || !body.data.length) return all; page++; } },
  async items(filters: MenuFilters) { return z.object({ data: z.object({ data: z.array(adminItemSchema), total: z.number(), page: z.number(), pageSize: z.number() }) }).parse((await authenticatedApi.get('/admin/catalog/menu-items', { params: filters })).data).data; },
  async saveCategory(input: CategoryInput, item?: AdminCategory) { return z.object({ data: adminCategorySchema }).parse((await mutate(item ? 'patch' : 'post', item ? `/categories/${item.id}` : '/categories', { ...input, ...(item ? { version: item.version } : {}) })).data).data; },
  async deleteCategory(item: AdminCategory) { await mutate('delete', `/categories/${item.id}`, { version: item.version }); },
  async saveItem(input: ItemInput, item?: AdminItem) { return z.object({ data: adminItemSchema }).parse((await mutate(item ? 'patch' : 'post', item ? `/menu-items/${item.id}` : '/menu-items', { ...input, ...(item ? { version: item.version } : {}) })).data).data; },
  async deleteItem(item: AdminItem) { await mutate('delete', `/menu-items/${item.id}`, { version: item.version }); },
  async upload(file: File) { if (file.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png'].includes(file.type)) throw new Error('Chọn JPEG/PNG tối đa 5 MB.'); return z.object({ data: z.object({ id: z.uuid(), publicPath: z.string() }) }).parse((await authenticatedApi.post('/admin/catalog/uploads', file, { headers: { ...await csrfHeaders(), 'Content-Type': file.type } })).data).data; },
  async addImage(item: AdminItem, assetId: string) { await mutate('post', `/menu-items/${item.id}/images`, { assetId, version: item.version, altText: item.name, sortOrder: Math.max(-1, ...item.images.map(i => i.sortOrder)) + 1, isPrimary: !item.images.length }); },
  async saveImage(item: AdminItem, image: z.infer<typeof imageSchema>, input: { altText: string; sortOrder: number; isPrimary: boolean }) { await mutate('patch', `/menu-items/${item.id}/images/${image.id}`, { ...input, version: item.version }); },
  async deleteImage(item: AdminItem, imageId: string) { await mutate('delete', `/menu-items/${item.id}/images/${imageId}`, { version: item.version }); },
};
