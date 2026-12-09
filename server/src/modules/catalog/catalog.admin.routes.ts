import express, { Router, type RequestHandler } from 'express';
import { env } from '../../config/env.js';
import { AppError } from '../../middlewares/error-handler.js';
import { constantTimeHashEqual } from '../auth/auth.crypto.js';
import { sessionSettings } from '../session/session.config.js';
import { tokenDigest, validCsrf } from '../session/session.crypto.js';
import { actor, readCookie, requireAuth, requireCsrf, requireRoles } from '../session/session.http.js';
import { createSessionService, type SessionService } from '../session/session.service.js';
import { createCatalogAdminService, type CatalogAdminService } from './catalog.admin.service.js';
import { createCatalogUploads, type CatalogUploads } from './catalog.uploads.js';
import { idSchema } from './catalog.admin.validators.js';
import { MAX_IMAGE_BYTES } from './catalog.images.js';
import { stagingSettings } from '../../deployment/staging.js';

const uploadCsrf: RequestHandler = (request, _response, next) => {
  const settings = sessionSettings(), cookie = readCookie(request, 'md_csrf'), header = request.get('X-CSRF-Token') ?? '';
  if (request.get('Origin') !== env.WEB_ORIGIN || !validCsrf(settings, cookie, new Date()) || !constantTimeHashEqual(tokenDigest(settings, 'csrf-equal', cookie), tokenDigest(settings, 'csrf-equal', header))) throw new AppError(403, 'CSRF_INVALID', 'Phiên thao tác chưa hợp lệ. Tải lại trang và thử lại.');
  next();
};
export function createCatalogAdminRouter(options: { service?: CatalogAdminService; uploads?: CatalogUploads; session?: SessionService } = {}) {
  if ((options.service || options.uploads || options.session) && env.NODE_ENV !== 'test') throw new Error('Injected catalog HTTP dependencies require NODE_ENV=test.');
  const service = options.service ?? createCatalogAdminService(), uploads = options.uploads ?? createCatalogUploads();
  const router = Router();
  router.use(requireAuth(options.session ?? createSessionService()), requireRoles('ADMIN'));
  router.use((_request, response, next) => { response.set('Cache-Control', 'no-store'); next(); });
  router.get('/categories', async (request, response) => response.json({ data: await service.categories(request.query) }));
  router.get('/menu-items', async (request, response) => response.json({ data: await service.items(request.query) }));
  router.post('/categories', requireCsrf, async (request, response) => response.status(201).json({ data: await service.createCategory(request.body, actor(response).user.id) }));
  router.patch('/categories/:id', requireCsrf, async (request, response) => response.json({ data: await service.updateCategory(idSchema.parse(request.params.id), request.body, actor(response).user.id) }));
  router.delete('/categories/:id', requireCsrf, async (request, response) => { await service.deleteCategory(idSchema.parse(request.params.id), request.body, actor(response).user.id); response.status(204).end(); });
  router.post('/menu-items', requireCsrf, async (request, response) => response.status(201).json({ data: await service.createItem(request.body, actor(response).user.id) }));
  router.patch('/menu-items/:id', requireCsrf, async (request, response) => response.json({ data: await service.updateItem(idSchema.parse(request.params.id), request.body, actor(response).user.id) }));
  router.delete('/menu-items/:id', requireCsrf, async (request, response) => { await service.deleteItem(idSchema.parse(request.params.id), request.body, actor(response).user.id); response.status(204).end(); });
  router.post('/menu-items/:id/images', requireCsrf, async (request, response) => response.status(201).json({ data: await service.addImage(idSchema.parse(request.params.id), request.body, actor(response).user.id) }));
  router.patch('/menu-items/:id/images/:imageId', requireCsrf, async (request, response) => response.json({ data: await service.updateImage(idSchema.parse(request.params.id), idSchema.parse(request.params.imageId), request.body, actor(response).user.id) }));
  router.delete('/menu-items/:id/images/:imageId', requireCsrf, async (request, response) => { await service.deleteImage(idSchema.parse(request.params.id), idSchema.parse(request.params.imageId), request.body, actor(response).user.id); response.status(204).end(); });
  router.post('/uploads', (_request, _response, next) => { if (stagingSettings().demo) throw new AppError(503, 'DEMO_UPLOAD_TEMPORARILY_DISABLED', 'Bản demo chưa có kho ảnh bền vững. Vui lòng dùng ảnh có sẵn; tạm ngừng upload ảnh mới.'); next(); }, uploadCsrf, express.raw({ type: () => true, limit: MAX_IMAGE_BYTES }), async (request, response) => response.status(201).json({ data: await uploads.upload(request.body as Buffer, request.get('Content-Type')?.split(';')[0] ?? '', actor(response).user.id) }));
  return router;
}
export function createCatalogMediaRouter(uploads = createCatalogUploads()) {
  const router = Router();
  router.get('/:id', async (request, response) => { const file = await uploads.publicFile(idSchema.parse(request.params.id)); response.set({ 'Content-Type': 'image/png', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Cache-Control': 'public, max-age=86400, immutable' }); response.sendFile(file, error => { if (error && !response.headersSent) response.status(404).json({ error: { code: 'IMAGE_NOT_FOUND', message: 'Không tìm thấy ảnh.' } }); }); });
  return router;
}
