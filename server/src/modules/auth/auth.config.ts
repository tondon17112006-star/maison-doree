import { AppError } from '../../middlewares/error-handler.js';

export interface AuthSettings {
  otpHmacKey: Buffer;
  verificationTokenKey: Buffer;
  otpTtlSeconds: number;
  verificationTokenTtlSeconds: number;
  cooldownSeconds: number;
  maxAttempts: number;
}

export function getAuthSettings(source: Record<string, string | undefined> = process.env): AuthSettings {
  const required = ['AUTH_OTP_HMAC_KEY', 'AUTH_VERIFICATION_TOKEN_KEY'] as const;
  const missing = required.filter(key => !source[key]);
  if (missing.length) throw new AppError(503, 'AUTH_NOT_CONFIGURED', `Thiếu cấu hình xác thực: ${missing.join(', ')}.`);
  const readKey = (name: typeof required[number]): Buffer => {
    const value = source[name]!;
    if (!/^[A-Za-z0-9+/]{43}=$/.test(value)) throw new AppError(503, 'AUTH_NOT_CONFIGURED', `Cấu hình ${name} cần khóa ngẫu nhiên 32 byte, mã hóa base64.`);
    const key = Buffer.from(value, 'base64');
    if (key.length !== 32 || key.toString('base64') !== value) throw new AppError(503, 'AUTH_NOT_CONFIGURED', `Cấu hình ${name} chưa hợp lệ.`);
    return key;
  };
  const otpHmacKey = readKey('AUTH_OTP_HMAC_KEY');
  const verificationTokenKey = readKey('AUTH_VERIFICATION_TOKEN_KEY');
  if (otpHmacKey.equals(verificationTokenKey)) throw new AppError(503, 'AUTH_NOT_CONFIGURED', 'Các khóa xác thực phải độc lập.');
  return { otpHmacKey, verificationTokenKey, otpTtlSeconds: 300, verificationTokenTtlSeconds: 3600, cooldownSeconds: 60, maxAttempts: 5 };
}
