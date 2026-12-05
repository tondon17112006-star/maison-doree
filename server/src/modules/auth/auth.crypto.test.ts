import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { getAuthSettings } from './auth.config.js';
import { assertVerificationToken, constantTimeHashEqual, createVerificationToken, keyedHash, maskDestination, otpHash, randomOtp } from './auth.crypto.js';

describe('OTP cryptography and scoped verification capabilities', () => {
  const key = Buffer.alloc(32, 7);
  const at = new Date('2026-11-26T00:00:00Z');
  it('creates six-digit values with cryptographic randomness', () => {
    for (let index = 0; index < 100; index++) expect(randomOtp()).toMatch(/^\d{6}$/);
  });
  it('binds the OTP digest to its challenge and secret key', () => {
    const id = randomUUID();
    const digest = otpHash(key, id, '000123');
    expect(digest).toHaveLength(64);
    expect(digest).not.toContain('000123');
    expect(digest).not.toBe(otpHash(key, randomUUID(), '000123'));
    expect(digest).not.toBe(otpHash(Buffer.alloc(32, 8), id, '000123'));
    expect(constantTimeHashEqual(digest, otpHash(key, id, '000123'))).toBe(true);
    expect(constantTimeHashEqual(digest, 'malformed')).toBe(false);
  });
  it('validates a capability only for its own challenge and lifetime', () => {
    const id = randomUUID();
    const token = createVerificationToken(key, id, new Date(at.getTime() + 60000));
    expect(() => assertVerificationToken(key, id, token, at)).not.toThrow();
    expect(() => assertVerificationToken(key, randomUUID(), token, at)).toThrow();
    expect(() => assertVerificationToken(key, id, `${token.slice(0, -1)}z`, at)).toThrow();
    expect(() => assertVerificationToken(key, id, token, new Date(at.getTime() + 60000))).toThrow();
    expect(() => assertVerificationToken(Buffer.alloc(32, 8), id, token, at)).toThrow();
  });
  it('separates keyed rate identifiers from OTP capabilities', () => {
    expect(keyedHash(key, 'ip', 'same')).not.toBe(keyedHash(key, 'identity', 'same'));
  });
  it('masks contact data in the public DTO', () => {
    expect(maskDestination('EMAIL', 'private@example.invalid')).toBe('p•••@example.invalid');
    expect(maskDestination('SMS', '+84912345678')).toBe('••••••678');
  });
  it('requires independent canonical 32-byte app keys', () => {
    const configured = { AUTH_OTP_HMAC_KEY: Buffer.alloc(32, 1).toString('base64'), AUTH_VERIFICATION_TOKEN_KEY: Buffer.alloc(32, 2).toString('base64') };
    expect(getAuthSettings(configured).otpTtlSeconds).toBe(300);
    expect(() => getAuthSettings({})).toThrow('AUTH_OTP_HMAC_KEY');
    expect(() => getAuthSettings({ ...configured, AUTH_OTP_HMAC_KEY: 'short' })).toThrow();
    expect(() => getAuthSettings({ ...configured, AUTH_VERIFICATION_TOKEN_KEY: configured.AUTH_OTP_HMAC_KEY })).toThrow();
  });
});
