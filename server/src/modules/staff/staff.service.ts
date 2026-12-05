import { randomUUID } from 'node:crypto';
import { compare, hash } from 'bcryptjs';
import { env } from '../../config/env.js';
import { getPrismaClient } from '../../config/prisma.js';
import type { Prisma, User } from '../../generated/prisma/client.js';
import { AppError } from '../../middlewares/error-handler.js';
import { getAuthSettings } from '../auth/auth.config.js';
import { assertVerificationToken, constantTimeHashEqual, createVerificationToken, keyedHash, otpHash, randomOtp } from '../auth/auth.crypto.js';
import { acquireAuthLocks, authTransaction, requireAttemptBudget } from '../auth/auth.repository.js';
import { createOtpMessaging, type OtpMessaging } from '../messaging/otp-outbox.js';
import { sessionSettings } from '../session/session.config.js';
import { tokenDigest } from '../session/session.crypto.js';
import { usableUser } from '../session/session.service.js';
import type { SessionActor, SessionContext, SessionDatabase } from '../session/session.types.js';
import { acceptInvitationSchema, staffInviteSchema, staffQuerySchema, staffResendSchema, staffUpdateSchema } from './staff.validators.js';

const PURGE = { encryptedPayload: null, nonce: null, authTag: null };
const unavailable = () => new AppError(400, 'INVITATION_INVALID', 'Lời mời hoặc mã không hợp lệ, đã dùng, bị thu hồi hoặc hết hạn. Liên hệ quản trị viên để nhận lời mời mới.');
const denied = () => new AppError(403, 'STAFF_ADMIN_REQUIRED', 'Cần quản trị viên đang hoạt động và mật khẩu quản trị hợp lệ.');
const stale = () => new AppError(409, 'STAFF_STALE', 'Tài khoản đã thay đổi. Tải lại danh sách trước khi thao tác.');
const safe = (user: User) => ({ id: user.id, fullName: user.fullName, email: user.email, phone: user.phone, roleCode: user.roleCode, status: user.status, emailVerified: Boolean(user.emailVerifiedAt), hasPassword: Boolean(user.passwordHash), isDemo: user.isDemo, version: user.version });
function invitationKey(source: Record<string, string | undefined>, role: string) { return Buffer.from(keyedHash(getAuthSettings(source).verificationTokenKey, 'maison:internal-invitation:key:v1', role), 'hex'); }
export async function revokeInvitations(tx: Prisma.TransactionClient, userId: string, at: Date) {
  const rows = await tx.oTPVerification.findMany({ where: { userId, purpose: 'LINK_CONTACT', consumedAt: null }, select: { id: true } });
  await tx.oTPVerification.updateMany({ where: { userId, purpose: 'LINK_CONTACT', consumedAt: null }, data: { consumedAt: at } });
  if (rows.length) await tx.outboxEvent.updateMany({ where: { aggregateType: 'OTPVerification', aggregateId: { in: rows.map(r => r.id) }, dispatchedAt: null }, data: { ...PURGE, dispatchedAt: at, leasedUntil: null, lastErrorCode: 'OTP_SUPERSEDED' } });
}
export async function queueInternalInvitation(tx: Prisma.TransactionClient, user: User, messaging: OtpMessaging, source: Record<string, string | undefined>, at: Date) {
  if (!user.email || user.roleCode !== 'STAFF' || user.emailVerifiedAt || user.passwordHash || user.status !== 'ACTIVE') throw unavailable();
  const latest = await tx.oTPVerification.findFirst({ where: { userId: user.id, purpose: 'LINK_CONTACT' }, orderBy: { createdAt: 'desc' } });
  if (latest && latest.resendAfter > at) throw new AppError(429, 'INVITATION_COOLDOWN', 'Chờ ít nhất 60 giây trước khi gửi lời mời mới.');
  if (await tx.oTPVerification.count({ where: { userId: user.id, purpose: 'LINK_CONTACT', createdAt: { gte: new Date(at.getTime() - 3600000) } } }) >= 3) throw new AppError(429, 'INVITATION_LIMIT', 'Tối đa 3 lời mời mỗi giờ cho một tài khoản.');
  await revokeInvitations(tx, user.id, at);
  const id = randomUUID(), code = randomOtp(), expiresAt = new Date(at.getTime() + 15 * 60000);
  const invitationToken = createVerificationToken(invitationKey(source, user.roleCode), id, expiresAt);
  await tx.oTPVerification.create({ data: { id, userId: user.id, channel: 'EMAIL', purpose: 'LINK_CONTACT', destinationNormalized: user.email, codeHmac: otpHash(getAuthSettings(source).otpHmacKey, id, code), expiresAt, resendAfter: new Date(at.getTime() + 60000), createdAt: at, maxAttempts: 5 } });
  await tx.outboxEvent.create({ data: messaging.createOtpOutboxData({ challengeId: id, channel: 'EMAIL', destination: user.email, code, expiresAt, purpose: 'STAFF_INVITE', invitationToken }) });
  return { deliveryStatus: 'QUEUED' as const, expiresAt: expiresAt.toISOString(), message: 'Lời mời đã được xếp hàng. Chỉ xác nhận SMTP tiếp nhận khi worker gửi thành công.' };
}
export interface StaffOptions { db?: SessionDatabase; messaging?: OtpMessaging; source?: Record<string, string | undefined>; now?: () => Date }
export function createStaffService(options: StaffOptions = {}) {
  if (Object.keys(options).length && env.NODE_ENV !== 'test') throw new Error('Staff test dependencies require NODE_ENV=test');
  const db = () => options.db ?? getPrismaClient(), source = options.source ?? process.env, clock = options.now ?? (() => new Date());
  const messaging = options.messaging ?? createOtpMessaging();
  async function administrator(tx: Prisma.TransactionClient, actor: SessionActor) {
    const user = await tx.user.findUnique({ where: { id: actor.user.id } });
    if (!usableUser(user) || user.roleCode !== 'ADMIN') throw denied();
    return user;
  }
  async function audit(tx: Prisma.TransactionClient, actorId: string, user: User, action: string, context: SessionContext, before?: User, reason?: string) {
    await tx.auditLog.create({ data: { actorId, action: `ACCOUNTS.${action}`, entityType: 'User', entityId: user.id, beforeJson: before ? JSON.stringify(safe(before)) : null, afterJson: JSON.stringify(safe(user)), reason: reason ?? null, correlationId: context.requestId.slice(0, 100) } });
  }
  async function mutate<T>(actor: SessionActor, password: string, context: SessionContext, resources: string[], work: (tx: Prisma.TransactionClient) => Promise<T>) {
    const original = await db().user.findUnique({ where: { id: actor.user.id } });
    const matches = Boolean(original?.passwordHash) && await compare(password, original!.passwordHash!);
    const settings = sessionSettings(source), identifierHash = tokenDigest(settings, 'staff-admin', actor.user.id), ipHash = tokenDigest(settings, 'staff-ip', context.ip);
    const result = await authTransaction(db(), async tx => {
      await acquireAuthLocks(tx, [`session:user:${actor.user.id}`, `staff:admin:${actor.user.id}`, ...resources]);
      const admin = await administrator(tx, actor), at = clock();
      await requireAttemptBudget(tx, { identifierHash, ipHash, action: 'LOGIN', now: at, perIdentity: 60, perIp: 120 });
      const valid = matches && admin.passwordHash === original?.passwordHash;
      await tx.authAttempt.create({ data: { userId: admin.id, identifierHash, ipHash, action: 'LOGIN', succeeded: valid, createdAt: at } });
      if (!valid) return denied(); // Commit failed reauthentication budget.
      return work(tx);
    });
    if (result instanceof AppError) throw result;
    return result;
  }
  return {
    async list(raw: unknown, actor: SessionActor) {
      const q = staffQuerySchema.parse(raw);
      return authTransaction(db(), async tx => {
        await administrator(tx, actor);
        const where: Prisma.UserWhereInput = { roleCode: q.roleCode, deletedAt: null, ...(q.status ? { status: q.status } : {}), ...(q.q ? { OR: [{ email: { contains: q.q } }, { fullName: { contains: q.q } }, { phone: { contains: q.q } }] } : {}) };
        const rows = await tx.user.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize });
        const data = await Promise.all(rows.map(async user => {
          const invite = await tx.oTPVerification.findFirst({ where: { userId: user.id, purpose: 'LINK_CONTACT' }, orderBy: { createdAt: 'desc' } });
          const event = invite ? await tx.outboxEvent.findFirst({ where: { aggregateType: 'OTPVerification', aggregateId: invite.id, eventType: 'AUTH_OTP' }, select: { dispatchedAt: true, lastErrorCode: true } }) : null;
          const deliveryStatus = invite ? invite.consumedAt || invite.expiresAt <= clock() || invite.attempts >= invite.maxAttempts ? 'EXPIRED' : event?.lastErrorCode ? 'FAILED' : event?.dispatchedAt ? 'SENT' : 'QUEUED' : null;
          return { ...safe(user), invitation: invite ? { deliveryStatus, expiresAt: invite.expiresAt.toISOString(), resendAfter: invite.resendAfter.toISOString() } : null };
        }));
        return { data, total: await tx.user.count({ where }), page: q.page, pageSize: q.pageSize };
      });
    },
    async invite(raw: unknown, actor: SessionActor, context: SessionContext) {
      const input = staffInviteSchema.parse(raw);
      messaging.assertChannelConfigured('EMAIL');
      const identity = keyedHash(getAuthSettings(source).otpHmacKey, 'maison-doree:identity-rate:v1', input.email);
      return mutate(actor, input.adminPassword, context, [`auth:identity:${identity}`, `session:email:${tokenDigest(sessionSettings(source), 'identity', input.email)}`], async tx => {
        if (await tx.user.findFirst({ where: { email: input.email } })) throw new AppError(409, 'STAFF_EMAIL_EXISTS', 'Email đã có tài khoản. Không tự chuyển đổi hoặc ghi đè tài khoản hiện có.');
        const user = await tx.user.create({ data: { fullName: input.fullName, email: input.email, roleCode: 'STAFF', passwordHash: null, emailVerifiedAt: null } });
        const receipt = await queueInternalInvitation(tx, user, messaging, source, clock());
        await audit(tx, actor.user.id, user, 'STAFF_INVITE', context);
        return { user: safe(user), ...receipt };
      });
    },
    async resend(id: string, raw: unknown, actor: SessionActor, context: SessionContext) {
      const input = staffResendSchema.parse(raw); messaging.assertChannelConfigured('EMAIL');
      return mutate(actor, input.adminPassword, context, [`session:user:${id}`], async tx => {
        const user = await tx.user.findFirst({ where: { id, deletedAt: null, roleCode: 'STAFF' } });
        if (!user) throw new AppError(404, 'STAFF_NOT_FOUND', 'Không tìm thấy nhân viên.');
        if (user.version !== input.version) throw stale();
        const receipt = await queueInternalInvitation(tx, user, messaging, source, clock());
        const updated = await tx.user.update({ where: { id }, data: { version: { increment: 1 } } });
        await audit(tx, actor.user.id, updated, 'STAFF_REINVITE', context, user);
        return { user: safe(updated), ...receipt };
      });
    },
    async update(id: string, raw: unknown, actor: SessionActor, context: SessionContext) {
      const { adminPassword, version, reason, ...changes } = staffUpdateSchema.parse(raw);
      return mutate(actor, adminPassword, context, [`session:user:${id}`], async tx => {
        const user = await tx.user.findFirst({ where: { id, deletedAt: null } });
        if (!user || user.roleCode === 'ADMIN' || user.id === actor.user.id) throw new AppError(403, 'ADMIN_TARGET_FORBIDDEN', 'Không quản lý hoặc cấp quyền ADMIN qua chức năng nhân viên.');
        if (user.version !== version) throw stale();
        if (changes.roleCode === 'STAFF' && user.roleCode !== 'STAFF' && (!user.emailVerifiedAt || !user.email || !user.passwordHash)) throw new AppError(409, 'STAFF_VERIFIED_EMAIL_REQUIRED', 'Chỉ cấp STAFF cho tài khoản đã xác minh email và thiết lập mật khẩu.');
        const updated = await tx.user.update({ where: { id }, data: { ...(changes.fullName !== undefined ? { fullName: changes.fullName } : {}), ...(changes.status !== undefined ? { status: changes.status } : {}), ...(changes.roleCode !== undefined ? { roleCode: changes.roleCode } : {}), version: { increment: 1 } } });
        const at = clock();
        await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: at } });
        await tx.passwordResetGrant.updateMany({ where: { userId: id, consumedAt: null }, data: { consumedAt: at } });
        await revokeInvitations(tx, id, at);
        await audit(tx, actor.user.id, updated, 'STAFF_UPDATE', context, user, reason);
        return safe(updated);
      });
    },
    async accept(raw: unknown, context: SessionContext) {
      const input = acceptInvitationSchema.parse(raw), settings = sessionSettings(source), auth = getAuthSettings(source);
      const original = await db().oTPVerification.findUnique({ where: { id: input.challengeId } });
      if (!original?.userId || original.purpose !== 'LINK_CONTACT') throw unavailable();
      const passwordHash = await hash(input.password, 12);
      const identifierHash = tokenDigest(settings, 'staff-invite', original.userId), ipHash = tokenDigest(settings, 'staff-ip', context.ip);
      const result = await authTransaction(db(), async tx => {
        await acquireAuthLocks(tx, [`session:user:${original.userId}`, `staff:challenge:${original.id}`, `staff:ip:${ipHash}`]);
        await requireAttemptBudget(tx, { identifierHash, ipHash, action: 'OTP_CONFIRM', now: clock(), perIp: 30, perIdentity: 15 });
        const row = await tx.oTPVerification.findUnique({ where: { id: original.id }, include: { user: true } });
        const at = clock();
        if (!row?.user || row.purpose !== 'LINK_CONTACT' || row.channel !== 'EMAIL' || row.consumedAt || row.expiresAt <= at || row.attempts >= row.maxAttempts || row.user.roleCode !== 'STAFF' || row.user.status !== 'ACTIVE' || row.user.deletedAt || row.user.email !== row.destinationNormalized || row.user.emailVerifiedAt || row.user.passwordHash) return unavailable();
        try { assertVerificationToken(invitationKey(source, row.user.roleCode), row.id, input.verificationToken, at); } catch { return unavailable(); }
        const valid = constantTimeHashEqual(row.codeHmac, otpHash(auth.otpHmacKey, row.id, input.code));
        await tx.oTPVerification.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
        await tx.authAttempt.create({ data: { userId: row.user.id, identifierHash, ipHash, action: 'OTP_CONFIRM', succeeded: valid, createdAt: at } });
        if (!valid) return unavailable();
        // Recheck expiry after acquiring locks and budget I/O, then atomically consume.
        const acceptedAt = clock();
        if (row.expiresAt <= acceptedAt) return unavailable();
        const used = await tx.oTPVerification.updateMany({ where: { id: row.id, consumedAt: null, expiresAt: { gt: acceptedAt } }, data: { consumedAt: acceptedAt } });
        if (used.count !== 1) throw unavailable();
        const updated = await tx.user.update({ where: { id: row.user.id }, data: { passwordHash, emailVerifiedAt: acceptedAt, failedLoginCount: 0, lockedUntil: null, version: { increment: 1 } } });
        await tx.refreshToken.updateMany({ where: { userId: row.user.id, revokedAt: null }, data: { revokedAt: acceptedAt } });
        await revokeInvitations(tx, row.user.id, acceptedAt);
        await tx.outboxEvent.updateMany({ where: { aggregateType: 'OTPVerification', aggregateId: row.id, dispatchedAt: null }, data: { ...PURGE, dispatchedAt: acceptedAt, leasedUntil: null, lastErrorCode: 'OTP_CONSUMED' } });
        await audit(tx, row.user.id, updated, 'INVITATION_ACCEPTED', context);
        return { message: 'Đã xác minh email và thiết lập mật khẩu. Vui lòng đăng nhập.' };
      });
      if (result instanceof AppError) throw result;
      return result;
    },
  };
}
export type StaffService = ReturnType<typeof createStaffService>;
