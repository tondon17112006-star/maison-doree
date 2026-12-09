import { randomUUID } from 'node:crypto';
import { accountAllowedInEnvironment } from '../../deployment/staging.js';
import { compare, hash } from 'bcryptjs';
import { ZodError } from 'zod';
import { env } from '../../config/env.js';
import { getPrismaClient } from '../../config/prisma.js';
import type { Prisma, User } from '../../generated/prisma/client.js';
import { AppError } from '../../middlewares/error-handler.js';
import { databaseUnavailableError } from '../../services/database-error.js';
import { getAuthSettings } from '../auth/auth.config.js';
import { assertVerificationToken, constantTimeHashEqual, createVerificationToken, otpHash, randomOtp } from '../auth/auth.crypto.js';
import { acquireAuthLocks, authTransaction, requireAttemptBudget } from '../auth/auth.repository.js';
import { createOtpMessaging } from '../messaging/otp-outbox.js';
import { sessionSettings, type SessionSettings } from './session.config.js';
import { opaqueToken, signAccess, tokenDigest, unauthorized, verifyAccess } from './session.crypto.js';
import { loginSchema, resetPasswordSchema, resetRequestSchema, resetVerifySchema } from './session.validators.js';
import type { PublicUser, ResetReceipt, SessionActor, SessionContext, SessionOptions, SessionResult } from './session.types.js';

const DAY = 86400000;
const PURGE = { encryptedPayload: null, nonce: null, authTag: null };
let dummyHash: Promise<string> | undefined;
const badCredentials = () => new AppError(401, 'LOGIN_INVALID', 'Thông tin đăng nhập chưa đúng hoặc tài khoản chưa thể sử dụng.');
const badReset = () => new AppError(400, 'RESET_INVALID', 'Mã hoặc phiên đặt lại mật khẩu không hợp lệ, đã dùng hoặc hết hạn.');
export function usableUser(user: User | null): user is User {
  return Boolean(user && accountAllowedInEnvironment(user, { ...process.env, NODE_ENV: env.NODE_ENV }) && user.status === 'ACTIVE' && !user.deletedAt && ['CUSTOMER', 'STAFF', 'ADMIN'].includes(user.roleCode) && (user.emailVerifiedAt || user.phoneVerifiedAt));
}
export function publicUser(user: User, googleLinked: boolean): PublicUser {
  return { id: user.id, fullName: user.fullName, email: user.email, phone: user.phone, roleCode: user.roleCode as PublicUser['roleCode'], emailVerified: Boolean(user.emailVerifiedAt), phoneVerified: Boolean(user.phoneVerifiedAt), googleLinked, hasPassword: Boolean(user.passwordHash) };
}
export async function issueSession(tx: Prisma.TransactionClient, user: User, context: SessionContext, settings: SessionSettings, at: Date, familyId: string = randomUUID(), rootCreatedAt = at): Promise<SessionResult> {
  const refreshToken = opaqueToken();
  const refreshExpiresAt = new Date(Math.min(at.getTime() + settings.refreshDays * DAY, rootCreatedAt.getTime() + settings.absoluteDays * DAY));
  if (refreshExpiresAt <= at) throw unauthorized();
  await tx.refreshToken.create({ data: {
    userId: user.id, familyId, tokenHash: tokenDigest(settings, 'refresh', refreshToken), expiresAt: refreshExpiresAt, createdAt: at,
    ipHash: tokenDigest(settings, 'ip', context.ip), userAgentHash: tokenDigest(settings, 'ua', context.userAgent ?? ''),
  } });
  const googleLinked = Boolean(await tx.oAuthAccount.findFirst({ where: { userId: user.id, provider: 'GOOGLE' }, select: { id: true } }));
  return { user: publicUser(user, googleLinked), accessToken: await signAccess(settings, user.id, familyId, at), expiresAt: new Date(at.getTime() + settings.accessTtl * 1000).toISOString(), refreshToken, refreshExpiresAt };
}
async function safeRead<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); }
  catch (error) { if (error instanceof AppError || error instanceof ZodError) throw error; throw databaseUnavailableError(error); }
}
function unwrap<T>(result: T | AppError): T { if (result instanceof AppError) throw result; return result; }

export function createSessionService(options: SessionOptions = {}) {
  if ((options.db || options.source || options.now || options.messaging) && env.NODE_ENV !== 'test') throw new Error('Session test dependencies require NODE_ENV=test.');
  const source = options.source ?? process.env;
  const database = () => options.db ?? getPrismaClient();
  const now = options.now ?? (() => new Date());
  const messaging = options.messaging ?? createOtpMessaging();
  const config = () => sessionSettings(source);
  function keys(settings: SessionSettings, identifier: string, context: SessionContext) {
    return { identifierHash: tokenDigest(settings, 'identity', identifier), ipHash: tokenDigest(settings, 'ip', context.ip) };
  }
  async function audit(tx: Prisma.TransactionClient, userId: string, action: string, context: SessionContext) {
    await tx.auditLog.create({ data: { actorId: userId, action, entityType: 'User', entityId: userId, correlationId: context.requestId.slice(0, 100) } });
  }
  async function invalidateReset(tx: Prisma.TransactionClient, userId: string, at: Date) {
    const rows = await tx.oTPVerification.findMany({ where: { userId, purpose: 'RESET_PASSWORD', consumedAt: null }, select: { id: true } });
    await tx.oTPVerification.updateMany({ where: { userId, purpose: 'RESET_PASSWORD', consumedAt: null }, data: { consumedAt: at } });
    if (rows.length) await tx.outboxEvent.updateMany({ where: { aggregateType: 'OTPVerification', aggregateId: { in: rows.map(r => r.id) }, dispatchedAt: null }, data: { ...PURGE, dispatchedAt: at, leasedUntil: null, lastErrorCode: 'OTP_SUPERSEDED' } });
  }

  return {
    async login(raw: unknown, context: SessionContext) {
      const input = loginSchema.parse(raw);
      const settings = config();
      const db = database();
      const lookup = input.identifier.includes('@') ? { email: input.identifier } : { phone: input.identifier };
      const original = await safeRead(() => db.user.findFirst({ where: lookup }));
      dummyHash ??= hash(opaqueToken(), 12);
      const matches = await compare(input.password, original?.passwordHash ?? await dummyHash);
      const budget = keys(settings, input.identifier, context);
      const result = await authTransaction(db, async tx => {
        await acquireAuthLocks(tx, [`session:identity:${budget.identifierHash}`, `session:ip:${budget.ipHash}`, ...(original ? [`session:user:${original.id}`] : [])]);
        await requireAttemptBudget(tx, { ...budget, action: 'LOGIN', now: now(), perIp: 50, perIdentity: 15 });
        const user = original ? await tx.user.findUnique({ where: { id: original.id } }) : null;
        const at = now();
        const valid = matches && user?.passwordHash === original?.passwordHash && user?.status === 'ACTIVE' && !user.deletedAt && (!user.lockedUntil || user.lockedUntil <= at);
        await tx.authAttempt.create({ data: { ...budget, action: 'LOGIN', succeeded: Boolean(valid && usableUser(user)), userId: user?.id ?? null, createdAt: at } });
        if (!valid || !user) {
          if (user && (!user.lockedUntil || user.lockedUntil <= at)) {
            const count = (user.lockedUntil ? 0 : user.failedLoginCount) + 1;
            await tx.user.update({ where: { id: user.id }, data: { failedLoginCount: count, lockedUntil: count >= 5 ? new Date(at.getTime() + 15 * 60000) : null } });
          }
          return badCredentials();
        }
        if (!(input.identifier.includes('@') ? user.emailVerifiedAt : user.phoneVerifiedAt)) {
          return new AppError(403, 'CONTACT_VERIFICATION_REQUIRED', 'Hãy xác minh kênh đăng nhập trước. Bạn có thể tiếp tục xác minh qua trang đăng ký bằng mật khẩu gốc.');
        }
        if (!usableUser(user)) return badCredentials();
        await tx.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null } });
        const issued = await issueSession(tx, user, context, settings, at);
        await audit(tx, user.id, 'AUTH.LOGIN', context);
        return issued;
      });
      return unwrap(result);
    },
    async authenticate(accessToken: string): Promise<SessionActor> {
      const settings = config();
      const claims = await verifyAccess(settings, accessToken, now());
      return safeRead(async () => {
        const leaf = await database().refreshToken.findFirst({ where: { userId: claims.userId, familyId: claims.familyId, revokedAt: null, expiresAt: { gt: now() } }, include: { user: { include: { oauthAccounts: { where: { provider: 'GOOGLE' }, select: { id: true } } } } } });
        if (!leaf || leaf.expiresAt <= now() || !usableUser(leaf.user)) throw unauthorized();
        await verifyAccess(settings, accessToken, now());
        return { user: publicUser(leaf.user, leaf.user.oauthAccounts.length > 0), familyId: claims.familyId };
      });
    },
    async refresh(raw: string, context: SessionContext) {
      if (!/^[\w-]{43}$/.test(raw)) throw unauthorized();
      const settings = config();
      const db = database();
      const original = await safeRead(() => db.refreshToken.findUnique({ where: { tokenHash: tokenDigest(settings, 'refresh', raw) } }));
      if (!original) throw unauthorized();
      return unwrap(await authTransaction(db, async tx => {
        await acquireAuthLocks(tx, [`session:family:${original.familyId}`, `session:user:${original.userId}`]);
        const current = await tx.refreshToken.findUnique({ where: { id: original.id }, include: { user: true } });
        const at = now();
        if (!current) return unauthorized();
        if (current.revokedAt || current.replacedById) {
          await tx.refreshToken.updateMany({ where: { familyId: current.familyId, revokedAt: null }, data: { revokedAt: at } });
          await audit(tx, current.userId, 'AUTH.REFRESH_REUSE', context);
          return unauthorized();
        }
        if (current.expiresAt <= at || !usableUser(current.user)) return unauthorized();
        const root = await tx.refreshToken.findFirst({ where: { familyId: current.familyId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
        const issuedAt = now();
        if (!root || current.expiresAt <= issuedAt || root.createdAt.getTime() + settings.absoluteDays * DAY <= issuedAt.getTime()) return unauthorized();
        const issued = await issueSession(tx, current.user, context, settings, issuedAt, current.familyId, root.createdAt);
        const next = await tx.refreshToken.findUniqueOrThrow({ where: { tokenHash: tokenDigest(settings, 'refresh', issued.refreshToken) }, select: { id: true } });
        const consumed = await tx.refreshToken.updateMany({ where: { id: current.id, revokedAt: null, expiresAt: { gt: issuedAt } }, data: { revokedAt: issuedAt, lastUsedAt: issuedAt, replacedById: next.id } });
        if (consumed.count !== 1) throw unauthorized();
        return issued;
      }));
    },
    async logout(raw: string, context: SessionContext) {
      if (!/^[\w-]{43}$/.test(raw)) return;
      const settings = config();
      const db = database();
      const current = await safeRead(() => db.refreshToken.findUnique({ where: { tokenHash: tokenDigest(settings, 'refresh', raw) } }));
      if (!current) return;
      await authTransaction(db, async tx => {
        await acquireAuthLocks(tx, [`session:family:${current.familyId}`, `session:user:${current.userId}`]);
        await tx.refreshToken.updateMany({ where: { familyId: current.familyId, revokedAt: null }, data: { revokedAt: now() } });
        await audit(tx, current.userId, 'AUTH.LOGOUT', context);
      });
    },
    async logoutAll(actor: SessionActor, context: SessionContext) {
      await authTransaction(database(), async tx => {
        await acquireAuthLocks(tx, [`session:user:${actor.user.id}`]);
        await tx.refreshToken.updateMany({ where: { userId: actor.user.id, revokedAt: null }, data: { revokedAt: now() } });
        await audit(tx, actor.user.id, 'AUTH.LOGOUT_ALL', context);
      });
    },
    async requestReset(raw: unknown, context: SessionContext): Promise<ResetReceipt> {
      const { email } = resetRequestSchema.parse(raw);
      const settings = config();
      const auth = getAuthSettings(source);
      messaging.assertChannelConfigured('EMAIL');
      const budget = keys(settings, `reset:${email}`, context);
      const original = await safeRead(() => database().user.findFirst({ where: { email } }));
      return authTransaction(database(), async tx => {
        await acquireAuthLocks(tx, [`session:identity:${budget.identifierHash}`, `session:ip:${budget.ipHash}`, ...(original ? [`session:user:${original.id}`] : [])]);
        const at = now();
        await requireAttemptBudget(tx, { ...budget, action: 'RESET_PASSWORD', now: at, perIp: 40, perIdentity: 15 });
        const latest = await tx.oTPVerification.findFirst({ where: { purpose: 'RESET_PASSWORD', destinationNormalized: email }, orderBy: { createdAt: 'desc' } });
        if (latest && latest.resendAfter > at) throw new AppError(429, 'RESET_COOLDOWN', 'Vui lòng chờ 60 giây trước khi yêu cầu mã mới.');
        const requests = await tx.oTPVerification.count({ where: { purpose: 'RESET_PASSWORD', destinationNormalized: email, createdAt: { gte: new Date(at.getTime() - 3600000) } } });
        if (requests >= 3) throw new AppError(429, 'AUTH_RATE_LIMITED', 'Bạn đã yêu cầu quá nhiều lần. Vui lòng thử lại sau.');
        const current = original ? await tx.user.findUnique({ where: { id: original.id } }) : null;
        const user = usableUser(current) && current.emailVerifiedAt && current.passwordHash ? current : null;
        if (current) await invalidateReset(tx, current.id, at);
        const id = randomUUID();
        const code = randomOtp();
        const expiresAt = new Date(at.getTime() + 300000);
        const resendAfter = new Date(at.getTime() + 60000);
        await tx.oTPVerification.create({ data: { id, userId: user?.id ?? null, channel: 'EMAIL', purpose: 'RESET_PASSWORD', destinationNormalized: email, codeHmac: otpHash(auth.otpHmacKey, id, code), createdAt: at, expiresAt, resendAfter, maxAttempts: 5 } });
        if (user) await tx.outboxEvent.create({ data: messaging.createOtpOutboxData({ challengeId: id, channel: 'EMAIL', destination: email, code, expiresAt, purpose: 'RESET_PASSWORD' }) });
        await tx.authAttempt.create({ data: { ...budget, action: 'RESET_PASSWORD', succeeded: Boolean(user), userId: user?.id ?? null, createdAt: at } });
        return { challengeId: id, verificationToken: createVerificationToken(settings.refreshKey, id, expiresAt), expiresAt: expiresAt.toISOString(), resendAfter: resendAfter.toISOString(), message: 'Nếu email thuộc tài khoản có thể khôi phục, yêu cầu gửi mã đã được tiếp nhận. Vui lòng kiểm tra email; không chia sẻ mã.' };
      });
    },
    async verifyReset(raw: unknown, context: SessionContext) {
      const input = resetVerifySchema.parse(raw);
      const settings = config();
      const auth = getAuthSettings(source);
      assertVerificationToken(settings.refreshKey, input.challengeId, input.verificationToken, now());
      const original = await safeRead(() => database().oTPVerification.findUnique({ where: { id: input.challengeId } }));
      if (!original || original.purpose !== 'RESET_PASSWORD') throw badReset();
      const budget = keys(settings, `reset:${original.destinationNormalized}`, context);
      return unwrap(await authTransaction(database(), async tx => {
        await acquireAuthLocks(tx, [`session:challenge:${original.id}`, `session:identity:${budget.identifierHash}`, `session:ip:${budget.ipHash}`, ...(original.userId ? [`session:user:${original.userId}`] : [])]);
        await requireAttemptBudget(tx, { ...budget, action: 'RESET_PASSWORD', now: now(), perIp: 40, perIdentity: 15 });
        const row = await tx.oTPVerification.findUnique({ where: { id: original.id }, include: { user: true } });
        const at = now();
        assertVerificationToken(settings.refreshKey, input.challengeId, input.verificationToken, at);
        if (!row || row.purpose !== 'RESET_PASSWORD' || row.consumedAt || row.expiresAt <= at || row.attempts >= row.maxAttempts) return badReset();
        const correct = constantTimeHashEqual(row.codeHmac, otpHash(auth.otpHmacKey, row.id, input.code));
        await tx.oTPVerification.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
        await tx.authAttempt.create({ data: { ...budget, action: 'RESET_PASSWORD', succeeded: Boolean(correct && row.userId), userId: row.userId, createdAt: at } });
        if (!correct || !usableUser(row.user) || !row.user.emailVerifiedAt || row.user.email !== row.destinationNormalized || !row.user.passwordHash) return badReset();
        const consumed = await tx.oTPVerification.updateMany({ where: { id: row.id, consumedAt: null, expiresAt: { gt: at } }, data: { consumedAt: at } });
        if (consumed.count !== 1) throw badReset();
        await tx.outboxEvent.updateMany({ where: { aggregateType: 'OTPVerification', aggregateId: row.id, dispatchedAt: null }, data: { ...PURGE, dispatchedAt: at, leasedUntil: null, lastErrorCode: 'OTP_CONSUMED' } });
        await tx.passwordResetGrant.updateMany({ where: { userId: row.user.id, consumedAt: null }, data: { consumedAt: at } });
        const grant = opaqueToken();
        await tx.passwordResetGrant.create({ data: { userId: row.user.id, tokenHash: tokenDigest(settings, 'reset-grant', grant), createdAt: at, expiresAt: new Date(at.getTime() + 300000) } });
        return { grant, expiresAt: new Date(at.getTime() + 300000).toISOString() };
      }));
    },
    async resetPassword(raw: unknown, context: SessionContext) {
      const input = resetPasswordSchema.parse(raw);
      const settings = config();
      const db = database();
      const original = await safeRead(() => db.passwordResetGrant.findUnique({ where: { tokenHash: tokenDigest(settings, 'reset-grant', input.grant) } }));
      if (!original) throw badReset();
      const passwordHash = await hash(input.password, 12);
      return unwrap(await authTransaction(db, async tx => {
        await acquireAuthLocks(tx, [`session:grant:${original.id}`, `session:user:${original.userId}`]);
        const current = await tx.passwordResetGrant.findUnique({ where: { id: original.id }, include: { user: true } });
        const at = now();
        if (!current || current.consumedAt || current.expiresAt <= at || !usableUser(current.user)) return badReset();
        const consumed = await tx.passwordResetGrant.updateMany({ where: { id: current.id, consumedAt: null, expiresAt: { gt: at } }, data: { consumedAt: at } });
        if (consumed.count !== 1) throw badReset();
        await tx.user.update({ where: { id: current.userId }, data: { passwordHash, version: { increment: 1 }, failedLoginCount: 0, lockedUntil: null } });
        await tx.refreshToken.updateMany({ where: { userId: current.userId, revokedAt: null }, data: { revokedAt: at } });
        await tx.passwordResetGrant.updateMany({ where: { userId: current.userId, consumedAt: null }, data: { consumedAt: at } });
        await invalidateReset(tx, current.userId, at);
        await audit(tx, current.userId, 'AUTH.PASSWORD_RESET', context);
        return { message: 'Đã đặt lại mật khẩu và thu hồi các phiên cũ. Vui lòng đăng nhập lại.' };
      }));
    },
  };
}
export type SessionService = ReturnType<typeof createSessionService>;
