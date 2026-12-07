import { AppError } from '../../middlewares/error-handler.js';

export type SessionSource = Record<string, string | undefined>;
export function sessionCookiePolicy(source: SessionSource = process.env) {
  const sameSite = source.SESSION_COOKIE_SAME_SITE || 'lax';
  if (!['lax','none'].includes(sameSite) || (sameSite === 'none' && source.SESSION_COOKIE_SECURE !== 'true')) throw new AppError(503,'SESSION_NOT_CONFIGURED','Cookie liên miền cần SameSite=None và Secure=true.');
  return {sameSite:sameSite as 'lax'|'none'};
}
export function sessionSettings(source: SessionSource = process.env) {
  function key(name: string) {
    const value = source[name] ?? '';
    if (!/^[A-Za-z0-9+/]{43}=$/.test(value) || Buffer.from(value, 'base64').length !== 32) {
      throw new AppError(503, 'SESSION_NOT_CONFIGURED', `Cần khóa ngẫu nhiên 32 byte base64: ${name}.`, { missingVariables: [name] });
    }
    return Buffer.from(value, 'base64');
  }
  const jwtKey = key('JWT_ACCESS_SECRET');
  const refreshKey = key('REFRESH_TOKEN_HMAC_SECRET');
  if (jwtKey.equals(refreshKey)) throw new AppError(503, 'SESSION_NOT_CONFIGURED', 'Các khóa phiên phải độc lập.');
  function integer(name: string, fallback: number, min: number, max: number) {
    const n = Number(source[name] || fallback);
    if (!Number.isInteger(n) || n < min || n > max) throw new AppError(503, 'SESSION_NOT_CONFIGURED', `Cấu hình ${name} chưa hợp lệ.`);
    return n;
  }
  const secure = source.SESSION_COOKIE_SECURE === 'true';
  if (!['true', 'false', undefined, ''].includes(source.SESSION_COOKIE_SECURE) || (source.NODE_ENV === 'production' && !secure)) {
    throw new AppError(503, 'SESSION_NOT_CONFIGURED', 'Production yêu cầu SESSION_COOKIE_SECURE=true.');
  }
  sessionCookiePolicy(source);
  return {
    jwtKey, refreshKey, secure,
    accessTtl: integer('JWT_ACCESS_TTL_SECONDS', 900, 60, 900),
    refreshDays: integer('REFRESH_TOKEN_TTL_DAYS', 30, 1, 90),
    absoluteDays: integer('SESSION_ABSOLUTE_TTL_DAYS', 30, 1, 90),
    issuer: 'maison-doree', audience: 'maison-doree:web',
  };
}
export type SessionSettings = ReturnType<typeof sessionSettings>;

export function googleSettings(source: SessionSource = process.env) {
  const missing = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_CALLBACK_URL'].filter(name => !source[name]?.trim());
  if (source.GOOGLE_ENABLED !== 'true' || missing.length) {
    throw new AppError(503, 'GOOGLE_NOT_CONFIGURED', 'Đăng nhập Google chưa được cấu hình.', { missingVariables: [...(source.GOOGLE_ENABLED !== 'true' ? ['GOOGLE_ENABLED'] : []), ...missing] });
  }
  let callback: URL;
  try { callback = new URL(source.GOOGLE_CALLBACK_URL!); } catch { throw new AppError(503, 'GOOGLE_NOT_CONFIGURED', 'GOOGLE_CALLBACK_URL chưa hợp lệ.'); }
  if ((callback.protocol !== 'https:' && !(source.NODE_ENV !== 'production' && callback.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(callback.hostname))) || callback.username || callback.password || callback.search || callback.hash || callback.pathname !== '/api/v1/auth/google/callback') {
    throw new AppError(503, 'GOOGLE_NOT_CONFIGURED', 'GOOGLE_CALLBACK_URL phải là callback cố định qua HTTPS (localhost HTTP chỉ dùng development).');
  }
  return { clientId: source.GOOGLE_CLIENT_ID!, clientSecret: source.GOOGLE_CLIENT_SECRET!, callback: callback.href };
}
