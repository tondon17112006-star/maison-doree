import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MenuPage } from './MenuPage';
import { getCategories, getMenu } from '../services/catalog';
import { priceRange, readMenuFilters } from '../services/menu-filters';
vi.mock('../services/catalog', async () => ({ ...await vi.importActual('../services/catalog'), getCategories: vi.fn(), getMenu: vi.fn() }));
vi.mock('../hooks/useSession', () => ({ useSession: () => ({ user: null, loading: false }) }));
const id = 'a1111111-1111-4111-8111-111111111111';
const category = { id, name: 'Món Á', slug: 'mon-a', description: null, sortOrder: 0 };
const item = { id, categoryId: id, category, slug: 'mon-maison', name: 'Món Maison', description: 'Món được lọc', ingredients: null, cuisineType: 'ASIAN' as const, price: '100000', imageUrl: null, isAvailable: false, isFeatured: false, isDemo: true };
const result = { data: [item], meta: { total: 15, page: 1, pageSize: 12, totalPages: 2 } };
function Navigation() { const location = useLocation(), navigate = useNavigate(); return <><output data-testid="url">{location.pathname}{location.search}</output><button onClick={() => navigate(-1)}>Back fixture</button></>; }
function show(path = '/thuc-don') { return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><MemoryRouter initialEntries={[path]}><Navigation /><Routes><Route path="/thuc-don" element={<MenuPage />} /><Route path="/thuc-don/:slug" element={<p>Chi tiết fixture</p>} /></Routes></MemoryRouter></QueryClientProvider>); }
beforeEach(() => { vi.clearAllMocks(); vi.mocked(getCategories).mockResolvedValue([category]); vi.mocked(getMenu).mockResolvedValue(result); });
describe('menu URL/filter contracts', () => {
  it('parses all shareable controls without converting exact 18-digit prices to Number', () => {
    expect(readMenuFilters(new URLSearchParams('q=Maison&category=mon-a&minPrice=0&maxPrice=999999999999999999&cuisineType=ASIAN&isAvailable=false&sort=price_desc&page=2')).filters).toMatchObject({ q: 'Maison', categorySlug: 'mon-a', minPrice: '0', maxPrice: '999999999999999999', cuisineType: 'ASIAN', isAvailable: 'false', sort: 'price_desc', page: 2, pageSize: 12 });
  });
  it.each(['minPrice=-1', 'minPrice=1.5&maxPrice=2', 'maxPrice=1000000000000000000', 'minPrice=2&maxPrice=1', 'cuisineType=ADMIN', 'isAvailable=0', 'page=0', 'page=1&page=2', 'q=x&q=y', 'category=%3Cscript%3E'])('rejects invalid linked filters %s', value => { expect(readMenuFilters(new URLSearchParams(value)).error).not.toBeNull(); });
  it('does not throw on malformed price pairs', () => { expect(priceRange.safeParse({ minPrice: 'abc', maxPrice: '1' }).success).toBe(false); });
});
describe('advanced menu React controls (logic fixtures only)', () => {
  it('restores all fields from URL and passes the complete API filter and AbortSignal', async () => {
    show('/thuc-don?q=Maison&category=mon-a&minPrice=50000&maxPrice=150000&cuisineType=ASIAN&isAvailable=false&sort=price_desc&page=2');
    await screen.findByRole('heading', { name: 'Món Maison' });
    expect(screen.getByRole('searchbox')).toHaveValue('Maison'); expect(screen.getByLabelText('Giá từ')).toHaveValue('50000'); expect(screen.getByLabelText('Giá đến')).toHaveValue('150000');
    expect(screen.getByLabelText('Loại ẩm thực')).toHaveValue('ASIAN'); expect(screen.getByLabelText('Tình trạng món')).toHaveValue('false');
    expect(getMenu).toHaveBeenLastCalledWith(expect.objectContaining({ categorySlug: 'mon-a', minPrice: '50000', maxPrice: '150000', isAvailable: 'false', cuisineType: 'ASIAN', page: 2 }), expect.any(AbortSignal));
    expect(screen.getByRole('button', { name: 'Tạm hết món' })).toBeDisabled();
  });
  it('applies both prices atomically, preserves other controls and resets page', async () => {
    show('/thuc-don?category=mon-a&cuisineType=ASIAN&isAvailable=false&page=2'); await screen.findByRole('heading', { name: 'Món Maison' });
    await userEvent.type(screen.getByLabelText('Giá từ'), '0'); await userEvent.type(screen.getByLabelText('Giá đến'), '999999999999999999'); await userEvent.click(screen.getByRole('button', { name: 'Áp dụng giá' }));
    await waitFor(() => expect(getMenu).toHaveBeenLastCalledWith(expect.objectContaining({ minPrice: '0', maxPrice: '999999999999999999', categorySlug: 'mon-a', cuisineType: 'ASIAN', isAvailable: 'false', page: 1 }), expect.anything()));
    expect(screen.getByTestId('url')).not.toHaveTextContent('page=2');
  });
  it('rejects reversed draft prices without requesting or showing mismatched results', async () => {
    show(); await screen.findByRole('heading', { name: 'Món Maison' }); await userEvent.type(screen.getByLabelText('Giá từ'), '200000'); await userEvent.type(screen.getByLabelText('Giá đến'), '100000'); await userEvent.click(screen.getByRole('button', { name: 'Áp dụng giá' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Giá tối đa'); expect(getMenu).toHaveBeenCalledTimes(1);
  });
  it('changes cuisine/status with existing search/category/price/sort and resets pagination', async () => {
    show('/thuc-don?q=Maison&category=mon-a&minPrice=0&sort=price_asc&page=2'); await screen.findByRole('heading', { name: 'Món Maison' });
    await userEvent.selectOptions(screen.getByLabelText('Loại ẩm thực'), 'EUROPEAN'); await userEvent.selectOptions(screen.getByLabelText('Tình trạng món'), 'false');
    await waitFor(() => expect(getMenu).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'Maison', categorySlug: 'mon-a', minPrice: '0', sort: 'price_asc', cuisineType: 'EUROPEAN', isAvailable: 'false', page: 1 }), expect.anything()));
    await userEvent.click(screen.getByRole('button', { name: 'Trang sau' })); await waitFor(() => expect(getMenu).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, isAvailable: 'false', cuisineType: 'EUROPEAN' }), expect.anything()));
  });
  it('clears URL and unsubmitted drafts even when no URL filter was applied', async () => {
    show(); await screen.findByRole('heading', { name: 'Món Maison' }); await userEvent.type(screen.getByRole('searchbox'), 'draft'); await userEvent.type(screen.getByLabelText('Giá từ'), '123'); await userEvent.click(screen.getByRole('button', { name: 'Xóa toàn bộ bộ lọc' }));
    expect(screen.getByRole('searchbox')).toHaveValue(''); expect(screen.getByLabelText('Giá từ')).toHaveValue(''); expect(screen.getByTestId('url')).toHaveTextContent(/^\/thuc-don$/);
  });
  it('restores URL price drafts with browser Back', async () => {
    show('/thuc-don?minPrice=50000&isAvailable=false'); await screen.findByRole('heading', { name: 'Món Maison' }); await userEvent.selectOptions(screen.getByLabelText('Loại ẩm thực'), 'EUROPEAN'); await userEvent.click(screen.getByRole('button', { name: 'Xóa toàn bộ bộ lọc' })); await userEvent.click(screen.getByRole('button', { name: 'Back fixture' }));
    expect(screen.getByLabelText('Giá từ')).toHaveValue('50000'); expect(screen.getByLabelText('Tình trạng món')).toHaveValue('false'); expect(screen.getByLabelText('Loại ẩm thực')).toHaveValue('EUROPEAN');
  });
  it('does not request an invalid URL or silently show unfiltered dishes; reset recovers', async () => {
    show('/thuc-don?minPrice=oops&maxPrice=100000'); expect(screen.getByRole('alert')).toHaveTextContent('Giá'); expect(getMenu).not.toHaveBeenCalled(); expect(screen.queryByText('Đang chuẩn bị thực đơn…')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Xóa toàn bộ bộ lọc' })); expect(await screen.findByRole('heading', { name: 'Món Maison' })).toBeVisible();
  });
  it('shows loading and never displays a late result from an older filter, even if transport ignores abort', async () => {
    let oldResolve: (v: typeof result) => void = () => {};
    vi.mocked(getMenu).mockImplementation(filters => filters.cuisineType === 'ASIAN' ? new Promise(resolve => { oldResolve = resolve; }) : Promise.resolve({ ...result, data: [{ ...item, name: 'Món Âu mới', cuisineType: 'EUROPEAN' }] }));
    show('/thuc-don?cuisineType=ASIAN'); expect(screen.getByText('Đang chuẩn bị thực đơn…')).toBeVisible(); await userEvent.selectOptions(screen.getByLabelText('Loại ẩm thực'), 'EUROPEAN'); expect(await screen.findByRole('heading', { name: 'Món Âu mới' })).toBeVisible();
    await act(async () => { oldResolve(result); await Promise.resolve(); }); expect(screen.queryByRole('heading', { name: 'Món Maison' })).not.toBeInTheDocument(); expect(screen.getByRole('heading', { name: 'Món Âu mới' })).toBeVisible();
  });
  it('retains applied URL for every detail link and displays honest API empty/error/retry', async () => {
    vi.mocked(getMenu).mockRejectedValueOnce(new Error('network fixture')); show('/thuc-don?isAvailable=false&minPrice=50000'); expect(await screen.findByRole('alert')).toBeVisible(); await userEvent.click(screen.getByRole('button', { name: 'Thử tải lại' })); const link = await screen.findByRole('link', { name: 'Món Maison' }); expect(link).toHaveAttribute('href', '/thuc-don/mon-maison');
    vi.mocked(getMenu).mockResolvedValue({ data: [], meta: { total: 0, page: 1, pageSize: 12, totalPages: 0 } }); await userEvent.selectOptions(screen.getByLabelText('Loại ẩm thực'), 'OTHER'); expect(await screen.findByRole('heading', { name: 'Chưa tìm thấy món phù hợp.' })).toBeVisible();
  });
});
