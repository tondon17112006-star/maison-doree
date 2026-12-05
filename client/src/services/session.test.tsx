import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AxiosAdapter, AxiosResponse } from 'axios';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const realAxios = (await vi.importActual<typeof import('axios')>('axios')).default;
let adapter: AxiosAdapter;
vi.mock('axios', async () => {
  const actual = await vi.importActual<typeof import('axios')>('axios');
  return { ...actual, default: { ...actual.default, create: (config: object) => { const instance = actual.default.create(config); instance.defaults.adapter = cfg => adapter(cfg); return instance; } } };
});
const user = { id: '723936b4-febd-4da4-841e-8c3c3e21f540', fullName: 'Khách kiểm thử', email: 'test@example.invalid', phone: null, roleCode: 'CUSTOMER', emailVerified: true, phoneVerified: false, googleLinked: false, hasPassword: true };
const data = { data: { user, accessToken: 'test-fixture-access-token-in-memory-only', expiresAt: new Date(Date.now() + 900000).toISOString() } };
afterEach(() => { sessionStorage.clear(); vi.resetModules(); });
function Destination() { const location = useLocation(); return <p data-testid="destination">{location.pathname}{location.search}{location.hash}</p>; }
function successfulAdapter(profile = user): AxiosAdapter {
  return async config => ({ data: config.url?.endsWith('/csrf') ? { data: { csrfToken: 'c'.repeat(80) } } : config.url?.endsWith('/me') ? { data: profile } : { data: { ...data.data, user: profile } }, status: 200, statusText: 'OK', headers: {}, config });
}
describe('React session client logic with Axios fixtures, not external delivery', () => {
  it('deduplicates concurrent refresh and never stores tokens in Web Storage', async () => {
    let refreshes = 0;
    adapter = async config => { if (config.url?.endsWith('/csrf')) return { data: { data: { csrfToken: 'c'.repeat(80) } }, status: 200, statusText: 'OK', headers: {}, config }; refreshes++; await Promise.resolve(); return { data, status: 200, statusText: 'OK', headers: {}, config }; };
    const session = await import('./session');
    const storage = vi.spyOn(Storage.prototype, 'setItem');
    const [a, b] = [session.refreshSession(), session.refreshSession()];
    expect(a).toBe(b); await Promise.all([a, b]);
    expect(refreshes).toBe(1); expect(session.sessionSnapshot().user?.roleCode).toBe('CUSTOMER'); expect(storage).not.toHaveBeenCalled();
  });
  it('one 401 refreshes once and retries with the new access token', async () => {
    let protectedCalls = 0, refreshes = 0;
    adapter = async config => {
      const response: AxiosResponse = { data, status: 200, statusText: 'OK', headers: {}, config };
      if (config.url?.endsWith('/csrf')) return { ...response, data: { data: { csrfToken: 'c'.repeat(80) } } };
      if (config.url?.endsWith('/refresh')) { refreshes++; return { ...response, data: { data: { ...data.data, accessToken: 'new-fixture-access-token-in-memory-only' } } }; }
      if (config.url?.endsWith('/me')) { protectedCalls++; if (protectedCalls === 1) throw new realAxios.AxiosError('expired', 'ERR_BAD_REQUEST', config, undefined, { ...response, status: 401 }); expect(config.headers.Authorization).toBe('Bearer new-fixture-access-token-in-memory-only'); }
      return response;
    };
    const session = await import('./session'); await session.login({ identifier: user.email, password: 'test password' }); await session.authenticatedApi.get('/auth/me');
    expect(refreshes).toBe(1); expect(protectedCalls).toBe(2);
  });
  it('refresh failure clears the session and does not loop', async () => {
    let fail = false, attempts = 0;
    adapter = async config => { const response = { data, status: 200, statusText: 'OK', headers: {}, config }; if (config.url?.endsWith('/csrf')) return { ...response, data: { data: { csrfToken: 'c'.repeat(80) } } }; if (fail) { attempts++; throw new realAxios.AxiosError('expired', 'ERR_BAD_REQUEST', config, undefined, { ...response, status: 401 }); } return response; };
    const session = await import('./session'); await session.login({ identifier: user.email, password: 'test password' }); fail = true;
    await expect(session.authenticatedApi.get('/auth/me')).rejects.toBeDefined(); expect(session.sessionSnapshot().user).toBeNull(); expect(attempts).toBe(2);
  });
  it('failed logout keeps local state so the user can retry revocation', async () => {
    adapter = async config => { if (config.url?.endsWith('/csrf')) return { data: { data: { csrfToken: 'c'.repeat(80) } }, status: 200, statusText: 'OK', headers: {}, config }; if (config.url?.endsWith('/logout')) throw new Error('network fixture'); return { data, status: 200, statusText: 'OK', headers: {}, config }; };
    const session = await import('./session'); await session.login({ identifier: user.email, password: 'test password' }); await expect(session.logout()).rejects.toBeDefined(); expect(session.sessionSnapshot().user?.id).toBe(user.id);
  });
  it('login form validates without calling the API', async () => {
    let calls = 0; adapter = async () => { calls++; throw new Error('unexpected API'); };
    const { LoginPage } = await import('../pages/SessionPages');
    render(<MemoryRouter><LoginPage /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: /^Đăng nhập$/ }));
    expect(await screen.findByText('Nhập email hoặc số điện thoại.')).toBeVisible(); expect(screen.getByText('Nhập mật khẩu.')).toBeVisible(); expect(calls).toBe(0);
  });
  it('CUSTOMER route guard rejects STAFF/ADMIN views', async () => {
    adapter = async config => ({ data: config.url?.endsWith('/csrf') ? { data: { csrfToken: 'c'.repeat(80) } } : data, status: 200, statusText: 'OK', headers: {}, config });
    const session = await import('./session'); await session.login({ identifier: user.email, password: 'test password' });
    const { ProtectedRoute } = await import('../components/ProtectedRoute');
    render(<MemoryRouter initialEntries={['/admin']}><Routes><Route element={<ProtectedRoute roles={['ADMIN']} />}><Route path="/admin" element={<p>secret admin content</p>} /></Route></Routes></MemoryRouter>);
    expect(screen.getByRole('alert')).toHaveTextContent('403'); expect(screen.queryByText('secret admin content')).not.toBeInTheDocument();
  });
  it.each([undefined, '/dat-ban?guests=2#gio', '//attacker.invalid', '/tai-khoan?google=linked'])('email login returns safely to %s or home', async from => {
    adapter = successfulAdapter();
    const { LoginPage } = await import('../pages/SessionPages');
    render(<MemoryRouter initialEntries={[{ pathname: '/dang-nhap', state: from ? { from } : null }]}><Routes><Route path="/dang-nhap" element={<LoginPage />} /><Route path="*" element={<Destination />} /></Routes></MemoryRouter>);
    await userEvent.type(screen.getByLabelText('Email hoặc số điện thoại'), user.email);
    await userEvent.type(screen.getByLabelText('Mật khẩu', { exact: true }), 'fixture password');
    await userEvent.click(screen.getByRole('button', { name: /^Đăng nhập$/ }));
    expect(await screen.findByTestId('destination')).toHaveTextContent(from === '/dat-ban?guests=2#gio' ? from : '/');
  });
  it('Google callback uses the original local destination and consumes it', async () => {
    adapter = successfulAdapter();
    const session = await import('./session'); const navigation = await import('./auth-navigation');
    navigation.rememberLoginReturnTo('/thuc-don?category=au#mon');
    await session.login({ identifier: user.email, password: 'fixture' });
    const { LoginPage } = await import('../pages/SessionPages');
    render(<MemoryRouter initialEntries={['/dang-nhap?oauth=success']}><Routes><Route path="/dang-nhap" element={<LoginPage />} /><Route path="*" element={<Destination />} /></Routes></MemoryRouter>);
    expect(await screen.findByTestId('destination')).toHaveTextContent('/thuc-don?category=au#mon');
    expect(navigation.readLoginReturnTo()).toBe('/');
  });
  it('Google success with an old account destination goes home without losing session', async () => {
    adapter = successfulAdapter({ ...user, googleLinked: true });
    const session = await import('./session');
    sessionStorage.setItem('maison-doree.login-return.v1', JSON.stringify({ path: '/tai-khoan?google=linked', expiresAt: Date.now() + 60000 }));
    await session.login({ identifier: user.email, password: 'fixture' });
    const { LoginPage } = await import('../pages/SessionPages');
    render(<MemoryRouter initialEntries={['/dang-nhap?oauth=success']}><Routes><Route path="/dang-nhap" element={<LoginPage />} /><Route path="*" element={<Destination />} /></Routes></MemoryRouter>);
    expect(await screen.findByTestId('destination')).toHaveTextContent(/^\/$/);
    expect(session.sessionSnapshot().user?.googleLinked).toBe(true);
    expect(session.sessionSnapshot().accessToken).toBe(data.data.accessToken);
  });
  it('protected customer action survives login with its query and fragment', async () => {
    const success = successfulAdapter();
    adapter = async config => { if (config.url?.endsWith('/refresh')) throw new realAxios.AxiosError('anonymous', 'ERR_BAD_REQUEST', config, undefined, { data: {}, status: 401, statusText: 'Unauthorized', headers: {}, config }); return success(config); };
    const session = await import('./session'); await session.restoreSession();
    const { LoginPage } = await import('../pages/SessionPages'); const { ProtectedRoute } = await import('../components/ProtectedRoute');
    render(<MemoryRouter initialEntries={['/dat-ban?guests=2#gio']}><Routes><Route path="/dang-nhap" element={<LoginPage />} /><Route element={<ProtectedRoute roles={['CUSTOMER']} />}><Route path="/dat-ban" element={<Destination />} /></Route></Routes></MemoryRouter>);
    await userEvent.type(await screen.findByLabelText('Email hoặc số điện thoại'), user.email); await userEvent.type(screen.getByLabelText('Mật khẩu', { exact: true }), 'fixture'); await userEvent.click(screen.getByRole('button', { name: /^Đăng nhập$/ }));
    expect(await screen.findByTestId('destination')).toHaveTextContent('/dat-ban?guests=2#gio');
  });
  it.each([true, false])('linked Google account hides the password form (hasPassword=%s)', async hasPassword => {
    adapter = successfulAdapter({ ...user, googleLinked: true, hasPassword });
    const session = await import('./session'); await session.login({ identifier: user.email, password: 'fixture' });
    const { AccountPage } = await import('../pages/SessionPages');
    render(<MemoryRouter initialEntries={['/tai-khoan?google=linked']}><AccountPage /></MemoryRouter>);
    expect(await screen.findByText('Google đã liên kết')).toBeVisible();
    expect(screen.queryByLabelText('Mật khẩu hiện tại để liên kết Google')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Liên kết Google' })).not.toBeInTheDocument();
    expect(screen.queryByText('Nhập mật khẩu hiện tại để liên kết Google.')).not.toBeInTheDocument();
  });
  it('rechecks SQL profile metadata and does not trust the linked query string', async () => {
    adapter = successfulAdapter();
    const session = await import('./session'); await session.login({ identifier: user.email, password: 'fixture' });
    const { AccountPage } = await import('../pages/SessionPages');
    render(<MemoryRouter initialEntries={['/tai-khoan?google=linked']}><AccountPage /></MemoryRouter>);
    const begin = await screen.findByRole('button', { name: /^Liên kết Google$/ });
    expect(screen.queryByText('Google đã liên kết')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Mật khẩu hiện tại để liên kết Google')).not.toBeInTheDocument();
    await userEvent.click(begin);
    expect(screen.getByLabelText('Mật khẩu hiện tại để liên kết Google')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Xác nhận liên kết Google' }));
    expect(await screen.findByText('Nhập mật khẩu hiện tại để liên kết Google.')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Hủy liên kết' }));
    expect(screen.queryByLabelText('Mật khẩu hiện tại để liên kết Google')).not.toBeInTheDocument();
  });
  it('an updated SQL profile hides a stale unlinked form', async () => {
    let me = false; const success = successfulAdapter({ ...user, googleLinked: true });
    adapter = async config => { if (config.url?.endsWith('/me')) { me = true; return success(config); } return successfulAdapter()(config); };
    const session = await import('./session'); await session.login({ identifier: user.email, password: 'fixture' });
    const { AccountPage } = await import('../pages/SessionPages'); render(<MemoryRouter><AccountPage /></MemoryRouter>);
    expect(await screen.findByText('Google đã liên kết')).toBeVisible(); expect(me).toBe(true);
    expect(screen.queryByLabelText('Mật khẩu hiện tại để liên kết Google')).not.toBeInTheDocument();
  });
  it('Header shows an authenticated account and logout returns home', async () => {
    adapter = successfulAdapter(); const session = await import('./session'); await session.login({ identifier: user.email, password: 'fixture' });
    const { Header } = await import('../components/Header');
    render(<MemoryRouter initialEntries={['/thuc-don']}><Header /><Routes><Route path="*" element={<Destination />} /></Routes></MemoryRouter>);
    expect(screen.getByRole('link', { name: `Tài khoản của ${user.fullName}` })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Đăng ký' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Đăng xuất$/ }));
    expect(session.sessionSnapshot().user).toBeNull(); expect(screen.getByTestId('destination')).toHaveTextContent(/^\/$/);
    expect(screen.getByRole('link', { name: 'Đăng nhập' })).toBeVisible();
  });
  it('Header reports a failed logout and keeps the authenticated state', async () => {
    const success = successfulAdapter();
    adapter = async config => { if (config.url?.endsWith('/logout')) throw new realAxios.AxiosError('network fixture', 'ERR_NETWORK', config); return success(config); };
    const session = await import('./session'); await session.login({ identifier: user.email, password: 'fixture' });
    const { Header } = await import('../components/Header'); render(<MemoryRouter><Header /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: /^Đăng xuất$/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Chưa kết nối được máy chủ.');
    expect(session.sessionSnapshot().user?.id).toBe(user.id); expect(screen.getByRole('button', { name: /^Đăng xuất$/ })).toBeEnabled();
  });
});
