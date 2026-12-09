import { Router } from 'express';
import { assertEmailActionsEnabled, stagingSettings } from '../../deployment/staging.js';
import { env } from '../../config/env.js';
import { AppError } from '../../middlewares/error-handler.js';
import { createGoogleService, type GoogleService } from './google.service.js';
import { actor, clearBrowserCookie, csrfEndpoint, OAUTH_COOKIE, readCookie, REFRESH_COOKIE, requireAuth, requireCsrf, requireRoles, sendSession, sessionContext, setBrowserCookie } from './session.http.js';
import { createSessionService, type SessionService } from './session.service.js';
import { linkGoogleSchema } from './session.validators.js';

export function createSessionRouter(options: { service?: SessionService; google?: GoogleService } = {}) {
  if ((options.service || options.google) && env.NODE_ENV !== 'test') throw new Error('Injected session HTTP services require NODE_ENV=test.');
  const service = options.service ?? createSessionService();
  const google = options.google ?? createGoogleService();
  const router = Router();
  router.use((_request, response, next) => { response.set({ 'Cache-Control': 'no-store', Pragma: 'no-cache', 'Referrer-Policy': 'no-referrer' }); next(); });
  router.get('/csrf', csrfEndpoint);
  router.post('/login', requireCsrf, async (request, response) => sendSession(response, await service.login(request.body, sessionContext(request, response))));
  router.post('/refresh', requireCsrf, async (request, response) => {
    try { sendSession(response, await service.refresh(readCookie(request, REFRESH_COOKIE), sessionContext(request, response))); }
    catch (error) { if (error instanceof AppError && error.statusCode === 401) clearBrowserCookie(response, REFRESH_COOKIE); throw error; }
  });
  router.post('/logout', requireCsrf, async (request, response) => { await service.logout(readCookie(request, REFRESH_COOKIE), sessionContext(request, response)); clearBrowserCookie(response, REFRESH_COOKIE); response.status(204).end(); });
  router.post('/logout-all', requireCsrf, requireAuth(service), async (request, response) => { await service.logoutAll(actor(response), sessionContext(request, response)); clearBrowserCookie(response, REFRESH_COOKIE); response.status(204).end(); });
  router.get('/me', requireAuth(service), (_request, response) => response.json({ data: actor(response).user }));
  router.get('/customer', requireAuth(service), requireRoles('CUSTOMER'), (_request, response) => response.json({ data: { role: 'CUSTOMER', message: 'Khu vực khách hàng.' } }));
  router.get('/staff', requireAuth(service), requireRoles('STAFF', 'ADMIN'), (_request, response) => response.json({ data: { role: actor(response).user.roleCode, message: 'Khu vực nhân viên.' } }));
  router.get('/admin', requireAuth(service), requireRoles('ADMIN'), (_request, response) => response.json({ data: { role: 'ADMIN', message: 'Khu vực quản trị.' } }));
  router.use('/password', (_request, _response, next) => { assertEmailActionsEnabled(); next(); });
  router.post('/password/request', requireCsrf, async (request, response) => response.status(202).json({ data: await service.requestReset(request.body, sessionContext(request, response)) }));
  router.post('/password/verify', requireCsrf, async (request, response) => response.json({ data: await service.verifyReset(request.body, sessionContext(request, response)) }));
  router.post('/password/reset', requireCsrf, async (request, response) => { const data = await service.resetPassword(request.body, sessionContext(request, response)); clearBrowserCookie(response, REFRESH_COOKIE); response.json({ data }); });
  router.use('/google', (_request, _response, next) => { if (stagingSettings().demo) throw new AppError(503, 'GOOGLE_TEMPORARILY_DISABLED', 'Đăng nhập và liên kết Google tạm ngừng trong bản demo. Vui lòng dùng mật khẩu hiện có.'); next(); });
  router.post('/google/start', requireCsrf, async (request, response) => { const result = await google.start(sessionContext(request, response)); setBrowserCookie(response, OAUTH_COOKIE, result.binding, 300000); response.json({ data: { authorizationUrl: result.authorizationUrl } }); });
  router.post('/google/link/start', requireCsrf, requireAuth(service), async (request, response) => { const { password } = linkGoogleSchema.parse(request.body); const result = await google.start(sessionContext(request, response), { actor: actor(response), password }); setBrowserCookie(response, OAUTH_COOKIE, result.binding, 300000); response.json({ data: { authorizationUrl: result.authorizationUrl } }); });
  router.get('/google/callback', async (request, response) => {
    try {
      if (typeof request.query.code !== 'string' || typeof request.query.state !== 'string' || request.query.error) throw new AppError(400, 'GOOGLE_CANCELLED', 'Đăng nhập Google chưa hoàn tất.');
      const result = await google.callback(request.query.code, request.query.state, readCookie(request, OAUTH_COOKIE), sessionContext(request, response));
      clearBrowserCookie(response, OAUTH_COOKIE);
      if (result.session) setBrowserCookie(response, REFRESH_COOKIE, result.session.refreshToken, result.session.refreshExpiresAt.getTime() - Date.now());
      // Both successful Google flows resume the same safe frontend navigation.
      // A linking callback keeps the existing refresh cookie/session untouched.
      response.redirect(303, `${env.WEB_ORIGIN}/dang-nhap?oauth=success`);
    } catch (error) {
      clearBrowserCookie(response, OAUTH_COOKIE);
      const code = error instanceof AppError && error.code === 'GOOGLE_LINK_REQUIRED' ? 'link-required' : 'error';
      response.redirect(303, `${env.WEB_ORIGIN}/dang-nhap?oauth=${code}`);
    }
  });
  return router;
}
