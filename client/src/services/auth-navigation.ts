// Only a local navigation destination is persisted across the Google redirect.
// Passwords, verification capabilities and session tokens never belong here.
const origin = 'https://maison-doree.invalid';
const storageKey = 'maison-doree.login-return.v1';
// Account is opened explicitly from navigation, never inferred after login or
// restored from an older OAuth return path that forced the account page.
const authPages = new Set(['/dang-nhap', '/dang-ky', '/xac-thuc', '/quen-mat-khau', '/dat-lai-mat-khau', '/tai-khoan']);
export function safeLoginReturnTo(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2048 || !value.startsWith('/') || value.startsWith('//') || /[\s\\\p{Cc}]/u.test(value)) return '/';
  try {
    const url = new URL(value, origin);
    const decoded = decodeURIComponent(url.pathname).replace(/\/+$/, '').toLowerCase();
    if (url.origin !== origin || decoded.startsWith('//') || decoded.includes('\\') || authPages.has(decoded) || decoded === '/api' || decoded.startsWith('/api/')) return '/';
    return `${url.pathname}${url.search}${url.hash}`;
  } catch { return '/'; }
}
export function rememberLoginReturnTo(value: unknown) {
  try { sessionStorage.setItem(storageKey, JSON.stringify({ path: safeLoginReturnTo(value), expiresAt: Date.now() + 10 * 60000 })); } catch { /* Disabled storage falls back to home. */ }
}
export function readLoginReturnTo(): string {
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as { path?: unknown; expiresAt?: unknown } | null;
    if (typeof value?.expiresAt === 'number' && value.expiresAt > Date.now() && value.expiresAt <= Date.now() + 10 * 60000) return safeLoginReturnTo(value.path);
  } catch { /* Ignore malformed/stale browser state. */ }
  return '/';
}
export function clearLoginReturnTo() { try { sessionStorage.removeItem(storageKey); } catch { /* Storage may be disabled. */ } }
export function loginReturnTo(state: unknown, oauthReturn: string = '/') {
  return safeLoginReturnTo(state && typeof state === 'object' && 'from' in state ? state.from : oauthReturn);
}
