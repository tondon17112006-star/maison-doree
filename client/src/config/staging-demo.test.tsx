import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { validateStagingApi } from './api-url';

vi.mock('./staging-demo', () => ({ STAGING_DEMO: true }));
vi.mock('../hooks/useSession', () => ({ useSession: () => ({ user: null, loading: false }) }));
vi.mock('../services/session', () => ({ login: vi.fn(), googleLogin: vi.fn() }));
describe('Online demo presentation/config (backend remains authoritative)', () => {
  it.each([{}, { VITE_API_URL: 'http://localhost:3000/api/v1' }, { VITE_API_URL: 'http://backend.example.invalid/api/v1' }, { VITE_API_URL: 'https://backend.example.invalid' }])('rejects absent/insecure/incorrect online API %o', source => expect(() => validateStagingApi({ ...source, VITE_STAGING_DEMO: 'true' })).toThrow());
  it('keeps local defaults and accepts public HTTPS API configuration', () => {
    expect(() => validateStagingApi({})).not.toThrow();
    expect(() => validateStagingApi({ VITE_STAGING_DEMO: 'true', VITE_API_URL: 'https://backend.example.invalid/api/v1' })).not.toThrow();
    expect(() => validateStagingApi({ VITE_STAGING_DEMO: 'yes' })).toThrow();
  });
  it('keeps password login and explains disabled demo registration/Google/reset', async () => {
    const { LoginPage } = await import('../pages/SessionPages');
    render(<MemoryRouter><LoginPage /></MemoryRouter>);
    expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeEnabled();
    expect(screen.getByLabelText('Email hoặc số điện thoại')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Tiếp tục với Google' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Quên mật khẩu?' })).not.toBeInTheDocument();
    expect(screen.getByText(/Bản demo dùng tài khoản đã xác minh/)).toBeVisible();
  });
  it('a direct registration URL does not collect a password during the demo', async () => {
    const { RegistrationPage } = await import('../pages/RegistrationPage');
    render(<MemoryRouter><RegistrationPage /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Đăng ký tạm ngừng trong bản demo.' })).toBeVisible();
    expect(screen.queryByLabelText('Mật khẩu')).not.toBeInTheDocument();
  });
  it('a direct reset URL explains the pause instead of submitting an email request', async () => {
    const { ForgotPasswordPage } = await import('../pages/SessionPages');
    render(<MemoryRouter><ForgotPasswordPage /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Khôi phục mật khẩu tạm ngừng.' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Yêu cầu mã đặt lại' })).not.toBeInTheDocument();
  });
});
