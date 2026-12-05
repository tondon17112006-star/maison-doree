import { randomUUID } from 'node:crypto';
import net from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import nodemailer from 'nodemailer';
import type { OutboxEvent } from '../../generated/prisma/client.js';
import { AppError } from '../../middlewares/error-handler.js';
import { createOtpMessaging, type MessagingDatabase } from './otp-outbox.js';
import { createRealOtpProvider, SafeDeliveryError, type OtpDeliveryMessage } from './otp-provider.js';
import { assertRealChannelConfigured, readOutboxKey, type MessagingEnvironment } from './messaging.config.js';
import { otpEmailTemplate } from './otp-template.js';

const source: MessagingEnvironment = { NODE_ENV: 'test', OUTBOX_KEY_ID: 'unit-test-key', OUTBOX_ENCRYPTION_KEY: Buffer.alloc(32, 6).toString('base64') };
const smtpSource: MessagingEnvironment = { ...source, MAIL_ENABLED: 'true', SMTP_HOST: 'smtp.example.invalid', SMTP_PORT: '587', SMTP_SECURE: 'false', SMTP_USER: 'test-mail-user', SMTP_PASSWORD: 'synthetic-mail-secret', SMTP_FROM: 'verify@example.invalid' };
const smsSource: MessagingEnvironment = { ...source, SMS_ENABLED: 'true', SMS_PROVIDER: 'twilio', SMS_ACCOUNT_SID: `AC${'a'.repeat(32)}`, SMS_AUTH_TOKEN: 'synthetic-sms-token-long-enough', SMS_FROM: '+84999999999' };

function matches(row: Record<string, unknown>, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([key, value]) => {
    if (key === 'OR') return (value as Record<string, unknown>[]).some(entry => matches(row, entry));
    if (key === 'AND') return (value as Record<string, unknown>[]).every(entry => matches(row, entry));
    const actual = row[key];
    if (value instanceof Date) return actual instanceof Date && actual.getTime() === value.getTime();
    if (value !== null && typeof value === 'object') {
      return Object.entries(value).every(([operation, expected]) => {
        const left = actual instanceof Date ? actual.getTime() : actual as number;
        const right = expected instanceof Date ? expected.getTime() : expected as number;
        return operation === 'lte' ? left <= right : operation === 'lt' ? left < right : false;
      });
    }
    return actual === value;
  });
}

function fixture() {
  let now = new Date('2026-11-26T09:00:00Z');
  const challenge = { id: randomUUID(), channel: 'EMAIL', destinationNormalized: 'customer@example.invalid', expiresAt: new Date(now.getTime() + 300000), consumedAt: null as Date | null, attempts: 0, maxAttempts: 5 };
  const send = vi.fn(async (_message: OtpDeliveryMessage) => {});
  const db = {
    outboxEvent: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => row && matches({ ...row }, where) ? structuredClone(row) : null),
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => row && matches({ ...row }, where) ? [{ id: row.id }] : []),
      updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        if (!row || !matches({ ...row }, where)) return { count: 0 };
        for (const [key, value] of Object.entries(data)) {
          if (key === 'attempts' && value && typeof value === 'object' && 'increment' in value) row.attempts += Number(value.increment);
          else Object.assign(row, { [key]: value });
        }
        return { count: 1 };
      }),
    },
    oTPVerification: { findUnique: vi.fn(async () => structuredClone(challenge)) },
  } as unknown as MessagingDatabase;
  const messaging = createOtpMessaging({ db, source, now: () => now, provider: { send } });
  const data = messaging.createOtpOutboxData({ challengeId: challenge.id, channel: 'EMAIL', destination: challenge.destinationNormalized, code: '374829', expiresAt: challenge.expiresAt });
  const row: OutboxEvent = { attempts: 0, leasedUntil: null, dispatchedAt: null, lastErrorCode: null, createdAt: now, ...data } as OutboxEvent;
  return { messaging, db, send, row, challenge, data, advance: (milliseconds: number) => { now = new Date(now.getTime() + milliseconds); } };
}

describe('OTP outbox logic (in-memory database/provider fixtures, not SMTP or SQL evidence)', () => {
  it('encrypts OTP and destination with a fresh nonce, retaining only safe routing metadata', () => {
    const f = fixture();
    const second = f.messaging.createOtpOutboxData({ challengeId: f.challenge.id, channel: 'EMAIL', destination: f.challenge.destinationNormalized, code: '374829', expiresAt: f.challenge.expiresAt });
    expect(f.data.payload).toEqual(JSON.stringify({ challengeId: f.challenge.id, channel: 'EMAIL' }));
    expect(Buffer.from(f.data.encryptedPayload!).toString('utf8')).not.toContain('374829');
    expect(f.data.payload).not.toContain(f.challenge.destinationNormalized);
    expect(f.data.nonce).not.toEqual(second.nonce);
  });

  it('sends once, fences the completion and purges the encrypted envelope after acceptance', async () => {
    const f = fixture();
    expect(await f.messaging.dispatchOtpOutbox(f.row.id)).toEqual({ deliveryStatus: 'SENT' });
    expect(f.send).toHaveBeenCalledWith(expect.objectContaining({ code: '374829', destination: f.challenge.destinationNormalized }));
    expect(f.row.attempts).toBe(1);
    expect(f.row.encryptedPayload).toBeNull();
    expect(f.row.nonce).toBeNull();
    expect(f.row.authTag).toBeNull();
    expect(f.row.dispatchedAt).toBeInstanceOf(Date);
    expect(await f.messaging.dispatchOtpOutbox(f.row.id)).toEqual({ deliveryStatus: 'SENT' });
    expect(f.send).toHaveBeenCalledTimes(1);
  });

  it('concurrent workers atomically claim one send', async () => {
    const f = fixture();
    const results = await Promise.all([f.messaging.dispatchOtpOutbox(f.row.id), f.messaging.dispatchOtpOutbox(f.row.id)]);
    expect(results.filter(result => result.deliveryStatus === 'SENT')).toHaveLength(1);
    expect(f.send).toHaveBeenCalledTimes(1);
  });

  it('reports provider failure honestly and persists a bounded retry with safe error code', async () => {
    const f = fixture();
    f.send.mockRejectedValueOnce(new SafeDeliveryError('SMTP_SEND_FAILED'));
    expect(await f.messaging.dispatchOtpOutbox(f.row.id)).toEqual({ deliveryStatus: 'FAILED', safeErrorCode: 'SMTP_SEND_FAILED' });
    expect(f.row.dispatchedAt).toBeNull();
    expect(f.row.encryptedPayload).not.toBeNull();
    expect(f.row.leasedUntil).toBeNull();
    expect(await f.messaging.dispatchOtpOutbox(f.row.id)).toEqual({ deliveryStatus: 'QUEUED' });
    f.advance(5000);
    expect(await f.messaging.dispatchOtpOutbox(f.row.id)).toEqual({ deliveryStatus: 'SENT' });
    expect(f.send).toHaveBeenCalledTimes(2);
  });

  it('never stores a raw provider exception or credential in lastErrorCode', async () => {
    const f = fixture();
    f.send.mockRejectedValueOnce(new Error('private-provider-token raw SMTP failure'));
    expect(await f.messaging.dispatchOtpOutbox(f.row.id)).toEqual({ deliveryStatus: 'FAILED', safeErrorCode: 'DELIVERY_FAILED' });
    expect(f.row.lastErrorCode).toBe('DELIVERY_FAILED');
  });

  it('refuses a modified authenticated envelope before contacting a provider', async () => {
    const f = fixture();
    f.row.aggregateId = randomUUID();
    expect(await f.messaging.dispatchOtpOutbox(f.row.id)).toEqual({ deliveryStatus: 'FAILED', safeErrorCode: 'OTP_ENVELOPE_INVALID' });
    expect(f.send).not.toHaveBeenCalled();
  });

  it('keeps a mismatched-key event recoverable until its OTP expires', async () => {
    const f = fixture();
    f.row.encryptionKeyId = 'previous-key';
    expect(await f.messaging.dispatchOtpOutbox(f.row.id)).toEqual({ deliveryStatus: 'FAILED', safeErrorCode: 'OUTBOX_KEY_UNAVAILABLE' });
    expect(f.row.encryptedPayload).not.toBeNull();
    expect(f.send).not.toHaveBeenCalled();
  });

  it('does not send an expired OTP and purges the ciphertext', async () => {
    const f = fixture();
    f.advance(300001);
    expect(await f.messaging.dispatchOtpOutbox(f.row.id)).toEqual({ deliveryStatus: 'EXPIRED', safeErrorCode: 'OTP_EXPIRED' });
    expect(f.row.encryptedPayload).toBeNull();
    expect(f.send).not.toHaveBeenCalled();
  });

  it('does not send an OTP consumed during registration verification', async () => {
    const f = fixture();
    f.challenge.consumedAt = new Date();
    expect(await f.messaging.dispatchOtpOutbox(f.row.id)).toEqual({ deliveryStatus: 'EXPIRED', safeErrorCode: 'OTP_CONSUMED' });
    expect(f.row.encryptedPayload).toBeNull();
    expect(f.send).not.toHaveBeenCalled();
  });

  it('does not send an OTP that has exhausted its verification attempts', async () => {
    const f = fixture();
    f.challenge.attempts = f.challenge.maxAttempts;
    expect(await f.messaging.dispatchOtpOutbox(f.row.id)).toEqual({ deliveryStatus: 'EXPIRED', safeErrorCode: 'OTP_ATTEMPTS_EXHAUSTED' });
    expect(f.row.encryptedPayload).toBeNull();
    expect(f.send).not.toHaveBeenCalled();
  });

  it('does not mistake superseded or failed terminal events for SMTP acceptance', async () => {
    const f = fixture();
    f.row.dispatchedAt = new Date();
    f.row.lastErrorCode = 'OTP_SUPERSEDED';
    expect(await f.messaging.dispatchOtpOutbox(f.row.id)).toEqual({ deliveryStatus: 'EXPIRED', safeErrorCode: 'OTP_SUPERSEDED' });
    f.row.lastErrorCode = 'OTP_ENVELOPE_INVALID';
    expect(await f.messaging.dispatchOtpOutbox(f.row.id)).toEqual({ deliveryStatus: 'FAILED', safeErrorCode: 'OTP_ENVELOPE_INVALID' });
    expect(f.send).not.toHaveBeenCalled();
  });

  it('does not steal another worker lease or exceed the five-send attempt cap', async () => {
    const f = fixture();
    f.row.leasedUntil = new Date('2026-11-26T09:01:00Z');
    expect(await f.messaging.dispatchOtpOutbox(f.row.id)).toEqual({ deliveryStatus: 'QUEUED' });
    f.row.leasedUntil = null;
    f.row.attempts = 5;
    expect(await f.messaging.dispatchOtpOutbox(f.row.id)).toEqual({ deliveryStatus: 'FAILED', safeErrorCode: 'DELIVERY_ATTEMPTS_EXHAUSTED' });
    expect(f.send).not.toHaveBeenCalled();
    f.advance(300001);
    await f.messaging.drainOtpOutboxBatch();
    expect(f.row.encryptedPayload).toBeNull();
  });

  it('rejects a test provider when a caller supplies production configuration', () => {
    expect(() => createOtpMessaging({ source: { ...source, NODE_ENV: 'production' }, provider: { send: vi.fn() } })).toThrow('Provider kiểm thử chỉ được dùng trong automated tests.');
  });

  it('rejects absent or malformed encryption keys and key identifiers', () => {
    expect(() => readOutboxKey({})).toThrow(AppError);
    expect(() => readOutboxKey({ ...source, OUTBOX_ENCRYPTION_KEY: 'not-base64' })).toThrow(AppError);
    expect(() => readOutboxKey({ ...source, OUTBOX_KEY_ID: 'unsafe\r\nheader' })).toThrow(AppError);
  });

  it('reports missing SMTP and SMS configuration without trying a network request', () => {
    expect(() => assertRealChannelConfigured('EMAIL', source)).toThrow('MAIL_ENABLED');
    expect(() => assertRealChannelConfigured('SMS', source)).toThrow('SMS_ENABLED');
    expect(() => assertRealChannelConfigured('SMS', { ...smsSource, SMS_PROVIDER: 'test' })).toThrow('SMS_PROVIDER');
  });

  it('HTML-escapes values before composing the branded email', () => {
    const email = otpEmailTemplate('<script>', new Date('2026-11-26T09:00:00Z'));
    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('&lt;script&gt;');
    expect(email.html).toContain('Maison');
  });
});

const message: OtpDeliveryMessage = { outboxId: '11111111-1111-4111-8111-111111111111', challengeId: '22222222-2222-4222-8222-222222222222', channel: 'EMAIL', destination: 'customer@example.invalid', code: '374829', expiresAt: new Date('2026-11-26T09:05:00Z') };

describe('Real provider request contracts (transport fixtures, not external delivery evidence)', () => {
  it('requires SMTP acceptance of the recipient and uses TLS, stable Message-ID and no debug logs', async () => {
    const sendMail = vi.fn(async () => ({ accepted: [message.destination], rejected: [] }));
    const close = vi.fn();
    const create = vi.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail, close } as unknown as ReturnType<typeof nodemailer.createTransport>);
    await createRealOtpProvider(smtpSource).send(message);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ requireTLS: true, debug: false, logger: false, tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' } }));
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ messageId: `<otp-${message.outboxId}@example.invalid>` }));
    expect(close).toHaveBeenCalled();
  });

  it('does not report sent after SMTP rejection or raw transport exception', async () => {
    const sendMail = vi.fn().mockResolvedValueOnce({ accepted: [], rejected: [message.destination] }).mockRejectedValueOnce(new Error('secret raw SMTP detail'));
    vi.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail, close: vi.fn() } as unknown as ReturnType<typeof nodemailer.createTransport>);
    await expect(createRealOtpProvider(smtpSource).send(message)).rejects.toEqual(new SafeDeliveryError('SMTP_SEND_FAILED'));
    await expect(createRealOtpProvider(smtpSource).send(message)).rejects.toEqual(new SafeDeliveryError('SMTP_SEND_FAILED'));
  });

  it('the actual SMTP transport safely rejects an unreachable local SMTP endpoint', async () => {
    const reserved = net.createServer();
    await new Promise<void>(resolve => reserved.listen(0, '127.0.0.1', resolve));
    const address = reserved.address();
    if (!address || typeof address === 'string') throw new Error('Missing local probe address.');
    await new Promise<void>((resolve, reject) => reserved.close(error => error ? reject(error) : resolve()));
    await expect(createRealOtpProvider({ ...smtpSource, SMTP_HOST: '127.0.0.1', SMTP_PORT: String(address.port) }).send(message)).rejects.toEqual(new SafeDeliveryError('SMTP_SEND_FAILED'));
  });

  it('sends Twilio an authenticated form request at a fixed HTTPS endpoint', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ sid: `SM${'a'.repeat(32)}`, status: 'queued', error_code: null }), { status: 201 }));
    vi.stubGlobal('fetch', fetcher);
    try {
      await createRealOtpProvider(smsSource).send({ ...message, channel: 'SMS', destination: '+84998888888' });
      expect(fetcher).toHaveBeenCalledWith(`https://api.twilio.com/2010-04-01/Accounts/${smsSource.SMS_ACCOUNT_SID}/Messages.json`, expect.objectContaining({ method: 'POST', redirect: 'error', body: expect.any(URLSearchParams) }));
    } finally { vi.unstubAllGlobals(); }
  });

  it('does not report sent when Twilio rejects the request', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ message: 'provider-private-error', code: 1234 }), { status: 401 })));
    try { await expect(createRealOtpProvider(smsSource).send({ ...message, channel: 'SMS', destination: '+84998888888' })).rejects.toEqual(new SafeDeliveryError('SMS_SEND_FAILED')); }
    finally { vi.unstubAllGlobals(); }
  });
});

