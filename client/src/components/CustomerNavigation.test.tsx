import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Header } from './Header';
import { OrderDetailPage } from '../pages/OrderPages';
import { AccountPage, RoleAreaPage } from '../pages/SessionPages';
import { useSession } from '../hooks/useSession';
import { authenticatedApi, refreshUserProfile } from '../services/session';
import { getOrderReviews, type OwnReview } from '../services/reviews';
import { getFoodOrder, type FoodOrder } from '../services/orders';

vi.mock('../hooks/useSession', () => ({ useSession: vi.fn() }));
vi.mock('../services/session', async () => ({ ...await vi.importActual('../services/session'), authenticatedApi: { get: vi.fn() }, refreshUserProfile: vi.fn() }));
vi.mock('../services/cart', async () => ({ ...await vi.importActual('../services/cart'), useCart: () => [] }));
vi.mock('../services/orders', async () => ({ ...await vi.importActual('../services/orders'), getFoodOrder: vi.fn() }));
vi.mock('../services/reviews', async () => ({ ...await vi.importActual('../services/reviews'), getOrderReviews: vi.fn() }));
vi.mock('./CashPanel', () => ({ CashPanel: () => null, CheckoutPaymentMethods: () => null }));

const id = 'a1111111-1111-4111-8111-111111111111';
const customer = { id, fullName: 'Khách Maison', email: 'qa-navigation@example.invalid', phone: null, roleCode: 'CUSTOMER' as const, emailVerified: true, phoneVerified: false, googleLinked: true, hasPassword: true };
const review: OwnReview = { id, orderId: id, orderItemId: null, menuItemId: null, reviewType: 'SERVICE', rating: 5, comment: 'Trải nghiệm rất tốt.', moderationStatus: 'PENDING', moderationReason: null, version: 1, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', editableUntil: '2026-12-08T00:00:00Z', canEdit: true };
const payload = { order: { id, code: 'MD-NAV-QA', status: 'COMPLETED' }, eligible: true, editWindowHours: 168, targets: [{ reviewType: 'SERVICE' as const, orderItemId: null, menuItemId: null, label: 'Trải nghiệm dịch vụ', review: null as OwnReview | null }] };
const order: FoodOrder = { id, code: 'MD-NAV-QA', type: 'TAKEAWAY', status: 'COMPLETED', paymentStatus: 'PAID', contactName: customer.fullName, contactPhone: '+84901234567', deliveryAddress: null, deliveryNote: null, requestedReadyAt: null, reservationId: null, tableId: null, promotionCode: null, version: 5, createdAt: '2026-12-01T00:00:00Z', currency: 'VND', subtotal: '100000', discountAmount: '0', taxAmount: '0', serviceFeeAmount: '0', deliveryFeeAmount: '0', totalAmount: '100000', items: [], histories: [] };
function Location() { const location = useLocation(); return <p data-testid="destination">{location.pathname}{location.hash}</p>; }
function show(element: React.ReactNode, path = '/') {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><MemoryRouter initialEntries={[path]}>{element}<Location /></MemoryRouter></QueryClientProvider>);
}
function asRole(roleCode: 'CUSTOMER' | 'STAFF' | 'ADMIN') { vi.mocked(useSession).mockReturnValue({ user: { ...customer, roleCode }, loading: false, expiresAt: null, accessToken: null }); }
beforeEach(() => {
  vi.clearAllMocks(); asRole('CUSTOMER');
  vi.mocked(authenticatedApi.get).mockResolvedValue({ data: { data: { message: 'Chào mừng khách hàng.' } } });
  vi.mocked(refreshUserProfile).mockResolvedValue(undefined);
  vi.mocked(getOrderReviews).mockResolvedValue(payload);
  vi.mocked(getFoodOrder).mockResolvedValue(order);
});

describe('CUSTOMER navigation (frontend fixtures only)', () => {
  it('offers all four existing destinations on the customer dashboard', async () => {
    show(<RoleAreaPage area="customer" />, '/khach-hang');
    expect(await screen.findByText('Chào mừng khách hàng.')).toBeVisible();
    const nav = screen.getByRole('navigation', { name: 'Chức năng khách hàng' });
    for (const [name, path] of [['Đặt bàn của tôi', '/tai-khoan/dat-ban'], ['Đơn hàng của tôi', '/tai-khoan/don-hang'], ['Đánh giá của tôi', '/tai-khoan/danh-gia'], ['Thông tin tài khoản', '/tai-khoan']]) {
      expect(within(nav).getByText(name!).closest('a')).toHaveAttribute('href', path);
    }
    const reviews = within(nav).getByRole('link', { name: /^Đánh giá của tôi/ });
    reviews.focus(); await userEvent.keyboard('{Enter}');
    expect(screen.getByTestId('destination')).toHaveTextContent('/tai-khoan/danh-gia');
    expect(authenticatedApi.get).toHaveBeenCalledWith('/auth/customer');
  });
  it('makes reviews available in the account page without changing Google linking', async () => {
    show(<AccountPage />, '/tai-khoan');
    expect(screen.getByRole('link', { name: 'Đánh giá của tôi' })).toHaveAttribute('href', '/tai-khoan/danh-gia');
    expect(screen.getByText('Google đã liên kết')).toBeVisible();
    expect(screen.queryByLabelText('Mật khẩu hiện tại để liên kết Google')).not.toBeInTheDocument();
    await waitFor(() => expect(refreshUserProfile).toHaveBeenCalled());
  });
  it('opens the account menu and restores keyboard focus with Escape', async () => {
    const user = userEvent.setup(); show(<Header />);
    const summary = screen.getByLabelText('Mở menu tài khoản');
    await user.click(summary);
    expect(summary.closest('details')).toHaveAttribute('open');
    expect(screen.getByRole('link', { name: 'Đánh giá của tôi' })).toBeVisible();
    screen.getByRole('link', { name: 'Đánh giá của tôi' }).focus();
    await user.keyboard('{Escape}');
    expect(summary.closest('details')).not.toHaveAttribute('open'); expect(summary).toHaveFocus();
  });
  it('navigates from the mobile account menu and closes both disclosures', async () => {
    const user = userEvent.setup(); show(<Header />);
    const toggle = screen.getByRole('button', { name: 'Mở điều hướng' });
    await user.click(toggle); await user.click(screen.getByLabelText('Mở menu tài khoản'));
    await user.click(screen.getByRole('link', { name: 'Đánh giá của tôi' }));
    expect(screen.getByTestId('destination')).toHaveTextContent('/tai-khoan/danh-gia');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText('Mở menu tài khoản').closest('details')).not.toHaveAttribute('open');
  });
  it.each(['STAFF', 'ADMIN'] as const)('does not expose CUSTOMER links to %s', role => {
    asRole(role); show(<><Header /><AccountPage /></>);
    expect(screen.queryByLabelText('Mở menu tài khoản')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Đánh giá của tôi' })).not.toBeInTheDocument();
  });
  it('does not show private account navigation to guests', () => {
    vi.mocked(useSession).mockReturnValue({ user: null, loading: false, expiresAt: null, accessToken: null }); show(<Header />);
    expect(screen.queryByLabelText('Mở menu tài khoản')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Đăng nhập' })).toBeVisible();
  });
});

describe('completed-order review entry', () => {
  it('links a new owner review to the existing form and reuses its request', async () => {
    show(<OrderDetailPage />);
    expect(await screen.findByRole('link', { name: 'Viết đánh giá' })).toHaveAttribute('href', '#danh-gia-don-hang');
    expect(await screen.findByRole('button', { name: 'Viết đánh giá Trải nghiệm dịch vụ' })).toBeVisible();
    expect(document.getElementById('danh-gia-don-hang')).toHaveAttribute('tabindex', '-1');
    expect(getOrderReviews).toHaveBeenCalledTimes(1);
  });
  it.each(['PENDING', 'PUBLISHED', 'REJECTED', 'HIDDEN'] as const)('offers editing an existing %s review while allowed', async moderationStatus => {
    vi.mocked(getOrderReviews).mockResolvedValue({ ...payload, targets: [{ ...payload.targets[0]!, review: { ...review, moderationStatus } }] }); show(<OrderDetailPage />);
    expect(await screen.findByRole('link', { name: 'Sửa đánh giá' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Sửa đánh giá Trải nghiệm dịch vụ' })).toBeVisible();
  });
  it('offers viewing only after the edit deadline', async () => {
    vi.mocked(getOrderReviews).mockResolvedValue({ ...payload, targets: [{ ...payload.targets[0]!, review: { ...review, canEdit: false } }] }); show(<OrderDetailPage />);
    expect(await screen.findByRole('link', { name: 'Xem đánh giá' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Sửa đánh giá/ })).not.toBeInTheDocument();
  });
  it('does not offer reviews on an incomplete order', async () => {
    vi.mocked(getFoodOrder).mockResolvedValue({ ...order, status: 'READY' }); show(<OrderDetailPage />);
    await screen.findByText('MD-NAV-QA'); expect(getOrderReviews).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: /^(Viết|Sửa|Xem) đánh giá$/ })).not.toBeInTheDocument();
  });
  it('does not offer customer review actions on the STAFF detail', async () => {
    asRole('STAFF'); show(<OrderDetailPage staff />);
    await screen.findByText('MD-NAV-QA'); expect(getOrderReviews).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: /^(Viết|Sửa|Xem) đánh giá$/ })).not.toBeInTheDocument();
  });
  it('does not invent eligibility when the owner API denies access', async () => {
    vi.mocked(getOrderReviews).mockRejectedValue(new Error('Owner-only fixture denial')); show(<OrderDetailPage />);
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.queryByRole('link', { name: /^(Viết|Sửa|Xem) đánh giá$/ })).not.toBeInTheDocument();
  });
});
