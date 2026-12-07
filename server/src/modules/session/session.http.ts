import type { Request, RequestHandler, Response } from 'express';
import { env } from '../../config/env.js';
import { AppError } from '../../middlewares/error-handler.js';
import { constantTimeHashEqual } from '../auth/auth.crypto.js';
import { sessionCookiePolicy, sessionSettings } from './session.config.js';
import { createCsrf, tokenDigest, unauthorized, validCsrf } from './session.crypto.js';
import type { SessionService } from './session.service.js';
import type { RoleCode, SessionActor, SessionContext, SessionResult } from './session.types.js';

export const REFRESH_COOKIE = 'md_refresh';
const CSRF_COOKIE = 'md_csrf';
export const OAUTH_COOKIE = 'md_oauth';
export function readCookie(request: Request, name: string): string {
  const values = (request.headers.cookie ?? '').split(';').map(value => value.trim()).filter(value => value.startsWith(`${name}=`));
  if (values.length !== 1) return '';
  const value = values[0]!.slice(name.length + 1);
  return value.length <= 1024 && /^[A-Za-z0-9_.-]*$/.test(value) ? value : '';
}
function cookieOptions(name: string) {
  return { httpOnly: true, secure: sessionSettings().secure, sameSite: name === OAUTH_COOKIE ? 'lax' as const : sessionCookiePolicy().sameSite, path: name === CSRF_COOKIE ? '/api/v1' : '/api/v1/auth' };
}
export function setBrowserCookie(response: Response, name: string, value: string, maxAge: number) { response.cookie(name, value, { ...cookieOptions(name), maxAge }); }
export function clearBrowserCookie(response: Response, name: string) { response.clearCookie(name, cookieOptions(name)); }
export function sendSession(response: Response, session: SessionResult) {
  setBrowserCookie(response, REFRESH_COOKIE, session.refreshToken, Math.max(0, session.refreshExpiresAt.getTime() - Date.now()));
  response.json({ data: { user: session.user, accessToken: session.accessToken, expiresAt: session.expiresAt } });
}
export function sessionContext(request: Request, response: Response): SessionContext {
  return { ip: request.ip ?? request.socket.remoteAddress ?? 'unknown', requestId: String(response.locals.requestId ?? 'unassigned'), userAgent: request.get('user-agent')?.slice(0, 1000) ?? '' };
}
export const csrfEndpoint: RequestHandler = (request, response) => {
  const settings = sessionSettings();
  const existing = readCookie(request, CSRF_COOKIE);
  const csrfToken = validCsrf(settings, existing, new Date()) ? existing : createCsrf(settings, new Date());
  // Migrate the old auth-only CSRF cookie; refresh cookie scope stays unchanged.
  response.clearCookie(CSRF_COOKIE, { ...cookieOptions(CSRF_COOKIE), path: '/api/v1/auth' });
  setBrowserCookie(response, CSRF_COOKIE, csrfToken, 3600000);
  response.json({ data: { csrfToken } });
};
export const requireCsrf: RequestHandler = (request, _response, next) => {
  const settings = sessionSettings();
  const cookie = readCookie(request, CSRF_COOKIE);
  const header = request.get('X-CSRF-Token') ?? '';
  if (request.get('Origin') !== env.WEB_ORIGIN || !request.is('application/json') || !validCsrf(settings, cookie, new Date())
    || !constantTimeHashEqual(tokenDigest(settings, 'csrf-equal', cookie), tokenDigest(settings, 'csrf-equal', header))) {
    next(new AppError(403, 'CSRF_INVALID', 'Phiên thao tác chưa hợp lệ. Vui lòng tải lại trang và thử lại.'));
    return;
  }
  next();
};
export function requireAuth(service: SessionService): RequestHandler {
  return async (request, response, next) => {
    const match = /^Bearer ([A-Za-z0-9_.-]+)$/.exec(request.get('Authorization') ?? '');
    if (!match) throw unauthorized();
    response.locals.actor = await service.authenticate(match[1]!);
    next();
  };
}
export function actor(response: Response): SessionActor { return response.locals.actor as SessionActor; }
export function requireRoles(...roles: RoleCode[]): RequestHandler {
  return (_request, response, next) => {
    const current = response.locals.actor as SessionActor | undefined;
    if (!current) { next(unauthorized()); return; }
    if (!roles.includes(current.user.roleCode)) { next(new AppError(403, 'ROLE_FORBIDDEN', 'Bạn không có quyền truy cập chức năng này.')); return; }
    next();
  };
}
