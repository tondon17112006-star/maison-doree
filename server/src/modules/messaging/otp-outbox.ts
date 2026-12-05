import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { getPrismaClient } from '../../config/prisma.js';
import { AppError } from '../../middlewares/error-handler.js';
import type { OutboxEvent, Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { assertRealChannelConfigured, readOutboxKey, type MessagingEnvironment, type OtpChannel } from './messaging.config.js';
import { createRealOtpProvider, SafeDeliveryError, type OtpDeliveryMessage, type OtpProvider } from './otp-provider.js';

export type DeliveryStatus = 'QUEUED' | 'SENT' | 'FAILED' | 'EXPIRED';
export interface OtpDeliveryResult { deliveryStatus: DeliveryStatus; safeErrorCode?: string }
export interface OtpOutboxInput { challengeId: string; channel: OtpChannel; destination: string; code: string; expiresAt: Date; purpose?: 'RESET_PASSWORD' | 'STAFF_INVITE'; invitationToken?: string }
export type OtpOutboxData = Prisma.OutboxEventUncheckedCreateInput & { id: string };
export interface OtpMessaging {
  assertChannelConfigured(channel: OtpChannel): void;
  createOtpOutboxData(input: OtpOutboxInput): OtpOutboxData;
  dispatchOtpOutbox(id: string): Promise<OtpDeliveryResult>;
}
export type MessagingDatabase = Pick<PrismaClient, 'outboxEvent' | 'oTPVerification'>;
interface MessagingOptions {
  db?: MessagingDatabase;
  source?: MessagingEnvironment;
  now?: () => Date;
  provider?: OtpProvider;
}

const MAX_ATTEMPTS = 5;
const LEASE_MS = 120000;
const PURGE = { encryptedPayload: null, nonce: null, authTag: null };
const EVENT_TYPE = 'AUTH_OTP';

function associatedData(id: string, challengeId: string, expiresAt: Date): Buffer {
  return Buffer.from(`MaisonDoree:OTP:v1:${id}:${challengeId}:${expiresAt.toISOString()}`, 'utf8');
}

function decodeMessage(row: OutboxEvent, source: MessagingEnvironment): OtpDeliveryMessage {
  const { key, keyId } = readOutboxKey(source);
  if (row.encryptionKeyId !== keyId) throw new SafeDeliveryError('OUTBOX_KEY_UNAVAILABLE');
  if (!row.encryptedPayload || !row.nonce || !row.authTag || !row.payloadExpiresAt || row.aggregateType !== 'OTPVerification') throw new SafeDeliveryError('OTP_ENVELOPE_INVALID');
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, row.nonce);
    decipher.setAAD(associatedData(row.id, row.aggregateId, row.payloadExpiresAt));
    decipher.setAuthTag(Buffer.from(row.authTag));
    const body = JSON.parse(Buffer.concat([decipher.update(row.encryptedPayload), decipher.final()]).toString('utf8')) as Record<string, unknown>;
    const metadata = JSON.parse(row.payload ?? '{}') as Record<string, unknown>;
    if (body.challengeId !== row.aggregateId || metadata.challengeId !== row.aggregateId || metadata.channel !== body.channel || !['EMAIL','SMS'].includes(String(body.channel)) || typeof body.destination !== 'string' || typeof body.code !== 'string' || !/^\d{6}$/.test(body.code) || body.expiresAt !== row.payloadExpiresAt.toISOString()) throw new Error('invalid');
    if (body.purpose !== undefined && body.purpose !== 'RESET_PASSWORD' && body.purpose !== 'STAFF_INVITE') throw new Error('invalid purpose');
    if (body.purpose === 'STAFF_INVITE' && (body.channel !== 'EMAIL' || typeof body.invitationToken !== 'string' || body.invitationToken.length < 30 || body.invitationToken.length > 512 || !/^[A-Za-z0-9_.-]+$/.test(body.invitationToken))) throw new Error('invalid invitation');
    return { outboxId: row.id, challengeId: row.aggregateId, channel: body.channel as OtpChannel, destination: body.destination, code: body.code, expiresAt: row.payloadExpiresAt, ...(body.purpose === 'RESET_PASSWORD' ? { purpose: 'RESET_PASSWORD' as const } : {}), ...(body.purpose === 'STAFF_INVITE' ? { purpose: 'STAFF_INVITE' as const, invitationToken: body.invitationToken as string } : {}) };
  } catch { throw new SafeDeliveryError('OTP_ENVELOPE_INVALID'); }
}

export function createOtpMessaging(options: MessagingOptions = {}): OtpMessaging & { drainOtpOutboxBatch(limit?: number): Promise<{ processed: number; sent: number; failed: number; expired: number }> } {
  const source = options.source ?? process.env;
  // No environment variable activates a fake sender. Explicit injection is a
  // test seam only, and cannot be enabled by passing a forged config source.
  if (options.provider && (env.NODE_ENV !== 'test' || (source.NODE_ENV ?? env.NODE_ENV) !== 'test')) throw new AppError(500, 'TEST_PROVIDER_FORBIDDEN', 'Provider kiểm thử chỉ được dùng trong automated tests.');
  const provider = options.provider ?? createRealOtpProvider(source);
  const clock = options.now ?? (() => new Date());
  const database = () => options.db ?? getPrismaClient();

  function assertChannelConfigured(channel: OtpChannel): void {
    if (options.provider) readOutboxKey(source);
    else assertRealChannelConfigured(channel, source);
  }

  function createOtpOutboxData(input: OtpOutboxInput): OtpOutboxData {
    assertChannelConfigured(input.channel);
    if (!/^\d{6}$/.test(input.code) || !Number.isFinite(input.expiresAt.getTime())) throw new SafeDeliveryError('OTP_ENVELOPE_INVALID');
    if (input.purpose === 'STAFF_INVITE' && (input.channel !== 'EMAIL' || !input.invitationToken || !/^[A-Za-z0-9_.-]{30,512}$/.test(input.invitationToken))) throw new SafeDeliveryError('OTP_ENVELOPE_INVALID');
    if (input.purpose !== 'STAFF_INVITE' && input.invitationToken !== undefined) throw new SafeDeliveryError('OTP_ENVELOPE_INVALID');
    const { key, keyId } = readOutboxKey(source);
    const id = randomUUID();
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(associatedData(id, input.challengeId, input.expiresAt));
    const encrypted = Buffer.concat([cipher.update(JSON.stringify({ ...input, expiresAt: input.expiresAt.toISOString() }), 'utf8'), cipher.final()]);
    return {
      id, aggregateType: 'OTPVerification', aggregateId: input.challengeId, eventType: EVENT_TYPE,
      payload: JSON.stringify({ challengeId: input.challengeId, channel: input.channel }),
      encryptedPayload: new Uint8Array(encrypted), encryptionKeyId: keyId,
      nonce: new Uint8Array(nonce), authTag: new Uint8Array(cipher.getAuthTag()), payloadExpiresAt: input.expiresAt,
      availableAt: clock(),
    };
  }

  async function dispatchOtpOutbox(id: string): Promise<OtpDeliveryResult> {
    const db = database();
    const now = clock();
    const row = await db.outboxEvent.findFirst({ where: { id, eventType: EVENT_TYPE, aggregateType: 'OTPVerification' } });
    if (!row) return { deliveryStatus: 'FAILED', safeErrorCode: 'OUTBOX_NOT_FOUND' };
    if (row.dispatchedAt) {
      if (!row.lastErrorCode) return { deliveryStatus: 'SENT' };
      return { deliveryStatus: ['OTP_EXPIRED', 'OTP_CONSUMED', 'OTP_SUPERSEDED', 'OTP_ATTEMPTS_EXHAUSTED'].includes(row.lastErrorCode) ? 'EXPIRED' : 'FAILED', safeErrorCode: row.lastErrorCode };
    }
    if (!row.payloadExpiresAt || row.payloadExpiresAt <= now) {
      await db.outboxEvent.updateMany({ where: { id, dispatchedAt: null, OR: [{ leasedUntil: null }, { leasedUntil: { lte: now } }] }, data: { ...PURGE, dispatchedAt: now, leasedUntil: null, lastErrorCode: 'OTP_EXPIRED' } });
      return { deliveryStatus: 'EXPIRED', safeErrorCode: 'OTP_EXPIRED' };
    }
    if (row.attempts >= MAX_ATTEMPTS) return { deliveryStatus: 'FAILED', safeErrorCode: 'DELIVERY_ATTEMPTS_EXHAUSTED' };
    if (row.availableAt > now || (row.leasedUntil && row.leasedUntil > now)) return { deliveryStatus: 'QUEUED' };

    const leasedUntil = new Date(now.getTime() + LEASE_MS);
    const attempt = row.attempts + 1;
    const claim = await db.outboxEvent.updateMany({
      where: { id, dispatchedAt: null, attempts: row.attempts, availableAt: { lte: now }, OR: [{ leasedUntil: null }, { leasedUntil: { lte: now } }] },
      data: { leasedUntil, attempts: { increment: 1 }, lastErrorCode: null },
    });
    if (claim.count !== 1) return { deliveryStatus: 'QUEUED' };
    // attempts+leasedUntil are a fencing token. A stale sender cannot complete
    // or release a newer lease, even if clock precision repeats a timestamp.
    const fence = { id, dispatchedAt: null, attempts: attempt, leasedUntil };
    try {
      const message = decodeMessage(row, source);
      const challenge = await db.oTPVerification.findUnique({ where: { id: row.aggregateId }, select: { channel: true, purpose: true, destinationNormalized: true, expiresAt: true, consumedAt: true, attempts: true, maxAttempts: true } });
      if (!challenge || challenge.consumedAt || challenge.expiresAt <= clock() || challenge.attempts >= challenge.maxAttempts) {
        const safeErrorCode = challenge?.consumedAt ? 'OTP_CONSUMED' : challenge && challenge.attempts >= challenge.maxAttempts ? 'OTP_ATTEMPTS_EXHAUSTED' : 'OTP_EXPIRED';
        await db.outboxEvent.updateMany({ where: fence, data: { ...PURGE, dispatchedAt: clock(), leasedUntil: null, lastErrorCode: safeErrorCode } });
        return { deliveryStatus: 'EXPIRED', safeErrorCode };
      }
      if (challenge.channel !== message.channel || challenge.destinationNormalized !== message.destination || challenge.expiresAt.getTime() !== message.expiresAt.getTime()) throw new SafeDeliveryError('OTP_ENVELOPE_INVALID');
      if (message.purpose === 'RESET_PASSWORD' && challenge.purpose !== 'RESET_PASSWORD') throw new SafeDeliveryError('OTP_ENVELOPE_INVALID');
      if (message.purpose === 'STAFF_INVITE' && challenge.purpose !== 'LINK_CONTACT') throw new SafeDeliveryError('OTP_ENVELOPE_INVALID');
      // Network I/O deliberately occurs after the durable claim, outside any
      // transaction opened by this worker. Provider success means accepted,
      // not proof the user received the message.
      await provider.send(message);
      const completed = await db.outboxEvent.updateMany({ where: fence, data: { ...PURGE, dispatchedAt: clock(), leasedUntil: null, lastErrorCode: null } });
      return completed.count === 1 ? { deliveryStatus: 'SENT' } : { deliveryStatus: 'QUEUED', safeErrorCode: 'DELIVERY_LEASE_LOST' };
    } catch (error: unknown) {
      const safeErrorCode = error instanceof SafeDeliveryError ? error.safeCode : error instanceof AppError && error.code === 'INTEGRATION_NOT_CONFIGURED' ? 'PROVIDER_NOT_CONFIGURED' : 'DELIVERY_FAILED';
      await db.outboxEvent.updateMany({ where: fence, data: { leasedUntil: null, lastErrorCode: safeErrorCode, availableAt: new Date(clock().getTime() + Math.min(60000, 5000 * 2 ** (attempt - 1))) } });
      return { deliveryStatus: 'FAILED', safeErrorCode };
    }
  }

  async function drainOtpOutboxBatch(limit = 10) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('Invalid outbox batch size.');
    const now = clock();
    const rows = await database().outboxEvent.findMany({
      where: { eventType: EVENT_TYPE, aggregateType: 'OTPVerification', dispatchedAt: null, OR: [
        { availableAt: { lte: now }, attempts: { lt: MAX_ATTEMPTS } },
        { payloadExpiresAt: { lte: now } },
      ], AND: [{ OR: [{ leasedUntil: null }, { leasedUntil: { lte: now } }] }] },
      orderBy: [{ availableAt: 'asc' }, { id: 'asc' }], take: limit, select: { id: true },
    });
    const counts = { processed: 0, sent: 0, failed: 0, expired: 0 };
    for (const row of rows) {
      const result = await dispatchOtpOutbox(row.id);
      counts.processed++;
      if (result.deliveryStatus === 'SENT') counts.sent++;
      if (result.deliveryStatus === 'FAILED') counts.failed++;
      if (result.deliveryStatus === 'EXPIRED') counts.expired++;
    }
    return counts;
  }

  return { assertChannelConfigured, createOtpOutboxData, dispatchOtpOutbox, drainOtpOutboxBatch };
}

const messaging = createOtpMessaging();
export const assertChannelConfigured = messaging.assertChannelConfigured;
export const createOtpOutboxData = messaging.createOtpOutboxData;
export const dispatchOtpOutbox = messaging.dispatchOtpOutbox;
export const drainOtpOutboxBatch = messaging.drainOtpOutboxBatch;
