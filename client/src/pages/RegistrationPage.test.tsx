import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RegistrationPage } from './RegistrationPage';
import { VerificationPage } from './VerificationPage';
import { getVerificationStatus, readRegistrationReceipt, registerCustomer, resendOtp, saveRegistrationReceipt, verifyOtp, type RegistrationReceipt } from '../services/auth';

vi.mock('../services/auth', async importOriginal => {
  const actual = await importOriginal<typeof import('../services/auth')>();
  return { ...actual, registerCustomer: vi.fn(), getVerificationStatus: vi.fn(), resendOtp: vi.fn(), verifyOtp: vi.fn() };
});

function receipt(change: Partial<RegistrationReceipt> = {}): RegistrationReceipt {
  return {
    challengeId: '11111111-1111-4111-8111-111111111111', verificationToken: 'fixture-capability-not-a-real-secret', channel: 'EMAIL',
    maskedDestination: 'm***@example.com', expiresAt: new Date(Date.now() + 300000).toISOString(), resendAfter: new Date(Date.now() + 60000).toISOString(),
    deliveryStatus: 'SENT', verified: false, message: 'Yêu cầu đã được kênh gửi chấp nhận.', ...change,
  };
}
function renderAt(path = '/dang-ky') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const view = render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><Routes><Route path="/dang-ky" element={<RegistrationPage />} /><Route path="/xac-thuc" element={<VerificationPage />} /><Route path="/" element={<p>Trang chủ</p>} /></Routes></MemoryRouter></QueryClientProvider>);
  return { ...view, client };
}
function fillRegistration() {
  fireEvent.change(screen.getByLabelText('Họ và tên'), { target: { value: 'Nguyễn Mai' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), { target: { value: 'MAI@example.com' } });
  fireEvent.change(screen.getByLabelText(/^Mật khẩu$/), { target: { value: 'MaisonCustomer2026!' } });
  fireEvent.change(screen.getByLabelText('Xác nhận mật khẩu'), { target: { value: 'MaisonCustomer2026!' } });
  fireEvent.click(screen.getByRole('checkbox'));
}
beforeEach(() => { vi.clearAllMocks(); sessionStorage.clear(); vi.mocked(getVerificationStatus).mockResolvedValue(receipt()); });
afterEach(() => { sessionStorage.clear(); });

describe('Customer screens — automated API fixtures, not SMTP/SMS acceptance', () => {
  it('shows field errors and never calls the API for invalid registration', async () => {
    renderAt();
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản khách hàng' }));
    expect(await screen.findByText('Nhập họ và tên từ 2 ký tự.')).toBeInTheDocument();
    expect(screen.getByText('Bạn cần đồng ý điều khoản để đăng ký.')).toBeInTheDocument();
    expect(registerCustomer).not.toHaveBeenCalled();
  });
  it('offers readable terms and restores keyboard focus when closed', () => {
    renderAt();
    const open = screen.getByRole('button', { name: 'điều khoản đăng ký' });
    fireEvent.click(open);
    expect(screen.getByRole('dialog', { name: 'Điều khoản đăng ký' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng điều khoản' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(open).toHaveFocus();
  });
  it('normalizes the email and opens verification only after a validated API response', async () => {
    vi.mocked(registerCustomer).mockResolvedValue(receipt());
    renderAt(); fillRegistration();
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản khách hàng' }));
    expect(await screen.findByRole('heading', { name: /Một bước nhỏ/i })).toBeInTheDocument();
    expect(registerCustomer).toHaveBeenCalledWith(expect.objectContaining({ email: 'mai@example.com', acceptTerms: true }));
    expect(vi.mocked(registerCustomer).mock.calls[0]?.[0]).not.toHaveProperty('role');
    expect(readRegistrationReceipt()?.challengeId).toBe(receipt().challengeId);
  });
  it('does not double-submit while a registration request is in flight', async () => {
    let resolve!: (value: RegistrationReceipt) => void;
    vi.mocked(registerCustomer).mockReturnValue(new Promise(done => { resolve = done; }));
    renderAt(); fillRegistration();
    const button = screen.getByRole('button', { name: 'Tạo tài khoản khách hàng' });
    const form = button.closest('form')!;
    fireEvent.submit(form); fireEvent.submit(form);
    await waitFor(() => expect(registerCustomer).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'Đang gửi yêu cầu…' })).toBeDisabled();
    resolve(receipt());
    await screen.findByRole('heading', { name: /Một bước nhỏ/i });
  });
  it('reports an unavailable sending channel without pretending registration succeeded', async () => {
    vi.mocked(registerCustomer).mockRejectedValue({ isAxiosError: true, response: { data: { error: { code: 'INTEGRATION_NOT_CONFIGURED', message: 'Kênh gửi mã chưa được cấu hình.' } } } });
    renderAt(); fillRegistration(); fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản khách hàng' }));
    expect(await screen.findByText('Kênh gửi mã chưa được cấu hình.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Một bước nhỏ/i })).not.toBeInTheDocument();
    expect(readRegistrationReceipt()).toBeNull();
  });
  it('switches to Vietnamese mobile registration and emits no email field', async () => {
    vi.mocked(registerCustomer).mockResolvedValue(receipt({ channel: 'SMS', maskedDestination: '+84******678' }));
    renderAt(); fillRegistration();
    fireEvent.click(screen.getByRole('button', { name: 'Số điện thoại' }));
    fireEvent.change(screen.getByLabelText('Số di động Việt Nam'), { target: { value: '0912 345 678' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản khách hàng' }));
    await waitFor(() => expect(registerCustomer).toHaveBeenCalledWith(expect.objectContaining({ phone: '+84912345678' })));
    expect(vi.mocked(registerCustomer).mock.calls[0]?.[0]).not.toHaveProperty('email');
  });
  it('offers a safe restart when there is no browser-scoped capability', () => {
    renderAt('/xac-thuc');
    expect(screen.getByText(/Không có yêu cầu xác thực trong phiên/i)).toBeInTheDocument();
    expect(getVerificationStatus).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: /Đến trang đăng ký/ })).toHaveAttribute('href', '/dang-ky');
  });
  it('reads QUEUED from the API without claiming that a code was sent', async () => {
    saveRegistrationReceipt(receipt());
    vi.mocked(getVerificationStatus).mockResolvedValue(receipt({ deliveryStatus: 'QUEUED' }));
    renderAt('/xac-thuc');
    expect(await screen.findByText(/Yêu cầu đang chờ gửi/)).toBeInTheDocument();
    expect(screen.queryByText(/Mã đã được bàn giao/)).not.toBeInTheDocument();
  });
  it('shows actual FAILED delivery while keeping the account unverified', async () => {
    saveRegistrationReceipt(receipt());
    vi.mocked(getVerificationStatus).mockResolvedValue(receipt({ deliveryStatus: 'FAILED' }));
    renderAt('/xac-thuc');
    expect(await screen.findByText(/Gửi mã chưa thành công/)).toBeInTheDocument();
    expect(screen.queryByText('ĐÃ XÁC THỰC')).not.toBeInTheDocument();
  });
  it('shows expired codes and prevents submitting an expired OTP', async () => {
    const expired = receipt({ expiresAt: new Date(Date.now() - 1000).toISOString(), resendAfter: new Date(Date.now() - 1000).toISOString(), deliveryStatus: 'EXPIRED' });
    saveRegistrationReceipt(expired); vi.mocked(getVerificationStatus).mockResolvedValue(expired);
    renderAt('/xac-thuc');
    expect(await screen.findByText(/Mã đã hết hạn/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xác thực thông tin' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Gửi lại mã' })).toBeEnabled();
  });
  it('blocks resend until the server cooldown timestamp', async () => {
    saveRegistrationReceipt(receipt()); renderAt('/xac-thuc');
    await screen.findByText(/Mã đã được bàn giao/);
    expect(screen.getByRole('button', { name: /Gửi lại sau/ })).toBeDisabled();
    expect(resendOtp).not.toHaveBeenCalled();
  });
  it('requires six digits before calling verification', async () => {
    saveRegistrationReceipt(receipt()); renderAt('/xac-thuc');
    await screen.findByText(/Mã đã được bàn giao/);
    fireEvent.change(screen.getByLabelText('Mã xác thực'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác thực thông tin' }));
    expect(await screen.findByText('Nhập đủ 6 chữ số của mã xác thực.')).toBeInTheDocument();
    expect(verifyOtp).not.toHaveBeenCalled();
  });
  it('renders success only after the server confirms verification', async () => {
    const current = receipt(); saveRegistrationReceipt(current);
    vi.mocked(verifyOtp).mockResolvedValue({ ...current, verified: true });
    renderAt('/xac-thuc'); await screen.findByText(/Mã đã được bàn giao/);
    fireEvent.change(screen.getByLabelText('Mã xác thực'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác thực thông tin' }));
    expect(await screen.findByText('ĐÃ XÁC THỰC')).toBeInTheDocument();
    expect(verifyOtp).toHaveBeenCalledWith({ challengeId: current.challengeId, verificationToken: current.verificationToken }, '123456');
    expect(sessionStorage.getItem('maison-doree.registration-challenge.v1')).not.toContain('123456');
  });
  it('does not trust a locally stored verified flag before reading the server', async () => {
    saveRegistrationReceipt(receipt({ verified: true }));
    vi.mocked(getVerificationStatus).mockResolvedValue(receipt({ verified: false }));
    renderAt('/xac-thuc'); await screen.findByText(/Mã đã được bàn giao/);
    expect(screen.queryByText('ĐÃ XÁC THỰC')).not.toBeInTheDocument();
  });
  it('reports server rejection of a wrong/replayed code without granting success', async () => {
    saveRegistrationReceipt(receipt());
    vi.mocked(verifyOtp).mockRejectedValue({ isAxiosError: true, response: { data: { error: { code: 'OTP_INVALID', message: 'Mã xác thực chưa hợp lệ hoặc không còn hiệu lực.' } } } });
    renderAt('/xac-thuc'); await screen.findByText(/Mã đã được bàn giao/);
    fireEvent.change(screen.getByLabelText('Mã xác thực'), { target: { value: '999999' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác thực thông tin' }));
    expect(await screen.findByText('Mã xác thực chưa hợp lệ hoặc không còn hiệu lực.')).toBeInTheDocument();
    expect(screen.queryByText('ĐÃ XÁC THỰC')).not.toBeInTheDocument();
  });
  it('replaces the browser capability only after a successful resend response', async () => {
    const current = receipt({ resendAfter: new Date(Date.now() - 1000).toISOString() });
    const replacement = receipt({ challengeId: '22222222-2222-4222-8222-222222222222', verificationToken: 'replacement-fixture-capability-only', deliveryStatus: 'QUEUED' });
    saveRegistrationReceipt(current);
    vi.mocked(getVerificationStatus).mockImplementation(async capability => capability.challengeId === current.challengeId ? current : replacement);
    vi.mocked(resendOtp).mockResolvedValue(replacement);
    renderAt('/xac-thuc'); await screen.findByText(/Mã đã được bàn giao/);
    fireEvent.click(screen.getByRole('button', { name: 'Gửi lại mã' }));
    expect(await screen.findByText(/Yêu cầu đang chờ gửi/)).toBeInTheDocument();
    expect(readRegistrationReceipt()?.verificationToken).toBe(replacement.verificationToken);
    expect(resendOtp).toHaveBeenCalledWith({ challengeId: current.challengeId, verificationToken: current.verificationToken });
  });
});
