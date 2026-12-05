import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { getPrismaClient } from '../../config/prisma.js';
import { AppError } from '../../middlewares/error-handler.js';
import { acquireAuthLocks } from '../auth/auth.repository.js';
import type { AuthDatabase } from '../auth/auth.types.js';
import { catalogTransaction } from './catalog.admin.service.js';
import { normalizeMenuImage } from './catalog.images.js';

const storageRoot = fileURLToPath(new URL('../../../../uploads/menu/', import.meta.url));
export function createCatalogUploads(options: { db?: AuthDatabase; directory?: string } = {}) {
  if ((options.db || options.directory) && env.NODE_ENV !== 'test') throw new Error('Upload test options require NODE_ENV=test.');
  const db = () => options.db ?? getPrismaClient();
  const directory = path.resolve(options.directory ?? storageRoot);
  return {
    async upload(input: Buffer, mime: string, actorId: string) {
      // Validate and re-encode; never retain supplied names, extensions or metadata.
      const image = normalizeMenuImage(input, mime);
      const id = randomUUID(), storageKey = `${id}.png`, target = path.join(directory, storageKey);
      const publicPath = `/api/v1/media/menu/${id}`;
      await catalogTransaction(db(), async tx => {
        await acquireAuthLocks(tx, [`catalog:upload:${actorId}`]);
        if (await tx.uploadAsset.count({ where: { uploadedById: actorId, createdAt: { gte: new Date(Date.now() - 3600000) } } }) >= 30) throw new AppError(429, 'UPLOAD_RATE_LIMITED', 'Tối đa 30 ảnh mỗi giờ.');
        await tx.uploadAsset.create({ data: { id, uploadedById: actorId, storageKey, publicPath, mimeType: image.mimeType, byteSize: image.buffer.length, width: image.width, height: image.height, status: 'QUARANTINED', isPrivate: false } });
      });
      try {
        await fs.mkdir(directory, { recursive: true });
        await fs.writeFile(target, image.buffer, { flag: 'wx' });
        await catalogTransaction(db(), tx => tx.uploadAsset.update({ where: { id }, data: { status: 'READY' } }));
      } catch {
        await fs.unlink(target).catch(() => {});
        await catalogTransaction(db(), tx => tx.uploadAsset.update({ where: { id }, data: { status: 'REJECTED', publicPath: null } })).catch(() => {});
        throw new AppError(503, 'UPLOAD_UNAVAILABLE', 'Chưa lưu được ảnh. Vui lòng thử lại.');
      }
      return { id, publicPath, width: image.width, height: image.height, mimeType: image.mimeType, byteSize: image.buffer.length };
    },
    async publicFile(id: string) {
      const asset = await catalogTransaction(db(), tx => tx.uploadAsset.findFirst({ where: { id, status: 'READY', isPrivate: false, mimeType: 'image/png' } }));
      if (!asset || asset.storageKey !== `${id}.png`) throw new AppError(404, 'IMAGE_NOT_FOUND', 'Không tìm thấy ảnh.');
      return path.join(directory, asset.storageKey);
    },
  };
}
export type CatalogUploads = ReturnType<typeof createCatalogUploads>;
