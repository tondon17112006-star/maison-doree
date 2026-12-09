import { randomUUID } from 'node:crypto';
import { assertRegistrationEnabled } from '../../deployment/staging.js';
import { compare, hash } from 'bcryptjs';
import { getPrismaClient } from '../../config/prisma.js';
import { env } from '../../config/env.js';
import { AppError } from '../../middlewares/error-handler.js';
import type { OTPVerification, Prisma } from '../../generated/prisma/client.js';
import { assertChannelConfigured, createOtpOutboxData, dispatchOtpOutbox } from '../messaging/otp-outbox.js';
import { getAuthSettings, type AuthSettings } from './auth.config.js';
import { assertVerificationToken, constantTimeHashEqual, createVerificationToken, keyedHash, maskDestination, otpHash, randomOtp } from './auth.crypto.js';
import { acquireAuthLocks, authTransaction, requireAttemptBudget } from './auth.repository.js';
import type { AuthContext, AuthService, AuthServiceOptions, DeliveryStatus, VerificationDto } from './auth.types.js';
import { challengeSchema, registrationSchema, verifyOtpSchema, type ChallengeInput } from './auth.validators.js';

const userVerificationSelect = { id: true, roleCode: true, status: true, deletedAt: true, email: true, phone: true, emailVerifiedAt: true, phoneVerifiedAt: true } as const;
type ChallengeWithUser = Prisma.OTPVerificationGetPayload<{ include: { user: { select: typeof userVerificationSelect } } }>;

function unavailable(): AppError { return new AppError(400, 'OTP_UNAVAILABLE', 'Mã xác thực không còn hiệu lực. Vui lòng yêu cầu mã mới.'); }
function invalidCode(): AppError { return new AppError(400, 'OTP_INVALID', 'Mã xác thực chưa đúng hoặc không còn hiệu lực.'); }

function isVerified(row: ChallengeWithUser): boolean {
  if (!row.user || row.user.roleCode !== 'CUSTOMER' || row.user.status !== 'ACTIVE' || row.user.deletedAt) return false;
  return row.channel === 'EMAIL'
    ? row.user.email === row.destinationNormalized && Boolean(row.user.emailVerifiedAt)
    : row.user.phone === row.destinationNormalized && Boolean(row.user.phoneVerifiedAt);
}

function dto(row: OTPVerification, deliveryStatus: DeliveryStatus, verified: boolean, token?: string): VerificationDto {
  const channel = row.channel === 'EMAIL' ? 'EMAIL' : 'SMS';
  let message = 'Yêu cầu xác thực đã được tiếp nhận. Vui lòng kiểm tra kênh liên hệ của bạn.';
  if (deliveryStatus === 'SENT') message = 'Nhà cung cấp đã tiếp nhận mã xác thực. Vui lòng kiểm tra email hoặc tin nhắn.';
  if (deliveryStatus === 'FAILED') message = 'Chưa gửi được mã xác thực. Yêu cầu đã được lưu để thử lại; bạn có thể gửi lại sau thời gian chờ.';
  if (deliveryStatus === 'EXPIRED') message = 'Mã xác thực đã hết hạn. Vui lòng yêu cầu mã mới.';
  if (verified) message = 'Xác thực thành công. Tài khoản khách hàng đã xác minh kênh liên hệ.';
  return {
    challengeId: row.id, ...(token ? { verificationToken: token } : {}), channel,
    maskedDestination: maskDestination(channel, row.destinationNormalized), expiresAt: row.expiresAt.toISOString(),
    resendAfter: row.resendAfter.toISOString(), deliveryStatus, verified, message,
  };
}

async function deliveryState(tx: Prisma.TransactionClient, row: OTPVerification, now: Date): Promise<DeliveryStatus> {
  if (row.consumedAt || row.attempts >= row.maxAttempts || row.expiresAt <= now) return 'EXPIRED';
  const event = await tx.outboxEvent.findFirst({ where: { aggregateType: 'OTPVerification', aggregateId: row.id, eventType: 'AUTH_OTP' }, orderBy: { createdAt: 'desc' }, select: { dispatchedAt: true, lastErrorCode: true, attempts: true } });
  if (row.expiresAt <= now) return 'EXPIRED';
  if (event?.dispatchedAt && !event.lastErrorCode) return 'SENT';
  if (event?.lastErrorCode && event.attempts > 0) return 'FAILED';
  return 'QUEUED';
}

export function assertVerifiedCustomer(user: { roleCode: string; status: string; deletedAt: Date | null; emailVerifiedAt: Date | null; phoneVerifiedAt: Date | null } | null): void {
  if (!user || user.roleCode !== 'CUSTOMER' || user.status !== 'ACTIVE' || user.deletedAt || (!user.emailVerifiedAt && !user.phoneVerifiedAt)) {
    throw new AppError(403, 'VERIFIED_CUSTOMER_REQUIRED', 'Bạn cần đăng nhập tài khoản khách hàng đã xác minh để sử dụng chức năng này.');
  }
}

export function createAuthService(options: AuthServiceOptions = {}): AuthService {
  if ((options.messaging || options.settings || options.now) && env.NODE_ENV !== 'test') throw new Error('Auth test dependencies are only permitted with NODE_ENV=test.');
  const messaging = options.messaging ?? { assertChannelConfigured, createOtpOutboxData, dispatchOtpOutbox };
  const database = () => options.db ?? getPrismaClient();
  const settings = () => options.settings ?? getAuthSettings();
  const now = () => options.now?.() ?? new Date();

  function capability(input: ChallengeInput, config: AuthSettings, at: Date): void {
    assertVerificationToken(config.verificationTokenKey, input.challengeId, input.verificationToken, at);
  }
  function identifiers(config: AuthSettings, destination: string, context: AuthContext) {
    return { identifierHash: keyedHash(config.otpHmacKey, 'maison-doree:identity-rate:v1', destination), ipHash: keyedHash(config.otpHmacKey, 'maison-doree:ip-rate:v1', context.ip) };
  }
  async function newChallenge(tx: Prisma.TransactionClient, args: { config: AuthSettings; at: Date; channel: 'EMAIL' | 'SMS'; destination: string; userId: string | null }) {
    const id = randomUUID();
    const code = randomOtp();
    const row = await tx.oTPVerification.create({ data: {
      id, userId: args.userId, channel: args.channel, purpose: 'REGISTER', destinationNormalized: args.destination,
      codeHmac: otpHash(args.config.otpHmacKey, id, code), expiresAt: new Date(args.at.getTime() + args.config.otpTtlSeconds * 1000),
      resendAfter: new Date(args.at.getTime() + args.config.cooldownSeconds * 1000), maxAttempts: args.config.maxAttempts, createdAt: args.at,
    } });
    const event = messaging.createOtpOutboxData({ challengeId: row.id, channel: args.channel, destination: args.destination, code, expiresAt: row.expiresAt });
    await tx.outboxEvent.create({ data: event });
    return { row, outboxId: event.id };
  }
  async function load(input: ChallengeInput, config: AuthSettings, at: Date): Promise<ChallengeWithUser> {
    capability(input, config, at);
    const row = await authTransaction(database(), tx => tx.oTPVerification.findUnique({ where: { id: input.challengeId }, include: { user: { select: userVerificationSelect } } }));
    if (!row || row.purpose !== 'REGISTER') throw new AppError(404, 'VERIFICATION_NOT_FOUND', 'Không tìm thấy phiên xác thực hợp lệ.');
    return row;
  }
  function queuedReceipt(result: { row: OTPVerification; outboxId: string }, config: AuthSettings): VerificationDto {
    // Return the capability before SMTP I/O. Waiting here could time out the
    // browser after commit and strand the user without a verification token.
    // The durable worker performs delivery; status polling reports its result.
    const token = createVerificationToken(config.verificationTokenKey, result.row.id, new Date(result.row.createdAt.getTime() + config.verificationTokenTtlSeconds * 1000));
    return dto(result.row, 'QUEUED', false, token);
  }

  return {
    async register(raw, context) {
      assertRegistrationEnabled();
      const input = registrationSchema.parse(raw);
      const config = settings();
      const channel = input.email ? 'EMAIL' : 'SMS';
      const destination = input.email ?? input.phone!;
      messaging.assertChannelConfigured(channel);
      // Equal-cost hashing for existing/new identities avoids a cheap timing
      // distinction. The HTTP limiter runs before this CPU work.
      const passwordHash = await hash(input.password, 12);
      const at = now();
      const keys = identifiers(config, destination, context);
      const result = await authTransaction(database(), async tx => {
        await acquireAuthLocks(tx, [`auth:identity:${keys.identifierHash}`, `auth:ip:${keys.ipHash}`]);
        await requireAttemptBudget(tx, { ...keys, action: 'REGISTER', now: at, perIp: 10, perIdentity: 3 });
        const existing = await tx.user.findFirst({ where: input.email ? { email: destination } : { phone: destination }, select: { id: true, roleCode: true, status: true, deletedAt: true, passwordHash: true, emailVerifiedAt: true, phoneVerifiedAt: true } });
        // An owner who lost the capability can restart using their ORIGINAL
        // password, then must still prove contact ownership with a new OTP.
        // Always compare a hash to avoid a new cheap identity timing oracle.
        const passwordMatches = await compare(input.password, existing?.passwordHash ?? passwordHash);
        const recoverable = existing && Boolean(existing.passwordHash) && passwordMatches && existing.roleCode === 'CUSTOMER'
          && existing.status === 'ACTIVE' && !existing.deletedAt
          && !(channel === 'EMAIL' ? existing.emailVerifiedAt : existing.phoneVerifiedAt);
        // Do not alter existing profile/passwords or disclose account roles.
        // A duplicate without recovery proof receives a no-user decoy.
        const user = existing ? (recoverable ? { id: existing.id } : null) : await tx.user.create({ data: {
          fullName: input.fullName, ...(channel === 'EMAIL' ? { email: destination } : { phone: destination }), passwordHash,
          roleCode: 'CUSTOMER', emailVerifiedAt: null, phoneVerifiedAt: null,
        }, select: { id: true } });
        const issuedAt = now();
        if (recoverable && user) {
          const prior = await tx.oTPVerification.findMany({ where: { userId: user.id, purpose: 'REGISTER', destinationNormalized: destination, consumedAt: null }, select: { id: true } });
          const ids = prior.map(row => row.id);
          if (ids.length) {
            await tx.oTPVerification.updateMany({ where: { id: { in: ids }, consumedAt: null }, data: { consumedAt: issuedAt } });
            await tx.outboxEvent.updateMany({ where: { aggregateType: 'OTPVerification', aggregateId: { in: ids }, eventType: 'AUTH_OTP', dispatchedAt: null }, data: { encryptedPayload: null, nonce: null, authTag: null, dispatchedAt: issuedAt, leasedUntil: null, lastErrorCode: 'OTP_SUPERSEDED' } });
          }
        }
        const created = await newChallenge(tx, { config, at: issuedAt, channel, destination, userId: user?.id ?? null });
        await tx.authAttempt.create({ data: { ...keys, action: 'REGISTER', succeeded: Boolean(user), userId: user?.id ?? null, createdAt: issuedAt } });
        if (user) await tx.auditLog.create({ data: {
          actorId: user.id, action: recoverable ? 'AUTH.REGISTER_RECOVERY' : 'AUTH.REGISTER', entityType: 'User', entityId: user.id, correlationId: context.requestId.slice(0, 100),
          afterJson: JSON.stringify({ termsAccepted: true, termsVersion: '2026-11-26', roleCode: 'CUSTOMER' }),
        } });
        return created;
      });
      return queuedReceipt(result, config);
    },

    async verifyOtp(raw, context) {
      const input = verifyOtpSchema.parse(raw);
      const config = settings();
      const at = now();
      const original = await load(input, config, at);
      const keys = identifiers(config, original.destinationNormalized, context);
      const result = await authTransaction(database(), async tx => {
        await acquireAuthLocks(tx, [`auth:challenge:${original.id}`, `auth:identity:${keys.identifierHash}`, `auth:ip:${keys.ipHash}`]);
        const row = await tx.oTPVerification.findUnique({ where: { id: original.id }, include: { user: { select: userVerificationSelect } } });
        const checkedAt = now();
        capability(input, config, checkedAt);
        if (!row || row.consumedAt || row.attempts >= row.maxAttempts) return { error: unavailable() };
        if (row.expiresAt <= checkedAt) return { error: new AppError(400, 'OTP_EXPIRED', 'Mã xác thực đã hết hạn. Vui lòng yêu cầu mã mới.') };
        await requireAttemptBudget(tx, { ...keys, action: 'OTP_CONFIRM', now: checkedAt, perIp: 50, perIdentity: 20 });
        // Locks and budget queries can wait. Expiry must hold when consuming,
        // rather than only when this request started.
        const acceptedAt = now();
        capability(input, config, acceptedAt);
        if (row.expiresAt <= acceptedAt) return { error: new AppError(400, 'OTP_EXPIRED', 'Mã xác thực đã hết hạn. Vui lòng yêu cầu mã mới.') };
        const matches = constantTimeHashEqual(row.codeHmac, otpHash(config.otpHmacKey, row.id, input.code));
        const eligible = row.user && row.user.roleCode === 'CUSTOMER' && row.user.status === 'ACTIVE' && !row.user.deletedAt
          && (row.channel === 'EMAIL' ? row.user.email === row.destinationNormalized : row.user.phone === row.destinationNormalized);
        const accepted = Boolean(matches && eligible);
        const updated = await tx.oTPVerification.updateMany({ where: { id: row.id, attempts: { equals: row.attempts, lt: row.maxAttempts }, consumedAt: null, expiresAt: { gt: acceptedAt } }, data: {
          attempts: { increment: 1 }, ...(matches ? { consumedAt: acceptedAt } : {}),
        } });
        if (updated.count !== 1) return { error: unavailable() };
        await tx.authAttempt.create({ data: { ...keys, action: 'OTP_CONFIRM', succeeded: accepted, userId: row.userId, createdAt: acceptedAt } });
        if (!accepted) return { error: invalidCode() };
        await tx.user.update({ where: { id: row.userId! }, data: {
          ...(row.channel === 'EMAIL' ? { emailVerifiedAt: acceptedAt } : { phoneVerifiedAt: acceptedAt }), version: { increment: 1 },
        } });
        await tx.outboxEvent.updateMany({ where: { aggregateType: 'OTPVerification', aggregateId: row.id, eventType: 'AUTH_OTP', dispatchedAt: null }, data: {
          encryptedPayload: null, nonce: null, authTag: null, dispatchedAt: acceptedAt, leasedUntil: null, lastErrorCode: 'OTP_CONSUMED',
        } });
        await tx.auditLog.create({ data: { actorId: row.userId, action: 'AUTH.VERIFY_CONTACT', entityType: 'User', entityId: row.userId!, correlationId: context.requestId.slice(0, 100), afterJson: JSON.stringify({ channel: row.channel, verified: true }) } });
        return { value: dto(row, await deliveryState(tx, row, acceptedAt), true) };
      });
      // Returning the rejection from the transaction commits attempt counters;
      // throwing inside the transaction would silently roll them back.
      if ('error' in result) throw result.error;
      return result.value;
    },

    async resendOtp(raw, context) {
      const input = challengeSchema.parse(raw);
      const config = settings();
      const at = now();
      const original = await load(input, config, at);
      const channel = original.channel === 'EMAIL' ? 'EMAIL' : 'SMS';
      messaging.assertChannelConfigured(channel);
      const keys = identifiers(config, original.destinationNormalized, context);
      const result = await authTransaction(database(), async tx => {
        await acquireAuthLocks(tx, [`auth:challenge:${original.id}`, `auth:identity:${keys.identifierHash}`, `auth:ip:${keys.ipHash}`]);
        const row = await tx.oTPVerification.findUnique({ where: { id: original.id }, include: { user: { select: userVerificationSelect } } });
        const checkedAt = now();
        capability(input, config, checkedAt);
        if (!row || row.consumedAt || isVerified(row)) throw unavailable();
        if (row.resendAfter > checkedAt) throw new AppError(429, 'OTP_RESEND_COOLDOWN', 'Vui lòng chờ hết thời gian đếm ngược trước khi gửi lại.');
        await requireAttemptBudget(tx, { ...keys, action: 'OTP_REQUEST', now: checkedAt, perIp: 20, perIdentity: 5 });
        const issuedAt = now();
        capability(input, config, issuedAt);
        await tx.oTPVerification.update({ where: { id: row.id }, data: { consumedAt: issuedAt } });
        await tx.outboxEvent.updateMany({ where: { aggregateType: 'OTPVerification', aggregateId: row.id, eventType: 'AUTH_OTP', dispatchedAt: null }, data: {
          encryptedPayload: null, nonce: null, authTag: null, dispatchedAt: issuedAt, leasedUntil: null, lastErrorCode: 'OTP_SUPERSEDED',
        } });
        const created = await newChallenge(tx, { config, at: issuedAt, channel, destination: row.destinationNormalized, userId: row.userId });
        await tx.authAttempt.create({ data: { ...keys, action: 'OTP_REQUEST', succeeded: true, userId: row.userId, createdAt: issuedAt } });
        return created;
      });
      return queuedReceipt(result, config);
    },

    async verificationStatus(raw, _context) {
      const input = challengeSchema.parse(raw);
      const config = settings();
      const at = now();
      const row = await load(input, config, at);
      const status = await authTransaction(database(), tx => deliveryState(tx, row, at));
      return dto(row, status, isVerified(row));
    },
  };
}
