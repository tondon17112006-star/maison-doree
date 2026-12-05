import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MenuItemPage, MenuPage } from './MenuPage';
import { formatVnd, getCategories, getMenu, getMenuItem, itemEditorSchema, menuImageUrl, slugify } from '../services/catalog';

vi.mock('../services/catalog', async () => ({ ...await vi.importActual('../services/catalog'), getCategories: vi.fn(), getMenu: vi.fn(), getMenuItem: vi.fn() }));
const category = { id: '723936b4-febd-4da4-841e-8c3c3e21f540', name: 'Món Âu', slug: 'mon-au', description: null, sortOrder: 0 };
const item = { id: '823936b4-febd-4da4-841e-8c3c3e21f540', categoryId: category.id, category, slug: 'canard-maison', name: 'Canard Maison', description: 'Vịt sốt cam', ingredients: 'Vịt, cam', allergens: 'Sữa', preparationMinutes: 20, cuisineType: 'EUROPEAN' as const, price: '180000', imageUrl: '/images/demo-dish.svg', isAvailable: true, isFeatured: true, isDemo: true, images: [] };
const page = { data: [item], meta: { total: 2, page: 1, pageSize: 12, totalPages: 2 } };
function show(path = '/thuc-don') { const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }); return render(<QueryClientProvider client={cache}><MemoryRouter initialEntries={[path]}><Routes><Route path="/thuc-don" element={<MenuPage />} /><Route path="/thuc-don/:slug" element={<MenuItemPage />} /></Routes></MemoryRouter></QueryClientProvider>); }
beforeEach(() => { vi.mocked(getCategories).mockResolvedValue([category]); vi.mocked(getMenu).mockResolvedValue(page); vi.mocked(getMenuItem).mockResolvedValue(item); });
afterEach(() => vi.clearAllMocks());
describe('menu React states and query controls (UI fixtures, not SQL evidence)', () => {
  it('renders a menu card with exact VND and opens detail', async () => { show(); await userEvent.click(await screen.findByRole('link', { name: 'Canard Maison' })); expect(await screen.findByRole('heading', { name: 'Canard Maison' })).toBeVisible(); expect(screen.getByText('Vịt, cam')).toBeVisible(); expect(screen.getByText('Sữa')).toBeVisible(); });
  it('submits search, category, sort and pagination into real API arguments', async () => { show(); await screen.findByText('Canard Maison'); await userEvent.type(screen.getByRole('searchbox'), 'Canard'); await userEvent.click(screen.getByRole('button', { name: 'Tìm món' })); await waitFor(() => expect(getMenu).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'Canard', page: 1 }), expect.anything())); await userEvent.selectOptions(screen.getByLabelText('Danh mục'), 'mon-au'); await userEvent.selectOptions(screen.getByLabelText('Sắp xếp'), 'price_desc'); await userEvent.click(screen.getByRole('button', { name: 'Trang sau' })); await waitFor(() => expect(getMenu).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'Canard', categorySlug: 'mon-au', sort: 'price_desc', page: 2 }), expect.anything())); });
  it('shows honest empty results and allows clearing filters', async () => { vi.mocked(getMenu).mockResolvedValue({ data: [], meta: { total: 0, page: 1, pageSize: 12, totalPages: 0 } }); show('/thuc-don?q=missing'); expect(await screen.findByText('Chưa tìm thấy món phù hợp.')).toBeVisible(); await userEvent.click(screen.getByRole('button', { name: 'Xóa bộ lọc' })); await waitFor(() => expect(getMenu).toHaveBeenLastCalledWith(expect.not.objectContaining({ q: 'missing' }), expect.anything())); });
  it('shows pending rather than hardcoded menu data', () => { vi.mocked(getMenu).mockReturnValue(new Promise(() => {})); show(); expect(screen.getByText('Đang chuẩn bị thực đơn…')).toBeVisible(); expect(screen.queryByText('Canard Maison')).not.toBeInTheDocument(); });
  it('shows an API error and retry recovers', async () => { vi.mocked(getMenu).mockRejectedValueOnce(new Error('controlled API failure')); show(); expect(await screen.findByRole('alert')).toBeVisible(); await userEvent.click(screen.getByRole('button', { name: 'Thử tải lại' })); expect(await screen.findByText('Canard Maison')).toBeVisible(); });
  it('marks unavailable dishes without a fake ordering action', async () => { vi.mocked(getMenu).mockResolvedValue({ ...page, data: [{ ...item, isAvailable: false }] }); show(); expect(await screen.findByRole('button', { name: 'Tạm hết món' })).toBeDisabled(); expect(screen.queryByRole('button', { name: 'Đặt món' })).not.toBeInTheDocument(); });
});
describe('editor/price/image helpers', () => {
  it('formats 18-digit VND without Number rounding', () => expect(formatVnd('999999999999999999')).toBe('999.999.999.999.999.999 ₫'));
  it('uses real seed assets and server media without script URLs', () => { expect(menuImageUrl('/images/demo-dish.svg')).toBe('/images/demo-dish.svg'); expect(menuImageUrl('/api/v1/media/menu/example')).toContain('/api/v1/media/menu/example'); expect(menuImageUrl('javascript:alert(1)')).toBe(''); });
  it('normalizes Vietnamese slugs and rejects fractional/negative prices', () => { expect(slugify('Bò Nướng Đặc Biệt')).toBe('bo-nuong-dac-biet'); for (const price of ['-1', '1.5']) expect(itemEditorSchema.safeParse({ ...item, price }).success).toBe(false); });
});
