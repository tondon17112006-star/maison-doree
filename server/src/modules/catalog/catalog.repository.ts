import { getPrismaClient } from '../../config/prisma.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { CatalogRepository, MenuItemDto } from './catalog.types.js';
import type { CategoryQuery, DiningAreaQuery, MenuQuery, RestaurantTableQuery } from './catalog.validators.js';
import { exactPrices } from './catalog.money.js';

const categorySelect = { id: true, slug: true, name: true, description: true, sortOrder: true, isDemo: true } as const;
const areaSelect = { id: true, code: true, name: true, description: true, sortOrder: true, isDemo: true } as const;
const itemSelect = {
  id: true, categoryId: true, slug: true, name: true, description: true, ingredients: true,
  cuisineType: true, price: true, allergens: true, preparationMinutes: true, imageUrl: true, isAvailable: true, isFeatured: true, isDemo: true,
  category: { select: { id: true, slug: true, name: true } },
} as const;

const visibleItem: Prisma.MenuItemWhereInput = {
  deletedAt: null,
  category: { isActive: true, deletedAt: null },
};

function menuDto(item: Prisma.MenuItemGetPayload<{ select: typeof itemSelect }>, price: string): MenuItemDto {
  return { ...item, price };
}

function skip(query: { page: number; pageSize: number }): number {
  return (query.page - 1) * query.pageSize;
}

export function createPrismaCatalogRepository(getDatabase: typeof getPrismaClient = getPrismaClient): CatalogRepository { return {
  async categories(query: CategoryQuery) {
    const db = getDatabase();
    const where: Prisma.CategoryWhereInput = {
      isActive: true, deletedAt: null,
      ...(query.q ? { name: { contains: query.q } } : {}),
    };
    const [data, total] = await db.$transaction([
      db.category.findMany({ where, select: categorySelect, skip: skip(query), take: query.pageSize, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }] }),
      db.category.count({ where }),
    ]);
    return { data, total };
  },

  async menuItems(query: MenuQuery) {
    const db = getDatabase();
    const priceRows = query.minPrice || query.maxPrice ? await db.$queryRaw<Array<{ id: string }>>`SELECT id FROM dbo.MenuItems WHERE price>=CAST(${query.minPrice ?? '0'} AS decimal(18,0)) AND price<=CAST(${query.maxPrice ?? '999999999999999999'} AS decimal(18,0))` : undefined;
    const where: Prisma.MenuItemWhereInput = {
      ...visibleItem,
      ...(query.q ? { name: { contains: query.q } } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      category: { isActive: true, deletedAt: null, ...(query.categorySlug ? { slug: query.categorySlug } : {}) },
      ...(query.cuisineType ? { cuisineType: query.cuisineType } : {}),
      ...(query.isAvailable === undefined ? {} : { isAvailable: query.isAvailable }),
      ...(priceRows ? { id: { in: priceRows.map(row => row.id) } } : {}),
    };
    const orderBy: Prisma.MenuItemOrderByWithRelationInput[] = query.sort === 'price_asc'
      ? [{ price: 'asc' }, { name: 'asc' }, { id: 'asc' }]
      : query.sort === 'price_desc'
        ? [{ price: 'desc' }, { name: 'asc' }, { id: 'asc' }]
        : query.sort === 'name_asc'
          ? [{ name: 'asc' }, { id: 'asc' }]
          : [{ isFeatured: 'desc' }, { name: 'asc' }, { id: 'asc' }];
    const [items, total] = await db.$transaction([
      db.menuItem.findMany({ where, select: itemSelect, skip: skip(query), take: query.pageSize, orderBy }),
      db.menuItem.count({ where }),
    ]);
    const prices = await exactPrices(db, items.map(item => item.id));
    return { data: items.map(item => menuDto(item, prices.get(item.id.toLowerCase())!)), total };
  },

  async menuItemBySlug(slug: string) {
    const db = getDatabase();
    const item = await db.menuItem.findFirst({
      where: { ...visibleItem, slug },
      select: {
        ...itemSelect,
        images: { select: { id: true, url: true, altText: true, sortOrder: true, isPrimary: true }, orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }, { id: 'asc' }], take: 20 },
      },
    });
    if (!item) return null;
    const prices = await exactPrices(db, [item.id]);
    return { ...menuDto(item, prices.get(item.id.toLowerCase())!), images: item.images };
  },

  async diningAreas(query: DiningAreaQuery) {
    const db = getDatabase();
    const where: Prisma.DiningAreaWhereInput = {
      isActive: true, deletedAt: null,
      ...(query.q ? { name: { contains: query.q } } : {}),
    };
    const [data, total] = await db.$transaction([
      db.diningArea.findMany({ where, select: areaSelect, skip: skip(query), take: query.pageSize, orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }, { id: 'asc' }] }),
      db.diningArea.count({ where }),
    ]);
    return { data, total };
  },

  async restaurantTables(query: RestaurantTableQuery) {
    const db = getDatabase();
    const where: Prisma.RestaurantTableWhereInput = {
      deletedAt: null, status: 'ACTIVE', area: { isActive: true, deletedAt: null },
      ...(query.q ? { code: { contains: query.q } } : {}),
      ...(query.areaId ? { areaId: query.areaId } : {}),
      ...(query.minCapacity ? { capacity: { gte: query.minCapacity } } : {}),
    };
    const [data, total] = await db.$transaction([
      db.restaurantTable.findMany({
        where, skip: skip(query), take: query.pageSize,
        select: { id: true, code: true, capacity: true, minPartySize: true, status: true, isDemo: true, area: { select: { id: true, code: true, name: true } } },
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
      }),
      db.restaurantTable.count({ where }),
    ]);
    return { data, total };
  },
}; }
export const prismaCatalogRepository = createPrismaCatalogRepository();
