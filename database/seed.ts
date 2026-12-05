import { hash } from 'bcryptjs';
import { disconnectDatabase, getPrismaClient } from '../server/src/config/prisma.js';
import { env } from '../server/src/config/env.js';
import { Prisma } from '../server/src/generated/prisma/client.js';
import { demoAreas, demoCategories, demoHours, demoId, demoMenuItems, demoRoles, demoSettings, demoTables, demoUsers } from './seed-data.js';

class SeedError extends Error {
  constructor(readonly code: string, readonly missingVariables?: string[]) { super(code); }
}

function assertOwned(record: { id: string; isDemo: boolean } | null, id: string): void {
  if (record && (record.id !== id || !record.isDemo)) throw new SeedError('SEED_EXISTING_RECORD_CONFLICT');
}

async function runSeed() {
  if (env.NODE_ENV !== 'development' && env.NODE_ENV !== 'test') throw new SeedError('SEED_DEVELOPMENT_ONLY');
  if (env.DB_NAME !== 'MaisonDoreeDB') throw new SeedError('SEED_DATABASE_TARGET_MISMATCH');
  const missing = demoUsers.map((user) => user.passwordVariable).filter((key) => !process.env[key]?.trim());
  if (missing.length > 0) throw new SeedError('SEED_PASSWORDS_NOT_CONFIGURED', missing);
  for (const user of demoUsers) {
    const value = process.env[user.passwordVariable]!;
    if (value.length < 12 || Buffer.byteLength(value, 'utf8') > 72) throw new SeedError('SEED_PASSWORD_POLICY', [user.passwordVariable]);
  }
  const hashes = await Promise.all(demoUsers.map((user) => hash(process.env[user.passwordVariable]!, 12)));
  const db = getPrismaClient();
  const result = await db.$transaction(async (tx) => {
    const locks = await tx.$queryRaw<Array<{ lockResult: number }>>`
      DECLARE @lockResult int;
      EXEC @lockResult = sys.sp_getapplock @Resource = ${'MaisonDoree:Prompt02:DemoSeed'}, @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 10000;
      SELECT @lockResult AS lockResult;
    `;
    if ((locks[0]?.lockResult ?? -999) < 0) throw new SeedError('SEED_LOCK_UNAVAILABLE');

    for (const role of demoRoles) {
      const existing = await tx.role.findUnique({ where: { code: role.code } });
      if (!existing) await tx.role.create({ data: role });
    }
    for (const [index, user] of demoUsers.entries()) {
      const id = demoId('user', user.roleCode);
      assertOwned(await tx.user.findFirst({ where: { email: user.email } }), id);
      const existing = await tx.user.findUnique({ where: { id } });
      assertOwned(existing, id);
      if (existing && existing.roleCode !== user.roleCode) throw new SeedError('SEED_EXISTING_ACCOUNT_ROLE_CONFLICT');
      if (!existing) await tx.user.create({ data: { id, roleCode: user.roleCode, email: user.email, fullName: user.fullName, passwordHash: hashes[index]!, isDemo: true } });
    }
    for (const [index, category] of demoCategories.entries()) {
      const id = demoId('category', category.slug);
      assertOwned(await tx.category.findUnique({ where: { slug: category.slug } }), id);
      const existing = await tx.category.findUnique({ where: { id } });
      assertOwned(existing, id);
      if (!existing) await tx.category.create({ data: { id, ...category, description: 'Danh mục minh họa cho đồ án Maison Dorée — DEMO.', sortOrder: index + 1, isDemo: true } });
    }
    for (const [index, item] of demoMenuItems.entries()) {
      const id = demoId('menu-item', item.slug);
      const imageUrl = `/images/demo-images/${item.slug}-1280.webp`;
      assertOwned(await tx.menuItem.findUnique({ where: { slug: item.slug } }), id);
      const existing = await tx.menuItem.findUnique({ where: { id } });
      assertOwned(existing, id);
      if (!existing) await tx.menuItem.create({ data: {
        id, categoryId: demoId('category', item.categorySlug), name: item.name, slug: item.slug,
        description: item.description, ingredients: item.ingredients, cuisineType: item.cuisineType,
        price: new Prisma.Decimal(item.price), imageUrl, isAvailable: true, isFeatured: index % 5 === 0, isDemo: true,
      } });
      const image = await tx.menuItemImage.findFirst({ where: { menuItemId: id, sortOrder: 0 } });
      if (!image) await tx.menuItemImage.create({ data: { id: demoId('menu-image', item.slug), menuItemId: id, url: existing?.imageUrl ?? imageUrl, altText: `Ảnh minh họa DEMO cho ${item.name}`, sortOrder: 0, isPrimary: true } });
    }
    for (const area of demoAreas) {
      const id = demoId('area', area.code);
      assertOwned(await tx.diningArea.findUnique({ where: { code: area.code } }), id);
      const existing = await tx.diningArea.findUnique({ where: { id } });
      assertOwned(existing, id);
      if (!existing) await tx.diningArea.create({ data: { id, ...area, isDemo: true } });
    }
    for (const table of demoTables) {
      const id = demoId('table', table.code);
      assertOwned(await tx.restaurantTable.findUnique({ where: { code: table.code } }), id);
      const existing = await tx.restaurantTable.findUnique({ where: { id } });
      assertOwned(existing, id);
      if (!existing) await tx.restaurantTable.create({ data: { id, code: table.code, areaId: demoId('area', table.areaCode), capacity: table.capacity, minPartySize: table.minPartySize, status: 'ACTIVE', isDemo: true } });
    }
    for (const hours of demoHours) {
      if (!await tx.restaurantHour.findUnique({ where: { dayOfWeek: hours.dayOfWeek } })) {
        await tx.restaurantHour.create({ data: { id: demoId('hours', String(hours.dayOfWeek)), ...hours, isDemo: true } });
      }
    }
    for (const entry of demoSettings) {
      if (!await tx.restaurantSetting.findUnique({ where: { key: entry.key } })) {
        await tx.restaurantSetting.create({ data: { ...entry, isDemo: true } });
      }
    }
    return {
      roles: await tx.role.count({ where: { code: { in: demoRoles.map((role) => role.code) } } }),
      demoUsers: await tx.user.count({ where: { id: { in: demoUsers.map((user) => demoId('user', user.roleCode)) }, isDemo: true } }),
      categories: await tx.category.count({ where: { id: { in: demoCategories.map((category) => demoId('category', category.slug)) }, isDemo: true } }),
      menuItems: await tx.menuItem.count({ where: { id: { in: demoMenuItems.map((item) => demoId('menu-item', item.slug)) }, isDemo: true } }),
      menuItemImages: await tx.menuItemImage.count({ where: { menuItemId: { in: demoMenuItems.map((item) => demoId('menu-item', item.slug)) } } }),
      diningAreas: await tx.diningArea.count({ where: { id: { in: demoAreas.map((area) => demoId('area', area.code)) }, isDemo: true } }),
      restaurantTables: await tx.restaurantTable.count({ where: { id: { in: demoTables.map((table) => demoId('table', table.code)) }, isDemo: true } }),
      restaurantHours: await tx.restaurantHour.count({ where: { dayOfWeek: { in: demoHours.map((hours) => hours.dayOfWeek) } } }),
      restaurantSettings: await tx.restaurantSetting.count({ where: { key: { in: demoSettings.map((entry) => entry.key) } } }),
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 120000 });
  console.log(JSON.stringify({ status: 'PASS', check: 'demo-seed', counts: result, dataLabel: 'DEMO_PROMPT_02', passwordSource: 'private environment variables' }));
}

try {
  await runSeed();
} catch (error: unknown) {
  const known = error instanceof SeedError;
  const prismaCode = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' && /^P\d{4}$/.test(error.code) ? error.code : undefined;
  console.error(JSON.stringify({ status: 'FAIL', check: 'demo-seed', code: known ? error.code : prismaCode ?? 'SEED_DATABASE_ERROR', ...(known && error.missingVariables ? { missingVariables: error.missingVariables } : {}) }));
  process.exitCode = 1;
} finally {
  try { await disconnectDatabase(); } catch { console.error('SEED_DATABASE_DISCONNECT_FAILED'); process.exitCode = 1; }
}
