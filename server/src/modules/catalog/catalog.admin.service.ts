import { randomUUID } from 'node:crypto';
import { exactPrices, writeExactPrice } from './catalog.money.js';
import { env } from '../../config/env.js';
import { getPrismaClient } from '../../config/prisma.js';
import { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../middlewares/error-handler.js';
import { databaseUnavailableError } from '../../services/database-error.js';
import { acquireAuthLocks } from '../auth/auth.repository.js';
import type { AuthDatabase } from '../auth/auth.types.js';
import { categoryQuerySchema } from './catalog.validators.js';
import { adminMenuQuerySchema, categoryCreateSchema, categoryUpdateSchema, imageCreateSchema, imageUpdateSchema, itemCreateSchema, itemUpdateSchema, versionSchema } from './catalog.admin.validators.js';

export async function catalogTransaction<T>(db: AuthDatabase, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await db.$transaction(work, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 20000 }); }
    catch (error) {
      if (error instanceof AppError) throw error;
      const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : '';
      if (code === 'P2002') throw new AppError(409, 'CATALOG_DUPLICATE', 'Slug hoặc thứ tự ảnh đã được sử dụng. Vui lòng chọn giá trị khác.');
      if (code === 'P2003') throw new AppError(409, 'CATALOG_RELATED', 'Dữ liệu đang được tham chiếu. Vui lòng tải lại và thử lại.');
      if (code === 'P2034' && attempt < 2) continue;
      throw databaseUnavailableError(error);
    }
  }
}
export function createCatalogAdminService(options: { db?: AuthDatabase } = {}) {
  if (options.db && env.NODE_ENV !== 'test') throw new Error('Catalog test database injection requires NODE_ENV=test.');
  const database = () => options.db ?? getPrismaClient();
  const notFound = () => new AppError(404, 'CATALOG_NOT_FOUND', 'Không tìm thấy dữ liệu thực đơn.');
  const stale = () => new AppError(409, 'CATALOG_STALE', 'Dữ liệu đã thay đổi. Tải lại trước khi lưu.');
  async function audit(tx: Prisma.TransactionClient, actorId: string, entityId: string, action: string) { await tx.auditLog.create({ data: { actorId, action: `CATALOG.${action}`, entityType: 'Catalog', entityId, correlationId: randomUUID() } }); }
  async function lockItem(tx: Prisma.TransactionClient, id: string, version: number) {
    await acquireAuthLocks(tx, [`catalog:item:${id}`]);
    const item = await tx.menuItem.findFirst({ where: { id, deletedAt: null } });
    if (!item) throw notFound(); if (item.version !== version) throw stale(); return item;
  }
  async function syncPrimary(tx: Prisma.TransactionClient, id: string, actorId: string) {
    const primary = await tx.menuItemImage.findFirst({ where: { menuItemId: id, isPrimary: true } });
    await tx.menuItem.update({ where: { id }, data: { imageUrl: primary?.url ?? null, version: { increment: 1 } } });
    await audit(tx, actorId, id, 'IMAGE_UPDATE');
  }
  const itemInclude = { category: { select: { id: true, name: true, slug: true } }, images: { orderBy: [{ sortOrder: 'asc' as const }, { id: 'asc' as const }] } };
  const itemDto = (row: Prisma.MenuItemGetPayload<{ include: typeof itemInclude }>, price: string) => ({ ...row, price });
  return {
    async categories(raw: unknown) { const q = categoryQuerySchema.parse(raw); return catalogTransaction(database(), async tx => { const where = { deletedAt: null, ...(q.q ? { name: { contains: q.q } } : {}) }; return { data: await tx.category.findMany({ where, skip: (q.page - 1) * q.pageSize, take: q.pageSize, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] }), total: await tx.category.count({ where }), page: q.page, pageSize: q.pageSize }; }); },
    async items(raw: unknown) { const q = adminMenuQuerySchema.parse(raw); return catalogTransaction(database(), async tx => { const where: Prisma.MenuItemWhereInput = { deletedAt: null, ...(q.q ? { name: { contains: q.q } } : {}), ...(q.categoryId ? { categoryId: q.categoryId } : {}) }; const orderBy: Prisma.MenuItemOrderByWithRelationInput[] = q.sort === 'price_asc' ? [{ price: 'asc' }, { id: 'asc' }] : q.sort === 'price_desc' ? [{ price: 'desc' }, { id: 'asc' }] : [{ name: 'asc' }, { id: 'asc' }]; const rows = await tx.menuItem.findMany({ where, include: itemInclude, skip: (q.page - 1) * q.pageSize, take: q.pageSize, orderBy }); const prices = await exactPrices(tx, rows.map(row => row.id)); return { data: rows.map(row => itemDto(row, prices.get(row.id.toLowerCase())!)), total: await tx.menuItem.count({ where }), page: q.page, pageSize: q.pageSize }; }); },
    async createCategory(raw: unknown, actorId: string) { const input = categoryCreateSchema.parse(raw); return catalogTransaction(database(), async tx => { const row = await tx.category.create({ data: input }); await audit(tx, actorId, row.id, 'CATEGORY_CREATE'); return row; }); },
    async updateCategory(id: string, raw: unknown, actorId: string) { const { version, ...input } = categoryUpdateSchema.parse(raw); return catalogTransaction(database(), async tx => { await acquireAuthLocks(tx, [`catalog:category:${id}`]); const row = await tx.category.findFirst({ where: { id, deletedAt: null } }); if (!row) throw notFound(); const updated = await tx.category.updateMany({ where: { id, version, deletedAt: null }, data: { ...input, version: { increment: 1 } } }); if (!updated.count) throw stale(); await audit(tx, actorId, id, 'CATEGORY_UPDATE'); return tx.category.findUniqueOrThrow({ where: { id } }); }); },
    async deleteCategory(id: string, raw: unknown, actorId: string) { const { version } = versionSchema.parse(raw); return catalogTransaction(database(), async tx => { await acquireAuthLocks(tx, [`catalog:category:${id}`]); const row = await tx.category.findFirst({ where: { id, deletedAt: null } }); if (!row) throw notFound(); if (await tx.menuItem.count({ where: { categoryId: id, deletedAt: null } })) throw new AppError(409, 'CATEGORY_NOT_EMPTY', 'Chuyển hoặc lưu trữ các món trong danh mục trước khi xóa.'); if (!(await tx.category.updateMany({ where: { id, version, deletedAt: null }, data: { deletedAt: new Date(), isActive: false, version: { increment: 1 } } })).count) throw stale(); await audit(tx, actorId, id, 'CATEGORY_DELETE'); }); },
    async createItem(raw: unknown, actorId: string) { const input = itemCreateSchema.parse(raw); return catalogTransaction(database(), async tx => { await acquireAuthLocks(tx, [`catalog:category:${input.categoryId}`]); if (!await tx.category.findFirst({ where: { id: input.categoryId, deletedAt: null } })) throw new AppError(400, 'CATEGORY_INVALID', 'Danh mục không hợp lệ.'); const row = await tx.menuItem.create({ data: { ...input, price: new Prisma.Decimal(0) }, include: itemInclude }); await writeExactPrice(tx, row.id, input.price); await audit(tx, actorId, row.id, 'ITEM_CREATE'); return itemDto(row, input.price); }); },
    async updateItem(id: string, raw: unknown, actorId: string) { const { version, ...input } = itemUpdateSchema.parse(raw); return catalogTransaction(database(), async tx => { await lockItem(tx, id, version); await acquireAuthLocks(tx, [`catalog:category:${input.categoryId}`]); if (!await tx.category.findFirst({ where: { id: input.categoryId, deletedAt: null } })) throw new AppError(400, 'CATEGORY_INVALID', 'Danh mục không hợp lệ.'); const changed = await tx.menuItem.updateMany({ where: { id, version, deletedAt: null }, data: { ...input, price: new Prisma.Decimal(0), version: { increment: 1 } } }); if (!changed.count) throw stale(); await writeExactPrice(tx, id, input.price); await audit(tx, actorId, id, 'ITEM_UPDATE'); return itemDto(await tx.menuItem.findUniqueOrThrow({ where: { id }, include: itemInclude }), input.price); }); },
    async deleteItem(id: string, raw: unknown, actorId: string) { const { version } = versionSchema.parse(raw); return catalogTransaction(database(), async tx => { await lockItem(tx, id, version); await tx.menuItem.update({ where: { id }, data: { deletedAt: new Date(), isAvailable: false, version: { increment: 1 } } }); await audit(tx, actorId, id, 'ITEM_DELETE'); }); },
    async addImage(id: string, raw: unknown, actorId: string) { const input = imageCreateSchema.parse(raw); return catalogTransaction(database(), async tx => { await lockItem(tx, id, input.version); if (await tx.menuItemImage.count({ where: { menuItemId: id } }) >= 20) throw new AppError(409, 'IMAGE_LIMIT', 'Mỗi món tối đa 20 ảnh.'); const asset = await tx.uploadAsset.findFirst({ where: { id: input.assetId, status: 'READY', isPrivate: false, mimeType: 'image/png' } }); if (!asset?.publicPath) throw new AppError(400, 'IMAGE_ASSET_INVALID', 'Ảnh tải lên chưa sẵn sàng.'); const primary = input.isPrimary || !(await tx.menuItemImage.count({ where: { menuItemId: id } })); if (primary) await tx.menuItemImage.updateMany({ where: { menuItemId: id, isPrimary: true }, data: { isPrimary: false } }); const row = await tx.menuItemImage.create({ data: { menuItemId: id, url: asset.publicPath, altText: input.altText, sortOrder: input.sortOrder, isPrimary: Boolean(primary) } }); await syncPrimary(tx, id, actorId); return row; }); },
    async updateImage(id: string, imageId: string, raw: unknown, actorId: string) { const input = imageUpdateSchema.parse(raw); return catalogTransaction(database(), async tx => { await lockItem(tx, id, input.version); const image = await tx.menuItemImage.findFirst({ where: { id: imageId, menuItemId: id } }); if (!image) throw notFound(); if (image.isPrimary && !input.isPrimary) throw new AppError(400, 'PRIMARY_IMAGE_REQUIRED', 'Chọn ảnh khác làm ảnh chính trước.'); if (input.isPrimary) await tx.menuItemImage.updateMany({ where: { menuItemId: id, isPrimary: true }, data: { isPrimary: false } }); const row = await tx.menuItemImage.update({ where: { id: imageId }, data: { altText: input.altText, sortOrder: input.sortOrder, isPrimary: input.isPrimary } }); await syncPrimary(tx, id, actorId); return row; }); },
    async deleteImage(id: string, imageId: string, raw: unknown, actorId: string) { const { version } = versionSchema.parse(raw); return catalogTransaction(database(), async tx => { await lockItem(tx, id, version); const image = await tx.menuItemImage.findFirst({ where: { id: imageId, menuItemId: id } }); if (!image) throw notFound(); await tx.menuItemImage.delete({ where: { id: imageId } }); if (image.isPrimary) { const next = await tx.menuItemImage.findFirst({ where: { menuItemId: id }, orderBy: { sortOrder: 'asc' } }); if (next) await tx.menuItemImage.update({ where: { id: next.id }, data: { isPrimary: true } }); } await syncPrimary(tx, id, actorId); }); },
  };
}
export type CatalogAdminService = ReturnType<typeof createCatalogAdminService>;
