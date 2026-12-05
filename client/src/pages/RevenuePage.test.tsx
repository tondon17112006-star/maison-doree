import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RevenuePage } from './RevenuePage';
import { ProtectedRoute } from '../components/ProtectedRoute';
import { useSession } from '../hooks/useSession';
import { exportRevenue, getRevenue, monthDates, type RevenueReport } from '../services/revenue';
vi.mock('../hooks/useSession', () => ({ useSession: vi.fn() }));
vi.mock('../services/revenue', async () => ({ ...await vi.importActual('../services/revenue'), getRevenue: vi.fn(), exportRevenue: vi.fn(), vietnamToday: () => '2026-11-30' }));
const id = 'a1111111-1111-4111-8111-111111111111';
const data: RevenueReport = { summary: { collected: '776000', refunded: '100000', netRevenue: '676000', orderCount: 1, transactionCount: 1, refundCount: 1 }, filter: { from: '2026-11-01', to: '2026-11-30', groupBy: 'day', timezone: 'Asia/Ho_Chi_Minh', startUtc: '2026-10-31T17:00:00Z', endUtcExclusive: '2026-11-30T17:00:00Z' }, page: 1, pageSize: 20, total: 2, generatedAt: '2026-12-03T06:00:00Z', series: [{ period: '2026-11-30', collected: '776000', refunded: '100000', netRevenue: '676000' }], topItems: [{ menuItemId: id, name: 'Món đã mua', quantity: '4', orderCount: 1, itemTotal: '776000' }], transactions: [{ id, orderId: id, orderCode: 'MD-ORDER', kind: 'PAYMENT', amount: '776000', method: 'CASH', occurredAt: '2026-11-30T14:31:04Z' }] };
function show() { return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><MemoryRouter initialEntries={['/quan-tri/doanh-thu']}><Routes><Route element={<ProtectedRoute roles={['ADMIN']} />}><Route path="/quan-tri/doanh-thu" element={<RevenuePage />} /></Route><Route path="/dang-nhap" element={<p>Trang đăng nhập</p>} /></Routes></MemoryRouter></QueryClientProvider>); }
beforeEach(() => { vi.clearAllMocks(); vi.mocked(useSession).mockReturnValue({ user: { id, roleCode: 'ADMIN' }, loading: false } as ReturnType<typeof useSession>); vi.mocked(getRevenue).mockResolvedValue(data); });
describe('ADMIN revenue UI (frontend logic fixtures only)', () => {
  it('uses Vietnam month dates including leap February', () => { expect(monthDates('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' }); });
  it('shows loading without fabricated totals', () => { vi.mocked(getRevenue).mockReturnValue(new Promise(() => {})); show(); expect(screen.getByText('Đang tải doanh thu…')).toBeVisible(); expect(screen.queryByText('776.000 ₫')).not.toBeInTheDocument(); });
  it('shows real API error and allows retry', async () => { vi.mocked(getRevenue).mockRejectedValueOnce(new Error('controlled')); show(); expect(await screen.findByRole('alert')).toBeVisible(); await userEvent.click(screen.getByRole('button', { name: 'Tải lại doanh thu' })); expect(await screen.findByRole('button', { name: 'Xuất Excel' })).toBeEnabled(); });
  it('renders backend totals, chart, snapshot dishes and VND transaction details', async () => {
    show(); await screen.findByRole('button', { name: 'Xuất Excel' });
    expect(screen.getByText('Doanh thu thuần', { selector: 'dt' }).parentElement).toHaveTextContent('676.000 ₫');
    expect(screen.getByRole('img', { name: 'Biểu đồ doanh thu thuần' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'MD-ORDER' })).toHaveAttribute('href', `/nhan-vien/don-hang/${id}`);
    expect(within(screen.getByRole('region', { name: 'Món bán chạy' })).getByText('Món đã mua')).toBeVisible();
  });
  it('submits exact day bounds and resets pagination', async () => {
    show(); await screen.findByRole('button', { name: 'Xuất Excel' }); await userEvent.selectOptions(screen.getByLabelText('Loại bộ lọc'), 'day');
    await userEvent.clear(screen.getByLabelText('Ngày', { exact: true })); await userEvent.type(screen.getByLabelText('Ngày', { exact: true }), '2026-11-30'); await userEvent.click(screen.getByRole('button', { name: 'Xem báo cáo' }));
    await waitFor(() => expect(getRevenue).toHaveBeenLastCalledWith({ from: '2026-11-30', to: '2026-11-30', groupBy: 'day', page: 1, pageSize: 20 }, expect.any(AbortSignal)));
  });
  it('rejects reversed ranges before making a new API call', async () => {
    show(); await screen.findByRole('button', { name: 'Xuất Excel' }); await userEvent.selectOptions(screen.getByLabelText('Loại bộ lọc'), 'range');
    const input = screen.getByLabelText('Từ ngày'); await userEvent.clear(input); await userEvent.type(input, '2026-12-02'); await userEvent.click(screen.getByRole('button', { name: 'Xem báo cáo' })); expect(await screen.findByRole('alert')).toHaveTextContent('366'); expect(getRevenue).toHaveBeenCalledTimes(1);
  });
  it('represents empty data and no actual refunds honestly', async () => { vi.mocked(getRevenue).mockResolvedValue({ ...data, summary: { collected: '0', refunded: '0', netRevenue: '0', orderCount: 0, transactionCount: 0, refundCount: 0 }, total: 0, transactions: [], series: [], topItems: [] }); show(); expect(await screen.findByText('Chưa có giao dịch thu hoặc hoàn thành công trong khoảng này.')).toBeVisible(); expect(screen.queryByRole('img')).not.toBeInTheDocument(); });
  it('prevents duplicate export and displays API export errors', async () => {
    let reject: (e: Error) => void = () => {}; vi.mocked(exportRevenue).mockReturnValue(new Promise((_resolve, r) => { reject = r; })); show(); const button = await screen.findByRole('button', { name: 'Xuất Excel' }); await userEvent.dblClick(button); expect(exportRevenue).toHaveBeenCalledTimes(1); expect(button).toBeDisabled(); reject(new Error('controlled export')); expect(await screen.findByRole('alert')).toBeVisible(); expect(button).toBeEnabled();
  });
  it('keeps large/negative money exact in the UI', async () => { vi.mocked(getRevenue).mockResolvedValue({ ...data, summary: { ...data.summary, collected: '999999999999999997', netRevenue: '-999999999999999997' } }); show(); await screen.findByRole('button', { name: 'Xuất Excel' }); expect(screen.getByText('Doanh thu thuần', { selector: 'dt' }).parentElement).toHaveTextContent('-999.999.999.999.999.997 ₫'); });
  it.each(['CUSTOMER', 'STAFF'] as const)('blocks %s before fetching revenue', async roleCode => { vi.mocked(useSession).mockReturnValue({ user: { id, roleCode }, loading: false } as ReturnType<typeof useSession>); show(); expect(screen.getByRole('alert')).toHaveTextContent('403'); expect(getRevenue).not.toHaveBeenCalled(); });
  it('redirects unauthenticated visitors to existing login', async () => { vi.mocked(useSession).mockReturnValue({ user: null, loading: false } as ReturnType<typeof useSession>); show(); expect(await screen.findByText('Trang đăng nhập')).toBeVisible(); expect(getRevenue).not.toHaveBeenCalled(); });
});
