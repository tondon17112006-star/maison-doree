import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.js';
import { env } from '../../config/env.js';
import type { GoogleService } from './google.service.js';
import type { SessionResult } from './session.types.js';

// HTTP navigation fixtures only: this suite never contacts Google or SQL.
const session: SessionResult = {
  user: { id: '723936b4-febd-4da4-841e-8c3c3e21f540', fullName: 'Navigation fixture', email: 'fixture@example.invalid', phone: null, roleCode: 'CUSTOMER', emailVerified: true, phoneVerified: false, googleLinked: true, hasPassword: false },
  accessToken: 'controlled-access-fixture-never-logged', expiresAt: new Date(Date.now() + 900000).toISOString(),
  refreshToken: 'controlled-refresh-fixture', refreshExpiresAt: new Date(Date.now() + 86400000),
};
function app(result: { linked: boolean; session?: SessionResult }) {
  const google: GoogleService = { start: vi.fn(), callback: vi.fn().mockResolvedValue(result) };
  return createApp({ googleService: google, logging: false });
}
beforeEach(() => {
  vi.stubEnv('JWT_ACCESS_SECRET', Buffer.alloc(32, 11).toString('base64'));
  vi.stubEnv('REFRESH_TOKEN_HMAC_SECRET', Buffer.alloc(32, 22).toString('base64'));
  vi.stubEnv('SESSION_COOKIE_SECURE', 'false');
});
afterEach(() => vi.unstubAllEnvs());
describe('Google callback navigation without changing authentication', () => {
  it('normal Google login resumes frontend completion and preserves the issued refresh cookie', async () => {
    const response = await request(app({ linked: false, session })).get('/api/v1/auth/google/callback').query({ code: 'controlled-code', state: 'controlled-state' });
    expect(response.status).toBe(303);
    expect(response.headers.location).toBe(`${env.WEB_ORIGIN}/dang-nhap?oauth=success`);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    expect(cookies.some(cookie => cookie.startsWith(`md_refresh=${session.refreshToken};`) && cookie.includes('HttpOnly'))).toBe(true);
    expect(response.headers.location).not.toContain('tai-khoan');
  });
  it('successful linking follows the same completion path and keeps the existing refresh session', async () => {
    const response = await request(app({ linked: true })).get('/api/v1/auth/google/callback').query({ code: 'controlled-code', state: 'controlled-state' }).set('Cookie', 'md_refresh=existing-controlled-session; md_oauth=controlled-binding');
    expect(response.headers.location).toBe(`${env.WEB_ORIGIN}/dang-nhap?oauth=success`);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    expect(cookies.some(cookie => cookie.startsWith('md_oauth='))).toBe(true);
    expect(cookies.some(cookie => cookie.startsWith('md_refresh='))).toBe(false);
  });
  it.each(['https://attacker.invalid', '//attacker.invalid', '/tai-khoan?google=linked'])('ignores callback redirect parameters %s', async returnTo => {
    const response = await request(app({ linked: false, session })).get('/api/v1/auth/google/callback').query({ code: 'controlled-code', state: 'controlled-state', returnTo, next: returnTo });
    expect(response.headers.location).toBe(`${env.WEB_ORIGIN}/dang-nhap?oauth=success`);
  });
});
