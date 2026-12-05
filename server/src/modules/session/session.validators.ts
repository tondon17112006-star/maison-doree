import { z } from 'zod';
import { normalizeVietnamesePhone, registrationSchema } from '../auth/auth.validators.js';

export const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(320).transform(value => value.includes('@') ? value.toLowerCase() : normalizeVietnamesePhone(value))
    .refine(value => z.email().safeParse(value).success || /^\+84[35789]\d{8}$/.test(value), 'Nhập email hoặc số di động Việt Nam hợp lệ.'),
  password: z.string().min(1).max(72).refine(value => Buffer.byteLength(value) <= 72 && !value.includes('\0'), 'Mật khẩu chưa hợp lệ.'),
}).strict();
export const resetRequestSchema = z.object({ email: z.string().trim().toLowerCase().max(320).email('Email chưa hợp lệ.') }).strict();
export const resetVerifySchema = z.object({ challengeId: z.uuid(), verificationToken: z.string().min(30).max(512), code: z.string().regex(/^\d{6}$/, 'Nhập đủ 6 chữ số.') }).strict();
export const resetPasswordSchema = z.object({ grant: z.string().regex(/^[\w-]{43}$/), password: registrationSchema.shape.password, confirmPassword: z.string().max(72) }).strict()
  .refine(value => value.password === value.confirmPassword, { path: ['confirmPassword'], message: 'Mật khẩu xác nhận chưa khớp.' });
export const linkGoogleSchema = z.object({ password: loginSchema.shape.password }).strict();
