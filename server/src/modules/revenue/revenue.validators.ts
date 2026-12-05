import { z } from 'zod';

const day = z.string().regex(/^20\d{2}-\d{2}-\d{2}$/, 'Ngày cần dạng YYYY-MM-DD.').refine(v => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, 'Ngày không hợp lệ.');
export const revenueQuery = z.object({ from: day, to: day, groupBy: z.enum(['day', 'month']).default('day'), page: z.coerce.number().int().min(1).max(100000).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) }).strict().superRefine((q, ctx) => {
  const days = (Date.parse(q.to) - Date.parse(q.from)) / 86400000;
  if (days < 0 || days >= 366) ctx.addIssue({ code: 'custom', path: ['to'], message: 'Khoảng báo cáo từ 1 đến 366 ngày, ngày cuối không trước ngày đầu.' });
});
export type RevenueQuery = z.infer<typeof revenueQuery>;
export function revenueBounds(q: Pick<RevenueQuery, 'from' | 'to'>) {
  const start = new Date(`${q.from}T00:00:00+07:00`), end = new Date(Date.parse(`${q.to}T00:00:00+07:00`) + 86400000);
  return { start, end };
}
export const revenueTimezone = 'Asia/Ho_Chi_Minh';
