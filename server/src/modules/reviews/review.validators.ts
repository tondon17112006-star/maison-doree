import { z } from 'zod';

const comment = z.string().trim().min(5, 'Nhận xét cần ít nhất 5 ký tự.').max(2000, 'Nhận xét tối đa 2000 ký tự.').refine(v => !/[<>]/u.test(v) && [...v].every(c => !/\p{Cc}/u.test(c) || ['\n', '\r', '\t'].includes(c)), 'Nhận xét chỉ nhận văn bản, không HTML hoặc ký tự điều khiển.');
const rating = z.number().int('Điểm phải là số nguyên.').min(1, 'Chọn từ 1 đến 5 sao.').max(5, 'Chọn từ 1 đến 5 sao.');
export const createReviewSchema = z.object({ reviewType: z.enum(['DISH', 'SERVICE']), orderItemId: z.uuid().optional(), rating, comment }).strict().superRefine((v, ctx) => {
  if ((v.reviewType === 'DISH') !== Boolean(v.orderItemId)) ctx.addIssue({ code: 'custom', path: ['orderItemId'], message: 'Chọn đúng món trong đơn; đánh giá dịch vụ không nhận mã món.' });
});
export const editReviewSchema = z.object({ version: z.number().int().positive(), rating, comment }).strict();
export const moderationSchema = z.object({ version: z.number().int().positive(), moderationStatus: z.enum(['PUBLISHED', 'REJECTED', 'HIDDEN']), reason: z.string().trim().max(500).refine(v => !/[<>\p{Cc}]/u.test(v), 'Lý do chỉ nhận văn bản.').optional() }).strict().superRefine((v, ctx) => {
  if (v.moderationStatus !== 'PUBLISHED' && (v.reason?.length ?? 0) < 5) ctx.addIssue({ code: 'custom', path: ['reason'], message: 'Cần lý do từ chối/ẩn ít nhất 5 ký tự.' });
});
const pagination = { page: z.coerce.number().int().min(1).max(100000).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(10) };
export const publicReviewQuery = z.object(pagination).strict();
export const privateReviewQuery = z.object({ ...pagination, moderationStatus: z.enum(['PENDING', 'PUBLISHED', 'REJECTED', 'HIDDEN']).optional(), reviewType: z.enum(['DISH', 'SERVICE']).optional(), rating: z.coerce.number().int().min(1).max(5).optional() }).strict();
export function reviewEditHours(source: Record<string, string | undefined> = process.env) {
  const hours = Number(source.REVIEW_EDIT_WINDOW_HOURS ?? 168);
  if (!Number.isInteger(hours) || hours < 1 || hours > 720) throw new Error('REVIEW_EDIT_WINDOW_HOURS must be an integer from 1 to 720.');
  return hours;
}
