import { randomBytes, randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { sessionSettings, googleSettings } from './session.config.js';
import { createCsrf, signAccess, tokenDigest, validCsrf, verifyAccess } from './session.crypto.js';
import { loginSchema, resetPasswordSchema } from './session.validators.js';
import { verifyGoogleIdentityToken } from './google.service.js';
import { otpEmailTemplate } from '../messaging/otp-template.js';

const source = { NODE_ENV: 'test', JWT_ACCESS_SECRET: randomBytes(32).toString('base64'), REFRESH_TOKEN_HMAC_SECRET: randomBytes(32).toString('base64') };
const settings = sessionSettings(source);
const at = new Date('2026-11-29T10:00:00Z');
const userId = randomUUID(), familyId = randomUUID();
describe('session cryptography and validation', () => {
  it('signs a scoped short-lived JWT without role or password', async () => {
    const token = await signAccess(settings, userId, familyId, at);
    expect(await verifyAccess(settings, token, at)).toEqual({ userId, familyId });
    const body = JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString());
    expect(body.exp - body.iat).toBe(900); expect(body).not.toHaveProperty('role'); expect(body).not.toHaveProperty('passwordHash');
  });
  it('rejects expiration and tampering', async () => {
    const token = await signAccess(settings, userId, familyId, at);
    await expect(verifyAccess(settings, token, new Date(at.getTime() + 900000))).rejects.toMatchObject({ statusCode: 401 });
    await expect(verifyAccess(settings, `${token.slice(0, -10)}AAAAAAAAAA`, at)).rejects.toMatchObject({ statusCode: 401 });
  });
  it.each([{ alg: 'HS512' }, { alg: 'HS256', typ: 'JWT' }])('rejects a different algorithm/type: %j', async header => {
    const token = await new SignJWT({ sid: familyId }).setProtectedHeader(header).setIssuer(settings.issuer).setAudience(settings.audience).setSubject(userId).setJti(randomUUID()).setIssuedAt(Math.floor(at.getTime() / 1000)).setExpirationTime(Math.floor(at.getTime() / 1000) + 900).sign(header.alg === 'HS256' ? settings.jwtKey : randomBytes(64));
    await expect(verifyAccess(settings, token, at)).rejects.toMatchObject({ statusCode: 401 });
  });
  it.each([{ issuer: 'other', audience: settings.audience }, { issuer: settings.issuer, audience: 'other' }])('rejects issuer/audience %j', async value => {
    const token = await new SignJWT({ sid: familyId }).setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' }).setIssuer(value.issuer).setAudience(value.audience).setSubject(userId).setJti(randomUUID()).setIssuedAt(Math.floor(at.getTime() / 1000)).setExpirationTime(Math.floor(at.getTime() / 1000) + 900).sign(settings.jwtKey);
    await expect(verifyAccess(settings, token, at)).rejects.toMatchObject({ statusCode: 401 });
  });
  it('domain-separates stored token hashes', () => { expect(tokenDigest(settings, 'refresh', 'x')).not.toBe(tokenDigest(settings, 'reset-grant', 'x')); expect(tokenDigest(settings, 'refresh', 'x')).toMatch(/^[a-f0-9]{64}$/); });
  it('CSRF rejects mutation, expiry and arbitrary input', () => { const token = createCsrf(settings, at); expect(validCsrf(settings, token, at)).toBe(true); expect(validCsrf(settings, token, new Date(at.getTime() + 3600000))).toBe(false); expect(validCsrf(settings, `${token}x`, at)).toBe(false); expect(validCsrf(settings, 'attacker', at)).toBe(false); });
  it('requires independent keys and secure production cookies', () => { expect(() => sessionSettings({ ...source, REFRESH_TOKEN_HMAC_SECRET: source.JWT_ACCESS_SECRET })).toThrow(); expect(() => sessionSettings({ ...source, NODE_ENV: 'production', SESSION_COOKIE_SECURE: 'false' })).toThrow(); expect(() => sessionSettings({ ...source, JWT_ACCESS_TTL_SECONDS: '3600' })).toThrow(); });
  it('does not expose missing Google credentials', () => { expect(() => googleSettings({ GOOGLE_ENABLED: 'false' })).toThrowError('Đăng nhập Google chưa được cấu hình.'); });
  it.each(['https://attacker.test/cb?redirect=x', 'http://attacker.test/api/v1/auth/google/callback'])('rejects unsafe callback %s', url => { expect(() => googleSettings({ GOOGLE_ENABLED: 'true', GOOGLE_CLIENT_ID: 'test', GOOGLE_CLIENT_SECRET: 'test', GOOGLE_CALLBACK_URL: url })).toThrow(); });
  it('normalizes email/phone and forbids role escalation', () => { expect(loginSchema.parse({ identifier: ' USER@Example.com ', password: 'secret' }).identifier).toBe('user@example.com'); expect(loginSchema.parse({ identifier: '0912 345 678', password: 'secret' }).identifier).toBe('+84912345678'); expect(loginSchema.safeParse({ identifier: 'user@example.com', password: 'x', role: 'ADMIN' }).success).toBe(false); });
  it('enforces reset password policy and confirmation', () => { expect(resetPasswordSchema.safeParse({ grant: 'a'.repeat(43), password: 'weak', confirmPassword: 'weak' }).success).toBe(false); expect(resetPasswordSchema.safeParse({ grant: 'a'.repeat(43), password: 'MaisonSecure2026!', confirmPassword: 'different' }).success).toBe(false); });
  it('uses a reset email template while retaining registration default', () => { expect(otpEmailTemplate('123456', at).subject).toContain('đăng ký'); expect(otpEmailTemplate('123456', at, 'RESET_PASSWORD').subject).toContain('Đặt lại mật khẩu'); expect(otpEmailTemplate('123456', at, 'RESET_PASSWORD').text).not.toContain('đăng ký'); });
});
describe('Google ID token verification with local cryptographic fixtures (not Google login)', () => {
  let privateKey: Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];
  let resolve: ReturnType<typeof createLocalJWKSet>;
  beforeAll(async () => { const pair = await generateKeyPair('RS256'); privateKey = pair.privateKey; const key = await exportJWK(pair.publicKey); resolve = createLocalJWKSet({ keys: [{ ...key, kid: 'test-rsa', alg: 'RS256' }] }); });
  async function token(overrides: Record<string, unknown> = {}) { const time = Math.floor(at.getTime() / 1000); return new SignJWT({ sub: 'google-subject', email: 'customer@example.invalid', email_verified: true, nonce: 'n'.repeat(43), iss: 'https://accounts.google.com', aud: 'local-client', iat: time, exp: time + 300, ...overrides }).setProtectedHeader({ alg: 'RS256', kid: 'test-rsa' }).sign(privateKey); }
  it('accepts a valid signature and required claims', async () => { expect((await verifyGoogleIdentityToken(await token(), 'local-client', at, resolve)).sub).toBe('google-subject'); });
  it.each([{ iss: 'https://attacker.test' }, { aud: 'wrong' }, { email_verified: false }, { nonce: undefined }, { exp: 1 }, { azp: 'other-client' }, { aud: ['local-client', 'other-client'] }])('rejects invalid Google claims %j', async overrides => { await expect(verifyGoogleIdentityToken(await token(overrides), 'local-client', at, resolve)).rejects.toBeDefined(); });
});
