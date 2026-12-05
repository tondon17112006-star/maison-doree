import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { AppError } from '../../middlewares/error-handler.js';

export const randomOtp = (): string => randomInt(0, 1_000_000).toString().padStart(6, '0');
export const keyedHash = (key: Buffer, domain: string, value: string): string => createHmac('sha256', key).update(`${domain}\0${value}`).digest('hex');
export const otpHash = (key: Buffer, challengeId: string, code: string): string => keyedHash(key, 'maison-doree:otp:v1', `${challengeId}:${code}`);

export function constantTimeHashEqual(left: string, right: string): boolean {
  if (!/^[a-f0-9]{64}$/.test(left) || !/^[a-f0-9]{64}$/.test(right)) return false;
  return timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));
}

export function createVerificationToken(key: Buffer, challengeId: string, expiresAt: Date): string {
  const content = `${challengeId}.${Math.floor(expiresAt.getTime() / 1000)}`;
  return `${content}.${keyedHash(key, 'maison-doree:verification-capability:v1', content)}`;
}

export function assertVerificationToken(key: Buffer, challengeId: string, token: string, now: Date): void {
  const fields = token.split('.');
  const exp = Number(fields[1]);
  const content = `${challengeId}.${fields[1] ?? ''}`;
  const valid = fields.length === 3 && fields[0] === challengeId && Number.isSafeInteger(exp)
    && exp > now.getTime() / 1000 && constantTimeHashEqual(fields[2] ?? '', keyedHash(key, 'maison-doree:verification-capability:v1', content));
  if (!valid) throw new AppError(404, 'VERIFICATION_NOT_FOUND', 'Không tìm thấy phiên xác thực hợp lệ. Vui lòng đăng ký lại.');
}

export function maskDestination(channel: 'EMAIL' | 'SMS', destination: string): string {
  if (channel === 'SMS') return `••••••${destination.slice(-3)}`;
  const [local, domain] = destination.split('@');
  return `${local?.slice(0, 1) ?? ''}•••@${domain ?? ''}`;
}
