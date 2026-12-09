import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { compare } from 'bcryptjs';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { getPrismaClient } from '../../config/prisma.js';
import { AppError } from '../../middlewares/error-handler.js';
import { databaseUnavailableError } from '../../services/database-error.js';
import { constantTimeHashEqual } from '../auth/auth.crypto.js';
import { acquireAuthLocks, authTransaction, requireAttemptBudget } from '../auth/auth.repository.js';
import { readOutboxKey } from '../messaging/messaging.config.js';
import { googleSettings, sessionSettings } from './session.config.js';
import { opaqueToken, tokenDigest, unauthorized } from './session.crypto.js';
import { issueSession, usableUser } from './session.service.js';
import { assertRegistrationEnabled } from '../../deployment/staging.js';
import type { SessionActor, SessionContext, SessionOptions, SessionResult } from './session.types.js';

const jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'), { timeoutDuration: 10000, cooldownDuration: 30000 });
const badOAuth = () => new AppError(400, 'GOOGLE_FLOW_INVALID', 'Phiên Google không hợp lệ hoặc đã hết hạn. Vui lòng bắt đầu lại.');
export const googleIdentitySchema = z.object({ sub: z.string().min(1).max(200), email: z.email().max(320), email_verified: z.literal(true), nonce: z.string().min(20).max(128), name: z.string().max(150).optional() });
export async function verifyGoogleIdentityToken(token: string, clientId: string, at: Date, keys: JWTVerifyGetKey = jwks) {
  const result = await jwtVerify(token, keys, { algorithms: ['RS256'], issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: clientId, requiredClaims: ['exp', 'iat', 'sub', 'nonce', 'email', 'email_verified'], currentDate: at });
  if (Array.isArray(result.payload.aud) && result.payload.aud.length > 1 && result.payload.azp !== clientId) throw badOAuth();
  if ((result.payload.azp && result.payload.azp !== clientId) || typeof result.payload.iat !== 'number' || result.payload.iat > at.getTime() / 1000 + 30) throw badOAuth();
  return googleIdentitySchema.parse(result.payload);
}
const flowEnvelope = z.object({ verifier: z.string().regex(/^[\w-]{43}$/), userId: z.uuid().optional(), familyId: z.uuid().optional() }).strict();
export function createGoogleService(options: SessionOptions & { exchange?: (code: string, verifier: string) => Promise<z.infer<typeof googleIdentitySchema>> } = {}) {
  if ((options.db || options.source || options.now || options.exchange) && env.NODE_ENV !== 'test') throw new Error('Google test dependencies require NODE_ENV=test.');
  const source = options.source ?? process.env;
  const db = () => options.db ?? getPrismaClient();
  const now = options.now ?? (() => new Date());
  async function exchange(code: string, verifier: string) {
    if (options.exchange) return googleIdentitySchema.parse(await options.exchange(code, verifier));
    const google = googleSettings(source);
    try {
      const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code, client_id: google.clientId, client_secret: google.clientSecret, redirect_uri: google.callback, code_verifier: verifier, grant_type: 'authorization_code' }) });
      if (!response.ok) throw badOAuth();
      const body = z.object({ id_token: z.string().max(16000) }).parse(await response.json());
      return await verifyGoogleIdentityToken(body.id_token, google.clientId, now());
    } catch { throw new AppError(502, 'GOOGLE_TOKEN_INVALID', 'Chưa thể xác minh đăng nhập Google. Vui lòng thử lại.'); }
  }
  return {
    async start(context: SessionContext, link?: { actor: SessionActor; password: string }) {
      const google = googleSettings(source);
      const settings = sessionSettings(source);
      const key = readOutboxKey(source);
      const id = randomUUID(), state = opaqueToken(), nonceValue = opaqueToken(), verifier = opaqueToken(), binding = opaqueToken();
      const ipHash = tokenDigest(settings, 'ip', context.ip);
      const identityHash = tokenDigest(settings, 'identity', `oauth:${link?.actor.user.id ?? context.ip}`);
      if (link) {
        const user = await db().user.findUnique({ where: { id: link.actor.user.id } }).catch(error => { throw databaseUnavailableError(error); });
        if (!usableUser(user) || !user.passwordHash || !await compare(link.password, user.passwordHash)) throw new AppError(401, 'REAUTH_REQUIRED', 'Cần nhập lại mật khẩu hiện tại để liên kết Google.');
      }
      const nonce = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key.key, nonce);
      cipher.setAAD(Buffer.from(`MaisonDoree:OAuth:v1:${id}`));
      const encrypted = Buffer.concat([cipher.update(JSON.stringify({ verifier, ...(link ? { userId: link.actor.user.id, familyId: link.actor.familyId } : {}) })), cipher.final()]);
      await authTransaction(db(), async tx => {
        await acquireAuthLocks(tx, [`session:ip:${ipHash}`, `session:identity:${identityHash}`]);
        const at = now();
        await requireAttemptBudget(tx, { action: 'OAUTH', ipHash, identifierHash: identityHash, now: at, perIp: 20, perIdentity: 10 });
        await tx.authAttempt.create({ data: { action: 'OAUTH', ipHash, identifierHash: identityHash, succeeded: false, userId: link?.actor.user.id ?? null, createdAt: at } });
        await tx.oAuthFlow.create({ data: { id, stateHash: tokenDigest(settings, 'oauth-state', state), nonceHash: tokenDigest(settings, 'oauth-nonce', nonceValue), browserBindingHash: tokenDigest(settings, 'oauth-binding', binding), encryptedPkceVerifier: new Uint8Array(encrypted), encryptionKeyId: key.keyId, nonce: new Uint8Array(nonce), authTag: new Uint8Array(cipher.getAuthTag()), createdAt: at, expiresAt: new Date(at.getTime() + 300000) } });
      });
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.search = new URLSearchParams({ client_id: google.clientId, redirect_uri: google.callback, response_type: 'code', scope: 'openid email profile', code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', state, nonce: nonceValue }).toString();
      return { authorizationUrl: url.href, binding };
    },
    async callback(code: string, state: string, binding: string, context: SessionContext): Promise<{ linked: boolean; session?: SessionResult }> {
      googleSettings(source);
      if (!/^[\w-]{43}$/.test(state) || !/^[\w-]{43}$/.test(binding) || !code || code.length > 4096) throw badOAuth();
      const settings = sessionSettings(source);
      const envelope = await authTransaction(db(), async tx => {
        const stateHash = tokenDigest(settings, 'oauth-state', state);
        await acquireAuthLocks(tx, [`session:oauth:${stateHash}`]);
        const row = await tx.oAuthFlow.findUnique({ where: { stateHash } });
        if (!row || row.consumedAt || row.expiresAt <= now() || !constantTimeHashEqual(row.browserBindingHash, tokenDigest(settings, 'oauth-binding', binding)) || !row.encryptedPkceVerifier || !row.nonce || !row.authTag) throw badOAuth();
        const key = readOutboxKey(source);
        if (row.encryptionKeyId !== key.keyId) throw badOAuth();
        let payload: z.infer<typeof flowEnvelope>;
        try {
          const decipher = createDecipheriv('aes-256-gcm', key.key, row.nonce);
          decipher.setAAD(Buffer.from(`MaisonDoree:OAuth:v1:${row.id}`));
          decipher.setAuthTag(Buffer.from(row.authTag));
          payload = flowEnvelope.parse(JSON.parse(Buffer.concat([decipher.update(row.encryptedPkceVerifier), decipher.final()]).toString()));
        } catch { throw badOAuth(); }
        await tx.oAuthFlow.update({ where: { id: row.id }, data: { consumedAt: now(), encryptedPkceVerifier: null, nonce: null, authTag: null } });
        return { ...payload, nonceHash: row.nonceHash, expiresAt: row.expiresAt };
      });
      // Consume state before exchanging the authorization code. Never retry a consumed flow.
      const identity = await exchange(code, envelope.verifier);
      if (!constantTimeHashEqual(envelope.nonceHash, tokenDigest(settings, 'oauth-nonce', identity.nonce)) || envelope.expiresAt <= now()) throw badOAuth();
      const email = identity.email.trim().toLowerCase();
      return authTransaction(db(), async tx => {
        await acquireAuthLocks(tx, [`session:google:${identity.sub}`, `session:email:${tokenDigest(settings, 'identity', email)}`, ...(envelope.userId ? [`session:user:${envelope.userId}`] : [])]);
        const at = now();
        if (envelope.expiresAt <= at) throw badOAuth();
        const account = await tx.oAuthAccount.findUnique({ where: { provider_providerSubject: { provider: 'GOOGLE', providerSubject: identity.sub } }, include: { user: true } });
        if (envelope.userId) {
          if (!envelope.familyId) throw badOAuth();
          const user = await tx.user.findUnique({ where: { id: envelope.userId } });
          const leaf = await tx.refreshToken.findFirst({ where: { userId: envelope.userId, familyId: envelope.familyId, revokedAt: null, expiresAt: { gt: at } } });
          if (!usableUser(user) || !leaf) throw unauthorized();
          if (account && account.userId !== user.id) throw new AppError(409, 'GOOGLE_LINK_CONFLICT', 'Tài khoản Google đã được liên kết với một tài khoản khác.');
          if (!account) await tx.oAuthAccount.create({ data: { provider: 'GOOGLE', providerSubject: identity.sub, userId: user.id } });
          await tx.auditLog.create({ data: { actorId: user.id, action: 'AUTH.GOOGLE_LINK', entityType: 'User', entityId: user.id, correlationId: context.requestId } });
          return { linked: true };
        }
        let user = account?.user;
        if (!user) {
          if (await tx.user.findFirst({ where: { email } })) throw new AppError(409, 'GOOGLE_LINK_REQUIRED', 'Email đã có tài khoản. Hãy đăng nhập bằng mật khẩu rồi liên kết Google trong trang tài khoản.');
          assertRegistrationEnabled();
          user = await tx.user.create({ data: { email, fullName: identity.name?.replace(/[<>\p{Cc}]/gu, '').trim() || 'Khách Maison Dorée', roleCode: 'CUSTOMER', emailVerifiedAt: at, status: 'ACTIVE', passwordHash: null } });
          await tx.oAuthAccount.create({ data: { provider: 'GOOGLE', providerSubject: identity.sub, userId: user.id } });
        }
        if (!usableUser(user)) throw unauthorized();
        // Existing provider users are locked before session issue, just like password login/reset.
        await acquireAuthLocks(tx, [`session:user:${user.id}`]);
        const fresh = await tx.user.findUnique({ where: { id: user.id } });
        if (!usableUser(fresh)) throw unauthorized();
        const session = await issueSession(tx, fresh, context, settings, now());
        await tx.auditLog.create({ data: { actorId: user.id, action: 'AUTH.GOOGLE_LOGIN', entityType: 'User', entityId: user.id, correlationId: context.requestId } });
        return { linked: false, session };
      });
    },
  };
}
export type GoogleService = ReturnType<typeof createGoogleService>;
