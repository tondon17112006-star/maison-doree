import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RegistrationPage } from './RegistrationPage';
import { VerificationPage } from './VerificationPage';
import { getVerificationStatus, registerCustomer, saveRegistrationReceipt, type RegistrationReceipt } from '../services/auth';

vi.mock('../services/auth', async importOriginal => {
  const actual = await importOriginal<typeof import('../services/auth')>();
  return { ...actual, registerCustomer: vi.fn(), getVerificationStatus: vi.fn(), resendOtp: vi.fn(), verifyOtp: vi.fn() };
});

const clients: QueryClient[] = [];
const fixtureToken = 'accessibility-fixture-capability-not-a-real-secret';
function receipt(): RegistrationReceipt {
  return {
    challengeId: '33333333-3333-4333-8333-333333333333', verificationToken: fixtureToken,
    channel: 'EMAIL', maskedDestination: 'k•••@example.invalid',
    expiresAt: new Date(Date.now() + 300000).toISOString(), resendAfter: new Date(Date.now() + 60000).toISOString(),
    deliveryStatus: 'QUEUED', verified: false, message: 'Yêu cầu đang chờ gửi.',
  };
}
function renderScreen(screenName: 'register' | 'verify') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  clients.push(client);
  // The real AppLayout supplies the main landmark. Include that shell semantic
  // when auditing isolated page components instead of inventing a missing-main
  // violation that is not present in the application.
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[screenName === 'register' ? '/dang-ky' : '/xac-thuc']}><main>{screenName === 'register' ? <RegistrationPage /> : <VerificationPage />}</main></MemoryRouter></QueryClientProvider>);
}
async function expectAccessibleDom() {
  // jsdom cannot measure rendered contrast, viewport layout or responsive
  // overflow. This audit covers DOM/ARIA only, and is not visual browser QA.
  const result = await axe.run(document, { rules: { 'color-contrast': { enabled: false } } });
  expect(result.violations.map(item => ({ id: item.id, targets: item.nodes.map(node => node.target) }))).toEqual([]);
}
function expectNoCapabilityInMarkup() {
  expect(document.body.innerHTML).not.toContain(fixtureToken);
  for (const link of document.querySelectorAll('a')) {
    expect(link.getAttribute('href')).not.toContain('verificationToken');
    expect(link.getAttribute('href')).not.toContain(fixtureToken);
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  document.documentElement.lang = 'vi';
  vi.mocked(getVerificationStatus).mockResolvedValue(receipt());
});
afterEach(() => {
  for (const client of clients.splice(0)) client.clear();
  sessionStorage.clear();
});

describe('Auth DOM and axe accessibility — API fixtures, not delivery or visual evidence', () => {
  it('names registration fields, channel controls and password visibility without axe violations', async () => {
    renderScreen('register');
    expect(screen.getByLabelText('Họ và tên')).toHaveAttribute('autocomplete', 'name');
    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText(/^Mật khẩu$/)).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Xác nhận mật khẩu')).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: 'Email' })).toHaveAttribute('aria-pressed', 'true');
    const reveal = screen.getByRole('button', { name: 'Hiện mật khẩu' });
    expect(reveal).toHaveAttribute('type', 'button');
    fireEvent.click(reveal);
    expect(screen.getByRole('button', { name: 'Ẩn mật khẩu' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Mật khẩu$/)).toHaveAttribute('type', 'text');
    await expectAccessibleDom();
  });

  it('connects Vietnamese invalid-field errors to their controls without submitting to an API', async () => {
    renderScreen('register');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản khách hàng' }));
    await screen.findByText('Nhập họ và tên từ 2 ký tự.');
    expect(screen.getByLabelText('Họ và tên')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Họ và tên')).toHaveAccessibleDescription('Nhập họ và tên từ 2 ký tự.');
    expect(screen.getByRole('checkbox')).toHaveAccessibleDescription('Bạn cần đồng ý điều khoản để đăng ký.');
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
    expect(registerCustomer).not.toHaveBeenCalled();
    await expectAccessibleDom();
  });

  it('gives terms a named modal with keyboard dismissal and focus return', async () => {
    renderScreen('register');
    const opener = screen.getByRole('button', { name: 'điều khoản đăng ký' });
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Điều khoản đăng ký' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('button', { name: 'Đóng điều khoản' })).toHaveFocus();
    await expectAccessibleDom();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('offers an accessible restart without querying another account when a capability is absent', async () => {
    renderScreen('verify');
    expect(screen.getByRole('heading', { level: 1, name: /Bắt đầu từ/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Đến trang đăng ký' })).toHaveAttribute('href', '/dang-ky');
    expect(getVerificationStatus).not.toHaveBeenCalled();
    expectNoCapabilityInMarkup();
    await expectAccessibleDom();
  });

  it('announces QUEUED and associates OTP guidance/errors without rendering the capability', async () => {
    saveRegistrationReceipt(receipt());
    renderScreen('verify');
    await screen.findByText(/Yêu cầu đang chờ gửi/);
    const input = screen.getByLabelText('Mã xác thực');
    expect(input).toHaveAttribute('autocomplete', 'one-time-code');
    expect(input).toHaveAttribute('inputmode', 'numeric');
    expect(input).toHaveAccessibleDescription(/Mã có hiệu lực trong/);
    expect(screen.getByRole('button', { name: /Gửi lại sau/ })).toBeDisabled();
    expect(screen.queryByText('ĐÃ XÁC THỰC')).not.toBeInTheDocument();
    fireEvent.change(input, { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác thực thông tin' }));
    await screen.findByText('Nhập đủ 6 chữ số của mã xác thực.');
    expect(input).toHaveAccessibleDescription(/Nhập đủ 6 chữ số/);
    expectNoCapabilityInMarkup();
    await expectAccessibleDom();
  });

  it('exposes a server-status failure as an alert with a real retry action, never success', async () => {
    saveRegistrationReceipt(receipt());
    vi.mocked(getVerificationStatus).mockRejectedValue({ isAxiosError: true, response: { data: { error: { code: 'DATABASE_UNAVAILABLE', message: 'Máy chủ chưa thể đọc trạng thái.' } } } });
    renderScreen('verify');
    await screen.findByText('Máy chủ chưa thể đọc trạng thái.');
    expect(screen.getByRole('alert')).toHaveTextContent('Máy chủ chưa thể đọc trạng thái.');
    expect(screen.getByRole('button', { name: 'Kiểm tra lại trạng thái' })).toBeEnabled();
    expect(screen.queryByText('ĐÃ XÁC THỰC')).not.toBeInTheDocument();
    expectNoCapabilityInMarkup();
    await expectAccessibleDom();
  });
});
