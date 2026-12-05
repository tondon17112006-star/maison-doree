import axios from 'axios';
import { z } from 'zod';
import { authenticatedApi } from './session';

const money = z.string().regex(/^-?\d+$/);
const report = z.object({
  summary: z.object({ collected: money, refunded: money, netRevenue: money, orderCount: z.number().int(), transactionCount: z.number().int(), refundCount: z.number().int() }),
  series: z.array(z.object({ period: z.string(), collected: money, refunded: money, netRevenue: money })),
  transactions: z.array(z.object({ id: z.uuid(), orderId: z.uuid(), orderCode: z.string(), kind: z.enum(['PAYMENT', 'REFUND']), method: z.string(), occurredAt: z.string(), amount: money })),
  topItems: z.array(z.object({ menuItemId: z.uuid(), name: z.string(), quantity: money, orderCount: z.number(), itemTotal: money })),
  total: z.number().int(), page: z.number(), pageSize: z.number(), generatedAt: z.string(),
  filter: z.object({ from: z.string(), to: z.string(), groupBy: z.enum(['day', 'month']), timezone: z.literal('Asia/Ho_Chi_Minh'), startUtc: z.string(), endUtcExclusive: z.string() }),
});
export type RevenueReport = z.infer<typeof report>;
export type RevenueFilter = { from: string; to: string; groupBy: 'day' | 'month'; page: number; pageSize: number };
export const getRevenue = async (filter: RevenueFilter, signal?: AbortSignal) => report.parse((await authenticatedApi.get('/admin/revenue', { params: filter, signal })).data.data);
export async function exportRevenue(filter: RevenueFilter) {
  try {
    const response = await authenticatedApi.get<Blob>('/admin/revenue/export', { params: filter, responseType: 'blob', timeout: 60000 });
    if (!String(response.headers['content-type']).includes('spreadsheetml.sheet')) throw new Error('Invalid revenue workbook response');
    return response.data;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.data instanceof Blob && error.response.data.size < 64000) {
      try { error.response.data = JSON.parse(await error.response.data.text()); } catch { /* preserve original HTTP error */ }
    }
    throw error;
  }
}
export const vietnamToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export function monthDates(month: string) {
  const [year, m] = month.split('-').map(Number);
  return { from: `${month}-01`, to: `${month}-${new Date(Date.UTC(year!, m!, 0)).getUTCDate()}` };
}
