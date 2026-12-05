import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearLoginReturnTo, loginReturnTo, readLoginReturnTo, rememberLoginReturnTo, safeLoginReturnTo } from './auth-navigation';

afterEach(() => { sessionStorage.clear(); vi.useRealTimers(); });
describe('safe login destinations (navigation only, never auth credentials)', () => {
  it.each(['/dat-ban?guests=2#gio', '/thuc-don?category=au', '/dat-mon', '/'])('preserves local destination %s', path => { expect(safeLoginReturnTo(path)).toBe(path); });
  it.each([null, 'https://attacker.invalid', '//attacker.invalid', '/\\attacker.invalid', '/%2fattacker.invalid', '/dang-nhap?oauth=success', '/%64ang-nhap', '/api/v1/auth/google/callback?code=example', '/quen-mat-khau', '/broken%ZZ', '/space here', '/a\nb'])('rejects an external, malformed or looping target %s', path => { expect(safeLoginReturnTo(path)).toBe('/'); });
  it('preserves router state and falls back to a validated OAuth destination', () => { expect(loginReturnTo({ from: '/dat-ban?table=2#gio' })).toBe('/dat-ban?table=2#gio'); expect(loginReturnTo(null, '/thuc-don')).toBe('/thuc-don'); expect(loginReturnTo({ from: '//attacker.invalid' }, '/thuc-don')).toBe('/'); });
  it.each(['/tai-khoan', '/tai-khoan?google=linked', '/tai-khoan/#google', '/%74ai-khoan'])('never auto-navigates to account from %s', path => { expect(loginReturnTo({ from: path })).toBe('/'); expect(loginReturnTo(null, path)).toBe('/'); });
  it('ignores an old OAuth account return path already stored before this fix', () => {
    sessionStorage.setItem('maison-doree.login-return.v1', JSON.stringify({ path: '/tai-khoan?google=linked', expiresAt: Date.now() + 60000 }));
    expect(readLoginReturnTo()).toBe('/');
  });
  it('retains only a short-lived path across a Google navigation', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-29T10:00:00Z'));
    rememberLoginReturnTo('/dat-mon?table=2'); expect(readLoginReturnTo()).toBe('/dat-mon?table=2');
    vi.advanceTimersByTime(600001); expect(readLoginReturnTo()).toBe('/');
    rememberLoginReturnTo('/thuc-don'); clearLoginReturnTo(); expect(readLoginReturnTo()).toBe('/');
  });
});
