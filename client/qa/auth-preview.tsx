import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../src/App';
import { AppProviders } from '../src/contexts/AppProviders';
import { apiClient } from '../src/services/api';
import { saveRegistrationReceipt, type RegistrationReceipt } from '../src/services/auth';
import '../src/styles.css';

// An explicit dev-only HTML entry; it is not imported by the application's
// normal index.html and is not part of the normal production build.
if (!import.meta.env.DEV) throw new Error('UI fixture preview is development-only.');

const states = ['empty', 'queued', 'loading', 'failed', 'expired', 'success', 'api-error'] as const;
type PreviewState = typeof states[number];
const params = new URLSearchParams(window.location.search);
const screen = params.get('screen') === 'verify' ? 'verify' : 'register';
const requestedState = params.get('state');
const state: PreviewState = states.find(value => value === requestedState) ?? 'empty';

// Isolate fixture receipts even if this HTML entry is opened in the tab that
// held a genuine OTP session. Never read or overwrite native sessionStorage.
const memory = new Map<string, string>();
const fixtureStorage: Storage = {
  get length() { return memory.size; },
  clear() { memory.clear(); },
  getItem(key) { return memory.get(key) ?? null; },
  key(index) { return [...memory.keys()][index] ?? null; },
  removeItem(key) { memory.delete(key); },
  setItem(key, value) { memory.set(key, value); },
};
Object.defineProperty(window, 'sessionStorage', { configurable: true, value: fixtureStorage });

function receipt(nextState: PreviewState, rotate = false): RegistrationReceipt {
  const id = rotate ? crypto.randomUUID() : '77777777-7777-4777-8777-777777777777';
  const expired = nextState === 'expired';
  return {
    challengeId: id,
    verificationToken: `UI-FIXTURE-ONLY-NOT-A-REAL-CAPABILITY-${id}`,
    channel: 'EMAIL', maskedDestination: 'q•••@example.invalid',
    expiresAt: new Date(Date.now() + (expired ? -1000 : 300000)).toISOString(),
    resendAfter: new Date(Date.now() + (expired ? -1000 : 60000)).toISOString(),
    deliveryStatus: nextState === 'failed' ? 'FAILED' : expired ? 'EXPIRED' : nextState === 'success' ? 'SENT' : 'QUEUED',
    verified: nextState === 'success',
    message: 'Dữ liệu UI fixture; không gửi thư và không tạo tài khoản.',
  };
}
let current = receipt(state);
if (screen === 'verify' && state !== 'empty') saveRegistrationReceipt(current);

function response(config: InternalAxiosRequestConfig, data: unknown, status = 200): AxiosResponse {
  return { config, data, status, statusText: status === 202 ? 'Accepted' : 'OK', headers: {} };
}
function rejectFixture(config: InternalAxiosRequestConfig, code: string, message: string, status: number): never {
  throw new AxiosError('Controlled UI fixture error', 'ERR_BAD_RESPONSE', config, undefined,
    response(config, { error: { code, message }, meta: { requestId: 'ui-fixture' } }, status));
}

// Every application API request is intercepted here. There is deliberately no
// fallback to the network, SQL Server, SMTP, or the real verification service.
apiClient.defaults.adapter = async config => {
  const url = config.url ?? '';
  if (state === 'loading') return new Promise<AxiosResponse>(() => { /* Visible pending fixture; reload to leave. */ });
  if (state === 'api-error') rejectFixture(config, 'DATABASE_UNAVAILABLE', 'Máy chủ fixture chưa thể xử lý yêu cầu. Vui lòng thử lại.', 503);
  if (url === '/auth/verification-status') return response(config, { data: current });
  if (url === '/auth/register') {
    if (state === 'failed') rejectFixture(config, 'INTEGRATION_NOT_CONFIGURED', 'Kênh gửi fixture chưa sẵn sàng. Đây không phải lỗi SMTP thật.', 503);
    current = receipt(state === 'success' ? 'success' : 'queued', true);
    return response(config, { data: current }, 202);
  }
  if (url === '/auth/resend-otp') {
    current = receipt('queued', true);
    return response(config, { data: current }, 202);
  }
  if (url === '/auth/verify-otp') {
    const body = typeof config.data === 'string' ? JSON.parse(config.data) as { code?: string } : {};
    if (body.code !== '123456') rejectFixture(config, 'OTP_INVALID', 'Mã fixture chưa đúng. Mã kiểm thử UI là 123456.', 400);
    current = { ...current, verified: true, deliveryStatus: 'EXPIRED', message: 'Xác thực UI fixture thành công; không có tài khoản thật.' };
    return response(config, { data: current });
  }
  rejectFixture(config, 'QA_ROUTE_UNAVAILABLE', 'API này không thuộc bản xem thử UI; không có request mạng được gửi.', 503);
};

function FixtureBanner() {
  const [metrics, setMetrics] = useState('Đang đo viewport…');
  useEffect(() => {
    const measure = () => {
      const documentWidth = document.documentElement.clientWidth;
      const contentWidth = document.documentElement.scrollWidth;
      setMetrics(`Viewport ${window.innerWidth} × ${window.innerHeight}px · content ${contentWidth}px · tràn ngang: ${contentWidth > documentWidth ? 'CÓ' : 'KHÔNG'}`);
    };
    measure();
    const timer = window.setInterval(measure, 500);
    window.addEventListener('resize', measure);
    return () => { window.clearInterval(timer); window.removeEventListener('resize', measure); };
  }, []);
  return <aside aria-label="Điều khiển UI fixture" style={{ padding: '12px 16px', background: '#241a16', color: '#fffaf3', fontSize: 12, lineHeight: 1.65, overflowWrap: 'anywhere' }}>
    <strong>UI FIXTURE — không gửi email, không tạo tài khoản</strong>
    <div>Trang: {screen} · trạng thái: {state} · {metrics}</div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px' }}>
      {(['register', 'verify'] as const).map(target => <a key={target} href={`?screen=${target}&state=${target === 'register' ? 'empty' : 'queued'}`} style={{ textDecoration: 'underline' }}>{target === 'register' ? 'Đăng ký fixture' : 'OTP fixture'}</a>)}
      {states.map(target => <a key={target} href={`?screen=${screen}&state=${target}`} style={{ textDecoration: 'underline' }}>{target}</a>)}
    </div>
    <div>Chỉ dùng dữ liệu minh họa. Mã UI fixture: 123456. Loading của form đăng ký xuất hiện sau khi submit dữ liệu fixture hợp lệ. Phiên OTP thật được giữ riêng.</div>
  </aside>;
}

const root = document.getElementById('root');
if (!root) throw new Error('UI fixture root is missing.');
createRoot(root).render(<AppProviders><FixtureBanner /><MemoryRouter initialEntries={[screen === 'verify' ? '/xac-thuc' : '/dang-ky']}><AppRoutes /></MemoryRouter></AppProviders>);
