import { z } from 'zod';

export function normalizeVietnamesePhone(value: string): string {
  const compact = value.trim().replace(/[\s().-]/g, '');
  if (/^0[35789]\d{8}$/.test(compact)) return `+84${compact.slice(1)}`;
  return compact;
}

const email = z.string().trim().toLowerCase().max(320).email('Email chưa hợp lệ.');
const phone = z.string().max(40).transform(normalizeVietnamesePhone)
  .refine(value => /^\+84[35789]\d{8}$/.test(value), 'Nhập số điện thoại di động Việt Nam hợp lệ.');

export const registrationSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ và tên cần ít nhất 2 ký tự.').max(150, 'Họ và tên quá dài.')
    .refine(value => !/[<>]/.test(value) && [...value].every(char => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127), 'Họ và tên chứa ký tự chưa hợp lệ.'),
  email: email.optional(),
  phone: phone.optional(),
  password: z.string().min(12, 'Mật khẩu cần ít nhất 12 ký tự.').max(72, 'Mật khẩu quá dài.')
    .refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Mật khẩu tối đa 72 byte UTF-8.')
    .refine(value => /\p{Ll}/u.test(value) && /\p{Lu}/u.test(value) && /\p{N}/u.test(value), 'Mật khẩu cần có chữ thường, chữ hoa và số.')
    .refine(value => !value.includes('\0'), 'Mật khẩu chứa ký tự chưa hợp lệ.'),
  confirmPassword: z.string().max(72),
  acceptTerms: z.literal(true, { error: 'Bạn cần đồng ý điều khoản sử dụng.' }),
}).strict().superRefine((value, context) => {
  if (Boolean(value.email) === Boolean(value.phone)) {
    context.addIssue({ code: 'custom', path: ['email'], message: 'Chọn đăng ký bằng email hoặc số điện thoại.' });
  }
  if (value.password !== value.confirmPassword) {
    context.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'Mật khẩu xác nhận chưa khớp.' });
  }
});

export const challengeSchema = z.object({
  challengeId: z.uuid(),
  verificationToken: z.string().min(30).max(512),
}).strict();

export const verifyOtpSchema = challengeSchema.extend({ code: z.string().regex(/^\d{6}$/, 'Mã xác thực gồm 6 chữ số.') }).strict();
export const verificationStatusQuerySchema = z.object({ challengeId: z.uuid() }).strict();

export type RegistrationInput = z.infer<typeof registrationSchema>;
export type ChallengeInput = z.infer<typeof challengeSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
