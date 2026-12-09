import { AppError } from '../../middlewares/error-handler.js';
import { assertEmailActionsEnabled } from '../../deployment/staging.js';

export type OtpChannel = 'EMAIL' | 'SMS';
export type MessagingEnvironment = Record<string, string | undefined>;

function unavailable(fields: string[]): never {
  // Configuration names are safe; never serialize the supplied values.
  throw new AppError(503, 'INTEGRATION_NOT_CONFIGURED', `Kênh xác thực chưa sẵn sàng. Kiểm tra cấu hình: ${fields.join(', ')}.`, { missingVariables: fields });
}

export function readOutboxKey(source: MessagingEnvironment): { key: Buffer; keyId: string } {
  const raw = source.OUTBOX_ENCRYPTION_KEY;
  if (!raw || !/^[A-Za-z0-9+/]{43}=$/.test(raw) || Buffer.from(raw, 'base64').length !== 32) unavailable(['OUTBOX_ENCRYPTION_KEY']);
  const keyId = source.OUTBOX_KEY_ID?.trim();
  if (!keyId || !/^[A-Za-z0-9._-]{1,80}$/.test(keyId)) unavailable(['OUTBOX_KEY_ID']);
  return { key: Buffer.from(raw, 'base64'), keyId };
}

export function readSmtpConfig(source: MessagingEnvironment) {
  const missing = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'].filter(key => !source[key]?.trim());
  if (source.MAIL_ENABLED !== 'true') unavailable(['MAIL_ENABLED', ...missing]);
  if (missing.length) unavailable(missing);
  const port = Number(source.SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) unavailable(['SMTP_PORT']);
  if (source.SMTP_SECURE !== 'true' && source.SMTP_SECURE !== 'false') unavailable(['SMTP_SECURE']);
  const from = source.SMTP_FROM!.trim();
  if (!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(from) || /[\r\n]/.test(from)) unavailable(['SMTP_FROM']);
  const host = source.SMTP_HOST!.trim();
  const user = source.SMTP_USER!;
  if (/[\r\n/]/.test(host) || /[\r\n]/.test(user)) unavailable(['SMTP_HOST', 'SMTP_USER']);
  return { host, port, user, password: source.SMTP_PASSWORD!, from, secure: source.SMTP_SECURE === 'true' };
}

export function readMailjetConfig(source: MessagingEnvironment) {
  const fields=['MAILJET_API_KEY','MAILJET_SECRET_KEY','MAILJET_SENDER_EMAIL'];
  const missing=fields.filter(key=>!source[key]?.trim());
  if(missing.length)unavailable(missing);
  const apiKey=source.MAILJET_API_KEY!,secretKey=source.MAILJET_SECRET_KEY!,from=source.MAILJET_SENDER_EMAIL!.trim();
  if(!/^[A-Za-z0-9_-]{16,256}$/.test(apiKey))unavailable(['MAILJET_API_KEY']);
  if(!/^[A-Za-z0-9_-]{16,256}$/.test(secretKey))unavailable(['MAILJET_SECRET_KEY']);
  if(!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(from)||/[\r\n]/.test(from))unavailable(['MAILJET_SENDER_EMAIL']);
  return {apiKey,secretKey,from};
}
export function readEmailConfig(source: MessagingEnvironment) {
  assertEmailActionsEnabled(source);
  if(source.MAIL_ENABLED!=='true')unavailable(['MAIL_ENABLED']);
  const provider=source.MAIL_PROVIDER||(source.NODE_ENV==='production'?'mailjet':'smtp');
  if(provider==='mailjet')return {provider,...readMailjetConfig(source)} as const;
  if(provider==='smtp')return {provider,...readSmtpConfig(source)} as const;
  return unavailable(['MAIL_PROVIDER']);
}

export function readSmsConfig(source: MessagingEnvironment) {
  const missing = ['SMS_PROVIDER', 'SMS_ACCOUNT_SID', 'SMS_AUTH_TOKEN', 'SMS_FROM'].filter(key => !source[key]?.trim());
  if (source.SMS_ENABLED !== 'true') unavailable(['SMS_ENABLED', ...missing]);
  if (missing.length) unavailable(missing);
  if (source.SMS_PROVIDER !== 'twilio') unavailable(['SMS_PROVIDER']);
  const accountSid = source.SMS_ACCOUNT_SID!;
  const token = source.SMS_AUTH_TOKEN!;
  const from = source.SMS_FROM!.trim();
  if (!/^AC[0-9a-f]{32}$/i.test(accountSid)) unavailable(['SMS_ACCOUNT_SID']);
  if (token.length < 20 || token.length > 256 || /[\r\n]/.test(token)) unavailable(['SMS_AUTH_TOKEN']);
  if (!/^\+[1-9]\d{7,14}$/.test(from) && !/^[A-Za-z][A-Za-z0-9 ]{2,10}$/.test(from)) unavailable(['SMS_FROM']);
  return { accountSid, token, from };
}

export function assertRealChannelConfigured(channel: OtpChannel, source: MessagingEnvironment): void {
  readOutboxKey(source);
  if (channel === 'EMAIL') readEmailConfig(source);
  else readSmsConfig(source);
}
