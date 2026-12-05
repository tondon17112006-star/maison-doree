import { z } from 'zod';
import { registrationSchema } from '../auth/auth.validators.js';
import { loginSchema } from '../session/session.validators.js';

export const staffQuerySchema = z.object({ q: z.string().trim().max(100).optional(), roleCode: z.enum(['STAFF', 'CUSTOMER']).default('STAFF'), status: z.enum(['ACTIVE', 'SUSPENDED']).optional(), page: z.coerce.number().int().min(1).max(100000).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).strict();
const adminPassword = loginSchema.shape.password;
export const staffInviteSchema = z.object({ fullName: registrationSchema.shape.fullName, email: z.string().trim().toLowerCase().max(320).email('Email chưa hợp lệ.').refine(v => !v.endsWith('.invalid'), 'Dùng địa chỉ email thật.'), adminPassword }).strict();
export const staffResendSchema = z.object({ version: z.number().int().positive(), adminPassword }).strict();
export const staffUpdateSchema = z.object({ version: z.number().int().positive(), fullName: registrationSchema.shape.fullName.optional(), roleCode: z.enum(['CUSTOMER', 'STAFF']).optional(), status: z.enum(['ACTIVE', 'SUSPENDED']).optional(), reason: z.string().trim().min(5, 'Nhập lý do ít nhất 5 ký tự.').max(500), adminPassword }).strict().refine(v => v.fullName !== undefined || v.roleCode !== undefined || v.status !== undefined, 'Chưa có thay đổi.');
export const acceptInvitationSchema = z.object({ challengeId: z.uuid(), verificationToken: z.string().min(30).max(512), code: z.string().regex(/^\d{6}$/, 'Nhập mã 6 chữ số.'), password: registrationSchema.shape.password, confirmPassword: z.string().max(72) }).strict().refine(v => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'Mật khẩu xác nhận chưa khớp.' });
