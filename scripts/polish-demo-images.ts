import { randomUUID } from 'node:crypto';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { demoId, demoImageUrl, demoMenuItems } from '../database/seed-data.js';
import { getPrismaClient, disconnectDatabase } from '../server/src/config/prisma.js';
import { env } from '../server/src/config/env.js';
import { Prisma } from '../server/src/generated/prisma/client.js';
import { acquireAuthLocks } from '../server/src/modules/auth/auth.repository.js';

// Image-only, opt-in development data upgrade. Never overwrite uploaded/custom photography.
// No schema change, financial write, delete or seed rerun.
const correlationId = `ui-images-${randomUUID()}`;
const output = resolve('artifacts/ui-polish');
try {
  if (env.NODE_ENV !== 'development' || env.DB_NAME !== 'MaisonDoreeDB') throw new Error('Development MaisonDoreeDB only');
  if (!process.argv.includes('--apply')) throw new Error('Use --apply for the reviewed, image-only development upgrade');
  for (const item of demoMenuItems) for (const width of [640, 1280]) await access(resolve(`client/public/images/demo-images/${item.slug}-${width}.webp`));
  await mkdir(output, { recursive: true });
  const db = getPrismaClient();
  const result = await db.$transaction(async tx => {
    await acquireAuthLocks(tx, ['MaisonDoree:Prompt02:DemoSeed', ...demoMenuItems.map(item => `catalog:item:${demoId('menu-item', item.slug)}`)]);
    const migrationsBefore = await tx.$queryRaw<Array<{ migration_name: string; checksum: string; finished_at: Date | null; rolled_back_at: Date | null }>>`SELECT migration_name, checksum, finished_at, rolled_back_at FROM _prisma_migrations ORDER BY migration_name`;
    const before = await tx.menuItem.findMany({ include: { images: { orderBy: { id: 'asc' } } }, orderBy: { id: 'asc' } });
    const businessData = (rows: typeof before) => JSON.stringify(rows.map(({ imageUrl: _url, images: _images, version: _version, updatedAt: _updatedAt, ...row }) => row));
    const backup = before.filter(item => demoMenuItems.some(seed => item.id.toLowerCase() === demoId('menu-item', seed.slug).toLowerCase())).map(item => ({ id: item.id, slug: item.slug, version: item.version, imageUrl: item.imageUrl, images: item.images }));
    // Persist the original image metadata before committing; no credentials/user data.
    await writeFile(resolve(output, `${correlationId}-before.json`), JSON.stringify(backup, null, 2) + '\n', { flag: 'wx' });
    let updated = 0;
    const skipped: string[] = [];
    for (const seed of demoMenuItems) {
      const item = before.find(row => row.id.toLowerCase() === demoId('menu-item', seed.slug).toLowerCase());
      const primary = item?.images.find(image => image.isPrimary && image.sortOrder === 0 && image.id.toLowerCase() === demoId('menu-image', seed.slug).toLowerCase());
      if (!item || !item.isDemo || item.deletedAt || item.slug !== seed.slug || item.imageUrl !== demoImageUrl || !primary || primary.url !== demoImageUrl) { skipped.push(seed.slug); continue; }
      const imageUrl = `/images/demo-images/${seed.slug}-1280.webp`;
      const changed = await tx.menuItem.updateMany({ where: { id: item.id, version: item.version, isDemo: true, imageUrl: demoImageUrl, deletedAt: null }, data: { imageUrl, version: { increment: 1 } } });
      assert.equal(changed.count, 1, 'Concurrent catalog change: rollback image upgrade');
      const changedImage = await tx.menuItemImage.updateMany({ where: { id: primary.id, url: demoImageUrl, isPrimary: true }, data: { url: imageUrl, altText: `Ảnh minh họa DEMO cho ${seed.name}` } });
      assert.equal(changedImage.count, 1, 'Concurrent primary image change: rollback');
      await tx.auditLog.create({ data: { action: 'CATALOG.DEMO_IMAGE_POLISH', entityType: 'MenuItem', entityId: item.id, beforeJson: JSON.stringify({ imageUrl: item.imageUrl, imageId: primary.id, altText: primary.altText, version: item.version }), afterJson: JSON.stringify({ imageUrl, imageId: primary.id, version: item.version + 1 }), reason: 'Replace only original demo placeholder with bundled illustrative image', correlationId } });
      updated++;
    }
    const after = await tx.menuItem.findMany({ include: { images: { orderBy: { id: 'asc' } } }, orderBy: { id: 'asc' } });
    assert.equal(businessData(after), businessData(before), 'Menu business fields must remain identical');
    assert.equal(after.reduce((n, row) => n + row.images.length, 0), before.reduce((n, row) => n + row.images.length, 0), 'No image records created/deleted');
    const migrationsAfter = await tx.$queryRaw<typeof migrationsBefore>`SELECT migration_name, checksum, finished_at, rolled_back_at FROM _prisma_migrations ORDER BY migration_name`;
    assert.deepEqual(migrationsAfter, migrationsBefore, 'Migration history must remain identical');
    return { status: 'PASS', updated, skipped, originalMenuBusinessFieldsUnchanged: true, imageRecordCountUnchanged: true, migrationHistoryUnchanged: true, correlationId };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 60000 });
  await writeFile(resolve(output, `${correlationId}-result.json`), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
} catch (error) { console.error(JSON.stringify({ status: 'FAIL', check: 'demo-image-polish', code: error instanceof Error ? error.name : 'UNKNOWN' })); process.exitCode = 1; }
finally { await disconnectDatabase(); }
