import { randomBytes, randomUUID } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import { z } from 'zod';
import { AppError } from '../../middlewares/error-handler.js';
import { constantTimeHashEqual, keyedHash } from '../auth/auth.crypto.js';
import type { SessionSettings } from './session.config.js';

export const opaqueToken = () => randomBytes(32).toString('base64url');
export const tokenDigest = (settings: SessionSettings, purpose: string, value: string) => keyedHash(settings.refreshKey, `maison-doree:session:${purpose}:v1`, value);
export const unauthorized = () => new AppError(401, 'SESSION_INVALID', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.');
export async function signAccess(settings: SessionSettings, userId: string, familyId: string, at: Date) {
  const seconds = Math.floor(at.getTime() / 1000);
  return new SignJWT({ sid: familyId }).setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuer(settings.issuer).setAudience(settings.audience).setSubject(userId).setJti(randomUUID())
    .setIssuedAt(seconds).setExpirationTime(seconds + settings.accessTtl).sign(settings.jwtKey);
}
export async function verifyAccess(settings: SessionSettings, token: string, at: Date) {
  try {
    if (token.length > 4096) throw unauthorized();
    const { payload } = await jwtVerify(token, settings.jwtKey, { algorithms: ['HS256'], typ: 'at+jwt', issuer: settings.issuer, audience: settings.audience, currentDate: at, clockTolerance: 0, requiredClaims: ['sub', 'sid', 'jti', 'iat', 'exp'] });
    const claims = z.object({ sub: z.uuid(), sid: z.uuid(), jti: z.uuid(), iat: z.number().int(), exp: z.number().int() }).parse(payload);
    if (claims.iat > at.getTime() / 1000 || claims.exp - claims.iat > settings.accessTtl || claims.exp <= claims.iat) throw unauthorized();
    return { userId: claims.sub, familyId: claims.sid };
  } catch { throw unauthorized(); }
}
export function createCsrf(settings: SessionSettings, at: Date) {
  const value = `${opaqueToken()}.${Math.floor(at.getTime() / 1000) + 3600}`;
  return `${value}.${tokenDigest(settings, 'csrf', value)}`;
}
export function validCsrf(settings: SessionSettings, token: string, at: Date) {
  const [nonce, expiry, signature, extra] = token.split('.');
  return !extra && /^[\w-]{43}$/.test(nonce ?? '') && /^\d{10}$/.test(expiry ?? '')
    && Number(expiry) > at.getTime() / 1000 && Number(expiry) <= at.getTime() / 1000 + 3600
    && constantTimeHashEqual(signature ?? '', tokenDigest(settings, 'csrf', `${nonce}.${expiry}`));
}
