import { z } from 'zod';
import type { RegistrationInput } from './auth';

export function normalizeVietnamesePhone(input: string): string {
  const compact = input.trim().replace(/[\s().-]/g, '');
  return compact.startsWith('0') ? `+84${compact.slice(1)}` : compact;
}

export const registrationFormSchema = z.object({
  channel: z.enum(['EMAIL', 'SMS']),
  fullName: z.string().trim().min(2, 'Nhập họ và tên từ 2 ký tự.').max(150, 'Họ và tên không quá 150 ký tự.')
    .refine(value => !/[\p{Cc}<>]/u.test(value), 'Họ và tên chứa ký tự chưa hợp lệ.'),
  identifier: z.string().trim().min(1, 'Nhập email hoặc số điện thoại của bạn.').max(320, 'Thông tin liên hệ quá dài.'),
  password: z.string().min(12, 'Mật khẩu cần ít nhất 12 ký tự.')
    .refine(value => new TextEncoder().encode(value).byteLength <= 72, 'Mật khẩu không được vượt quá 72 byte, kể cả dấu tiếng Việt.')
    .refine(value => /\p{Ll}/u.test(value) && /\p{Lu}/u.test(value) && /\p{N}/u.test(value), 'Mật khẩu cần chữ thường, chữ hoa và chữ số.')
    .refine(value => !value.includes(String.fromCharCode(0)), 'Mật khẩu chứa ký tự chưa hợp lệ.'),
  confirmPassword: z.string().min(1, 'Nhập lại mật khẩu để xác nhận.'),
  acceptTerms: z.boolean(),
}).superRefine((data, context) => {
  if (data.password !== data.confirmPassword) context.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'Mật khẩu xác nhận chưa khớp.' });
  if (!data.acceptTerms) context.addIssue({ code: 'custom', path: ['acceptTerms'], message: 'Bạn cần đồng ý điều khoản để đăng ký.' });
  if (data.channel === 'EMAIL' && !z.email().safeParse(data.identifier.toLowerCase()).success) {
    context.addIssue({ code: 'custom', path: ['identifier'], message: 'Địa chỉ email chưa hợp lệ.' });
  }
  if (data.channel === 'SMS' && !/^\+84[35789]\d{8}$/.test(normalizeVietnamesePhone(data.identifier))) {
    context.addIssue({ code: 'custom', path: ['identifier'], message: 'Nhập số di động Việt Nam, ví dụ 09xx xxx xxx hoặc +84.' });
  }
});

export type RegistrationFormValues = z.infer<typeof registrationFormSchema>;

export function toRegistrationInput(values: RegistrationFormValues): RegistrationInput {
  const parsed = registrationFormSchema.parse(values);
  return {
    fullName: parsed.fullName,
    ...(parsed.channel === 'EMAIL' ? { email: parsed.identifier.toLowerCase() } : { phone: normalizeVietnamesePhone(parsed.identifier) }),
    password: parsed.password,
    confirmPassword: parsed.confirmPassword,
    acceptTerms: true,
  };
}

export const otpFormSchema = z.object({ code: z.string().regex(/^\d{6}$/, 'Nhập đủ 6 chữ số của mã xác thực.') });
