import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { useSession } from '../hooks/useSession';
import { usePageTitle } from '../hooks/usePageTitle';
import { describeApiError } from '../services/api';
import { authenticatedApi, finishPasswordReset, googleLogin, login, logout, readResetGrant, refreshUserProfile, requestPasswordReset, verifyPasswordReset, type ResetReceipt } from '../services/session';
import { clearLoginReturnTo, loginReturnTo, readLoginReturnTo, rememberLoginReturnTo } from '../services/auth-navigation';
import { normalizeVietnamesePhone, registrationFormSchema } from '../services/registration-validation';
import { CustomerNavigation } from '../components/CustomerNavigation';
import '../styles/auth.css';
import { STAGING_DEMO } from '../config/staging-demo';

const loginForm = z.object({ identifier: z.string().trim().min(1, 'Nhập email hoặc số điện thoại.').max(320).transform(value => value.includes('@') ? value.toLowerCase() : normalizeVietnamesePhone(value)).refine(value => z.email().safeParse(value).success || /^\+84[35789]\d{8}$/.test(value), 'Nhập email hoặc số di động Việt Nam hợp lệ.'), password: z.string().min(1, 'Nhập mật khẩu.').refine(value => new TextEncoder().encode(value).length <= 72 && !value.includes('\0'), 'Mật khẩu chưa hợp lệ.') });
const newPasswordForm = z.object({ password: registrationFormSchema.shape.password, confirmPassword: z.string().min(1, 'Nhập lại mật khẩu.') }).refine(value => value.password === value.confirmPassword, { path: ['confirmPassword'], message: 'Mật khẩu xác nhận chưa khớp.' });
function Shell({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return <div className="auth-page container"><Link to="/" className="auth-back"><ArrowLeft size={15} aria-hidden="true" /> Về Maison Dorée</Link><section className="auth-verification-card session-card"><span className="eyebrow">TÀI KHOẢN MAISON DORÉE</span><h1>{title}</h1><p className="auth-description">{description}</p>{children}</section></div>;
}
function ErrorNotice({ message }: { message: string | null }) { return message ? <p className="auth-notice auth-notice-error" role="alert">{message}</p> : null; }
function PasswordField({ id, label, error, children }: { id: string; label: string; error?: string | undefined; children: (type: string) => ReactNode }) {
  const [visible, setVisible] = useState(false);
  return <div className="auth-field"><label htmlFor={id}>{label}</label><div className="auth-password-input">{children(visible ? 'text' : 'password')}<button type="button" className="auth-icon-button" aria-label={`${visible ? 'Ẩn' : 'Hiện'} ${label.toLowerCase()}`} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}</button></div>{error && <p id={`${id}-error`} className="auth-field-error">{error}</p>}</div>;
}
export function LoginPage() {
  usePageTitle('Đăng nhập');
  const session = useSession();
  const location = useLocation();
  const [params] = useSearchParams();
  const [oauthReturn] = useState(readLoginReturnTo);
  const destination = loginReturnTo(location.state, params.has('oauth') ? oauthReturn : '/');
  useEffect(() => { if (session.user) clearLoginReturnTo(); }, [session.user]);
  const [failure, setFailure] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const busy = useRef(false);
  const { register, handleSubmit, setError, clearErrors, resetField, formState: { errors, isSubmitting } } = useForm<{ identifier: string; password: string }>();
  const submit = async (values: { identifier: string; password: string }) => {
    if (busy.current) return;
    clearErrors();
    const parsed = loginForm.safeParse(values);
    if (!parsed.success) { for (const issue of parsed.error.issues) setError(issue.path[0] as 'identifier' | 'password', { message: issue.message }); return; }
    busy.current = true; setFailure(null);
    try { await login(parsed.data); resetField('password'); }
    catch (error) { setFailure(describeApiError(error).message); }
    finally { busy.current = false; }
  };
  const google = async () => { setGoogleBusy(true); setFailure(null); rememberLoginReturnTo(destination); try { await googleLogin(); } catch (error) { clearLoginReturnTo(); setFailure(describeApiError(error).message); } finally { setGoogleBusy(false); } };
  if (session.user) return <Navigate to={destination} replace />;
  if (session.loading && params.get('oauth') === 'success') return <Shell title="Chào mừng trở lại." description="Đang hoàn tất đăng nhập Google."><p role="status">Đang khôi phục phiên đăng nhập…</p></Shell>;
  const oauthMessage = params.get('oauth') === 'link-required' ? 'Hãy đăng nhập bằng mật khẩu rồi liên kết Google trong trang tài khoản.' : params.get('oauth') === 'error' ? 'Đăng nhập Google chưa hoàn tất. Vui lòng thử lại.' : null;
  return <Shell title="Chào mừng trở lại." description="Đăng nhập bằng email hoặc số điện thoại đã xác minh."><ErrorNotice message={failure ?? oauthMessage} /><form noValidate onSubmit={handleSubmit(submit)} aria-busy={isSubmitting}>
    <div className="auth-field"><label htmlFor="login-identifier">Email hoặc số điện thoại</label><input id="login-identifier" autoComplete="username" {...register('identifier')} disabled={isSubmitting || googleBusy} aria-invalid={Boolean(errors.identifier)} aria-describedby={errors.identifier ? 'login-identifier-error' : undefined} />{errors.identifier && <p id="login-identifier-error" className="auth-field-error">{errors.identifier.message}</p>}</div>
    <PasswordField id="login-password" label="Mật khẩu" error={errors.password?.message}>{type => <input id="login-password" type={type} autoComplete="current-password" {...register('password')} disabled={isSubmitting || googleBusy} aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? 'login-password-error' : undefined} />}</PasswordField>
    <button className="button button-dark auth-submit" disabled={isSubmitting || googleBusy}>{isSubmitting ? 'Đang đăng nhập…' : 'Đăng nhập'}</button></form>
    {STAGING_DEMO ? <p className="auth-fine-print">Bản demo dùng tài khoản đã xác minh. Đăng ký, Google và khôi phục mật khẩu tạm ngừng.</p> : <><button type="button" className="button session-secondary" disabled={googleBusy || isSubmitting} onClick={() => { void google(); }}>{googleBusy ? 'Đang kết nối Google…' : 'Tiếp tục với Google'}</button><p className="auth-fine-print"><Link to="/quen-mat-khau">Quên mật khẩu?</Link> · <Link to="/dang-ky">Đăng ký / tiếp tục xác minh</Link></p></>}</Shell>;
}
export function ForgotPasswordPage() {
  usePageTitle('Quên mật khẩu');
  const navigate = useNavigate();
  const [receipt, setReceipt] = useState<ResetReceipt | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [requestBusy, setRequestBusy] = useState(false);
  const busy = useRef(false);
  const { register, handleSubmit, setError, clearErrors, resetField, getValues, formState: { errors, isSubmitting } } = useForm<{ email: string; code: string }>({ defaultValues: { email: '', code: '' } });
  useEffect(() => { if (!receipt) return; const tick = () => setRemaining(Math.max(0, Math.ceil((Date.parse(receipt.resendAfter) - Date.now()) / 1000))); const timer = window.setInterval(tick, 1000); tick(); return () => window.clearInterval(timer); }, [receipt]);
  const request = async () => {
    if (busy.current) return;
    clearErrors(); const parsed = z.email('Email chưa hợp lệ.').max(320).safeParse(getValues('email').trim().toLowerCase());
    if (!parsed.success) { setError('email', { message: parsed.error.issues[0]?.message ?? 'Email chưa hợp lệ.' }); return; }
    busy.current = true; setRequestBusy(true); setFailure(null);
    try { setReceipt(await requestPasswordReset(parsed.data)); resetField('code'); } catch (error) { setFailure(describeApiError(error).message); } finally { busy.current = false; setRequestBusy(false); }
  };
  const submit = async (values: { email: string; code: string }) => {
    if (!receipt) { await request(); return; }
    if (busy.current) return;
    clearErrors(); if (!/^\d{6}$/.test(values.code)) { setError('code', { message: 'Nhập đủ 6 chữ số.' }); return; }
    busy.current = true; setFailure(null);
    try { await verifyPasswordReset(receipt, values.code); resetField('code'); navigate('/dat-lai-mat-khau'); } catch (error) { setFailure(describeApiError(error).message); } finally { busy.current = false; }
  };
  if (STAGING_DEMO) return <Shell title="Khôi phục mật khẩu tạm ngừng." description="Bản demo dùng tài khoản đã xác minh và mật khẩu hiện có."><Link to="/dang-nhap">Về đăng nhập</Link></Shell>;
  return <Shell title="Tìm lại kết nối." description="Nhận mã đặt lại mật khẩu qua email đã xác minh. Tài khoản chỉ dùng Google có thể tiếp tục bằng Google."><ErrorNotice message={failure} />{receipt && <p role="status" className="auth-notice">{receipt.message}</p>}<form noValidate onSubmit={handleSubmit(submit)} aria-busy={isSubmitting || requestBusy}>
    <div className="auth-field"><label htmlFor="reset-email">Email</label><input id="reset-email" type="email" autoComplete="email" {...register('email')} disabled={Boolean(receipt) || isSubmitting || requestBusy} aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'reset-email-error' : undefined} />{errors.email && <p id="reset-email-error" className="auth-field-error">{errors.email.message}</p>}</div>
    {receipt && <div className="auth-field auth-otp-field"><label htmlFor="reset-code">Mã xác thực đặt lại mật khẩu</label><input id="reset-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} {...register('code')} disabled={isSubmitting || requestBusy} aria-invalid={Boolean(errors.code)} aria-describedby="reset-code-hint" />{errors.code && <p className="auth-field-error" role="alert">{errors.code.message}</p>}<p id="reset-code-hint" className="auth-hint">Mã dùng một lần, hiệu lực 5 phút. Không chia sẻ mã.</p></div>}
    <button className="button button-dark auth-submit" disabled={isSubmitting || requestBusy}>{isSubmitting || requestBusy ? 'Đang xử lý…' : receipt ? 'Xác minh mã' : 'Yêu cầu mã đặt lại'}</button></form>
    {receipt && <><button type="button" className="auth-inline-button session-resend" disabled={remaining > 0 || isSubmitting || requestBusy} onClick={() => { void request(); }}>{remaining ? `Yêu cầu mã mới sau ${remaining}s` : 'Yêu cầu mã mới'}</button><button type="button" className="auth-inline-button session-resend" disabled={isSubmitting || requestBusy} onClick={() => { setReceipt(null); clearErrors(); setFailure(null); resetField('code'); }}>Dùng email khác</button></>}
    <p className="auth-fine-print"><Link to="/dang-nhap">Về đăng nhập</Link></p></Shell>;
}
export function ResetPasswordPage() {
  usePageTitle('Đặt lại mật khẩu');
  const [done, setDone] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const busy = useRef(false);
  const { register, handleSubmit, clearErrors, setError, reset, formState: { errors, isSubmitting } } = useForm<{ password: string; confirmPassword: string }>();
  const submit = async (values: { password: string; confirmPassword: string }) => {
    if (busy.current) return;
    clearErrors(); const parsed = newPasswordForm.safeParse(values);
    if (!parsed.success) { for (const issue of parsed.error.issues) setError(issue.path[0] as 'password' | 'confirmPassword', { message: issue.message }); return; }
    busy.current = true; setFailure(null);
    try { await finishPasswordReset(parsed.data.password, parsed.data.confirmPassword); reset(); setDone(true); } catch (error) { setFailure(describeApiError(error).message); } finally { busy.current = false; }
  };
  if (STAGING_DEMO) return <Shell title="Đặt lại mật khẩu tạm ngừng." description="Bản demo dùng mật khẩu hiện có; không cần yêu cầu OTP mới."><Link to="/dang-nhap">Về đăng nhập</Link></Shell>;
  return <Shell title={done ? 'Mật khẩu đã cập nhật.' : 'Một khởi đầu an toàn.'} description={done ? 'Các phiên cũ đã được thu hồi. Hãy đăng nhập bằng mật khẩu mới.' : 'Tạo mật khẩu riêng gồm ít nhất 12 ký tự, chữ hoa, chữ thường và số; tối đa 72 byte.'}>
    <ErrorNotice message={failure} />{done ? <Link className="button button-dark auth-submit" to="/dang-nhap">Đăng nhập lại</Link> : !readResetGrant() ? <p role="alert">Chưa có phiên đặt lại mật khẩu hợp lệ. <Link to="/quen-mat-khau">Yêu cầu mã mới</Link></p> : <form noValidate onSubmit={handleSubmit(submit)} aria-busy={isSubmitting}>
      <PasswordField id="new-password" label="Mật khẩu mới" error={errors.password?.message}>{type => <input id="new-password" type={type} autoComplete="new-password" {...register('password')} disabled={isSubmitting} aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? 'new-password-error' : undefined} />}</PasswordField>
      <PasswordField id="confirm-new-password" label="Xác nhận mật khẩu" error={errors.confirmPassword?.message}>{type => <input id="confirm-new-password" type={type} autoComplete="new-password" {...register('confirmPassword')} disabled={isSubmitting} aria-invalid={Boolean(errors.confirmPassword)} aria-describedby={errors.confirmPassword ? 'confirm-new-password-error' : undefined} />}</PasswordField>
      <button className="button button-dark auth-submit" disabled={isSubmitting}>{isSubmitting ? 'Đang cập nhật…' : 'Lưu mật khẩu mới'}</button></form>}
  </Shell>;
}
export function AccountPage() {
  usePageTitle('Tài khoản');
  const { user } = useSession();
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [linkRequested, setLinkRequested] = useState(false);
  const [linkFailure, setLinkFailure] = useState<string | null>(null);
  const [profileState, setProfileState] = useState<'loading' | 'ready' | 'error'>('loading');
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<{ password: string }>();
  const loadProfile = async () => { setProfileState('loading'); try { await refreshUserProfile(); setProfileState('ready'); } catch { setProfileState('error'); } };
  useEffect(() => { let active = true; void refreshUserProfile().then(() => { if (active) setProfileState('ready'); }).catch(() => { if (active) setProfileState('error'); }); return () => { active = false; }; }, [user?.id]);
  const exit = async (all: boolean) => { setBusy(true); setFailure(null); try { await logout(all); } catch (error) { setFailure(describeApiError(error).message); } finally { setBusy(false); } };
  const link = async ({ password }: { password: string }) => { setLinkFailure(null); try { await googleLogin(password); reset(); } catch (error) { setLinkFailure(describeApiError(error).message); } };
  return <Shell title={`Chào ${user?.fullName ?? 'bạn'}.`} description="Phiên đăng nhập và quyền truy cập được máy chủ kiểm tra từ SQL Server."><ErrorNotice message={failure} /><dl className="session-details"><dt>Vai trò</dt><dd>{user?.roleCode}</dd><dt>Liên hệ</dt><dd>{user?.email ?? user?.phone}</dd></dl>
    <nav className="session-links" aria-label="Khu vực theo quyền">{user?.roleCode === 'CUSTOMER' && <Link to="/khach-hang">Khu vực khách hàng</Link>}{['STAFF', 'ADMIN'].includes(user?.roleCode ?? '') && <Link to="/nhan-vien">Khu vực nhân viên</Link>}{user?.roleCode === 'ADMIN' && <Link to="/quan-tri">Khu vực quản trị</Link>}</nav>
    {user?.roleCode === 'CUSTOMER' && <CustomerNavigation />}
    {user?.googleLinked ? <p role="status" className="auth-notice">Google đã liên kết</p>
      : profileState === 'loading' ? <p role="status">Đang kiểm tra liên kết Google…</p>
      : profileState === 'error' ? <div className="auth-notice" role="alert">Chưa thể kiểm tra liên kết Google. <button className="auth-inline-button" onClick={() => { void loadProfile(); }}>Thử lại</button></div>
      : user?.hasPassword ? !linkRequested ? <button className="button session-secondary" disabled={busy} onClick={() => { reset(); setLinkFailure(null); setLinkRequested(true); }}>Liên kết Google</button>
        : <form noValidate onSubmit={handleSubmit(link)}><p className="auth-hint">Xác nhận mật khẩu Maison Dorée để chủ động liên kết tài khoản Google của bạn.</p><ErrorNotice message={linkFailure} /><PasswordField id="link-password" label="Mật khẩu hiện tại để liên kết Google" error={errors.password?.message}>{type => <input id="link-password" type={type} autoComplete="current-password" {...register('password', { required: 'Nhập mật khẩu hiện tại để liên kết Google.' })} disabled={busy || isSubmitting} aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? 'link-password-error' : undefined} required />}</PasswordField><button className="button session-secondary" disabled={busy || isSubmitting}>{isSubmitting ? 'Đang kết nối…' : 'Xác nhận liên kết Google'}</button><button type="button" className="auth-inline-button session-resend" disabled={isSubmitting} onClick={() => { reset(); setLinkFailure(null); setLinkRequested(false); }}>Hủy liên kết</button></form>
      : <p className="auth-hint">Tài khoản này không dùng mật khẩu Maison Dorée để liên kết Google.</p>}
    <button className="button button-dark auth-submit" disabled={busy || isSubmitting} onClick={() => { void exit(false); }}>{busy ? 'Đang thu hồi phiên…' : 'Đăng xuất'}</button><button className="auth-inline-button session-resend" disabled={busy || isSubmitting} onClick={() => { void exit(true); }}>Đăng xuất tất cả thiết bị</button></Shell>;
}
export function RoleAreaPage({ area }: { area: 'customer' | 'staff' | 'admin' }) {
  const { user } = useSession();
  const title = { customer: 'Khu vực khách hàng', staff: 'Khu vực nhân viên', admin: 'Khu vực quản trị' }[area];
  usePageTitle(title);
  const [result, setResult] = useState<{ area: string; message: string; failure: boolean } | null>(null);
  useEffect(() => { let active = true; void authenticatedApi.get(`/auth/${area}`).then(response => { const data = z.object({ data: z.object({ message: z.string() }) }).parse(response.data); if (active) setResult({ area, message: data.data.message, failure: false }); }).catch(error => { if (active) setResult({ area, message: describeApiError(error).message, failure: true }); }); return () => { active = false; }; }, [area]);
  const current = result?.area === area ? result : null;
  return <Shell title={title} description="Quyền truy cập của bạn được kiểm tra trên máy chủ.">
    <p role={current?.failure ? 'alert' : 'status'}>{current?.message ?? 'Đang kiểm tra quyền trên máy chủ…'}</p>
    {area === 'customer' && <><p className="auth-description">Chào {user?.fullName ?? 'bạn'}, những trải nghiệm tại Maison đều ở đây.</p><CustomerNavigation cards /></>}
    {area === 'admin' && <><Link className="button button-dark auth-submit" to="/quan-tri/cau-hinh">Cấu hình nhà hàng</Link><Link className="button button-dark auth-submit" to="/quan-tri/doanh-thu">Doanh thu và Excel</Link><Link className="button button-dark auth-submit" to="/quan-tri/danh-gia">Kiểm duyệt đánh giá</Link><Link className="button button-dark auth-submit" to="/quan-tri/nhan-su">Quản lý nhân sự</Link><Link className="button button-dark auth-submit" to="/quan-tri/thuc-don">Quản lý thực đơn</Link><Link className="button button-outline auth-submit" to="/quan-tri/khuyen-mai">Quản lý khuyến mãi</Link></>}
    <p className="auth-fine-print"><Link to="/tai-khoan">Về tài khoản</Link></p>
  </Shell>;
}
