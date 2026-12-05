import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { describeApiError } from '../services/api';
import { registrationFormSchema } from '../services/registration-validation';
import { acceptStaffInvitation, inviteStaff, listStaff, resendStaffInvitation, updateStaff, type StaffAccount } from '../services/staff';
import { usePageTitle } from '../hooks/usePageTitle';
import '../styles/auth.css';
import './staff.css';

const inviteForm = z.object({ fullName: registrationFormSchema.shape.fullName, email: z.string().trim().toLowerCase().email('Email chưa hợp lệ.').max(320) });
const acceptForm = z.object({ code: z.string().regex(/^\d{6}$/, 'Nhập mã 6 chữ số từ email.'), password: registrationFormSchema.shape.password, confirmPassword: z.string() }).refine(v => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'Mật khẩu xác nhận chưa khớp.' });
const deliveryLabels = { QUEUED: 'Đang chờ worker gửi', SENT: 'SMTP đã tiếp nhận', FAILED: 'Gửi thất bại — worker sẽ thử lại trong giới hạn', EXPIRED: 'Lời mời đã hết hiệu lực' };
export function StaffManagementPage() {
  usePageTitle('Quản lý nhân sự');
  const cache = useQueryClient(), [search, setSearch] = useState(''), [q, setQ] = useState(''), [roleCode, setRole] = useState('STAFF'), [status, setStatus] = useState(''), [page, setPage] = useState(1);
  const [adminPassword, setAdminPassword] = useState(''), [busy, setBusy] = useState(false), flight = useRef(false);
  const [error, setError] = useState<string | null>(null), [message, setMessage] = useState(''), [edit, setEdit] = useState<StaffAccount | null>(null), [reason, setReason] = useState('');
  const { register, handleSubmit, setError: fieldError, reset, formState: { errors } } = useForm<{ fullName: string; email: string }>();
  const accounts = useQuery({ queryKey: ['staff', q, roleCode, status, page], queryFn: ({ signal }) => listStaff({ q, roleCode, status, page }, signal), refetchInterval: 15000 });
  async function action(work: () => Promise<unknown>, success: string) {
    if (flight.current) return;
    if (!adminPassword) { setError('Nhập mật khẩu ADMIN hiện tại để xác nhận thao tác.'); return; }
    flight.current = true; setBusy(true); setError(null); setMessage('');
    try { await work(); setMessage(success); setEdit(null); setReason(''); reset(); await cache.invalidateQueries({ queryKey: ['staff'] }); }
    catch (e) { setError(describeApiError(e).message); }
    finally { setAdminPassword(''); setBusy(false); flight.current = false; }
  }
  const invite = handleSubmit(async values => {
    const parsed = inviteForm.safeParse(values);
    if (!parsed.success) { for (const issue of parsed.error.issues) fieldError(issue.path[0] as 'email' | 'fullName', { message: issue.message }); return; }
    await action(() => inviteStaff({ ...parsed.data, adminPassword }), 'Đã tạo STAFF chờ xác minh và xếp hàng lời mời. Theo dõi trạng thái gửi trong danh sách.');
  });
  return <div className="container staff-page"><Link className="text-link" to="/quan-tri">Về khu vực quản trị</Link><header><span className="eyebrow">ĐỘI NGŨ MAISON DORÉE</span><h1>Quản lý nhân sự</h1><p>Nhân viên xác minh email và tự đặt mật khẩu. Không tạo hoặc cấp quyền ADMIN tại đây.</p></header>
    <section className="staff-reauth"><label htmlFor="staff-admin-password">Mật khẩu ADMIN hiện tại</label><input id="staff-admin-password" type="password" autoComplete="current-password" maxLength={72} value={adminPassword} disabled={busy} onChange={e => setAdminPassword(e.target.value)} /><p>Mỗi thay đổi cần xác nhận lại; mật khẩu không được lưu trên trình duyệt.</p></section>
    {error && <p role="alert" className="staff-error">{error}</p>}{message && <p role="status" className="staff-message">{message}</p>}
    <form className="staff-form" noValidate onSubmit={invite}><h2>Mời STAFF mới</h2><label>Họ và tên<input {...register('fullName')} autoComplete="name" disabled={busy} maxLength={150} aria-invalid={Boolean(errors.fullName)} /></label>{errors.fullName && <p role="alert" className="staff-error">{errors.fullName.message}</p>}<label>Email nhân viên<input {...register('email')} type="email" autoComplete="email" disabled={busy} maxLength={320} aria-invalid={Boolean(errors.email)} /></label>{errors.email && <p role="alert" className="staff-error">{errors.email.message}</p>}<button className="button button-dark" disabled={busy}>{busy ? 'Đang xử lý…' : 'Tạo & mời STAFF'}</button></form>
    <form className="staff-filters" onSubmit={e => { e.preventDefault(); setQ(search.trim()); setPage(1); }}><label>Tìm tài khoản<input type="search" value={search} maxLength={100} onChange={e => setSearch(e.target.value)} /></label><button className="button button-outline">Tìm kiếm</button><label>Vai trò<select value={roleCode} onChange={e => { setRole(e.target.value); setPage(1); }}><option value="STAFF">STAFF</option><option value="CUSTOMER">CUSTOMER — cấp quyền có kiểm soát</option></select></label><label>Trạng thái<select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="">Tất cả</option><option value="ACTIVE">Hoạt động</option><option value="SUSPENDED">Đã khóa</option></select></label></form>
    {accounts.isPending ? <p role="status">Đang tải nhân sự…</p> : accounts.isError ? <div role="alert"><p>{describeApiError(accounts.error).message}</p><button className="button button-outline" onClick={() => { void accounts.refetch(); }}>Thử tải lại</button></div> : <><p role="status">{accounts.data.total} tài khoản</p><div className="staff-list">{accounts.data.data.map(user => <article key={user.id}><h2>{user.fullName}</h2><p>{user.email ?? user.phone}</p><p>{user.roleCode} · {user.status === 'ACTIVE' ? 'Hoạt động' : 'Đã khóa'} · {user.emailVerified ? 'Email đã xác minh' : 'Chưa xác minh email'}{user.isDemo ? ' · DEMO' : ''}</p>{user.invitation?.deliveryStatus && !user.emailVerified && <p>{deliveryLabels[user.invitation.deliveryStatus]}</p>}<div className="staff-actions"><button className="button button-outline" disabled={busy} onClick={() => { setEdit(user); setReason(''); setError(null); }}>Quản lý {user.email ?? user.fullName}</button>{user.roleCode === 'STAFF' && !user.emailVerified && !user.hasPassword && user.status === 'ACTIVE' && <button className="button button-outline" disabled={busy || Boolean(user.invitation && new Date(user.invitation.resendAfter).getTime() > Date.now())} onClick={() => { void action(() => resendStaffInvitation(user.id, user.version, adminPassword), 'Lời mời mới đã xếp hàng; mã cũ đã thu hồi.'); }}>Gửi lại lời mời</button>}</div></article>)}</div>{!accounts.data.total && <p>Chưa tìm thấy tài khoản phù hợp.</p>}<nav className="staff-actions" aria-label="Phân trang nhân sự"><button className="button button-outline" disabled={page <= 1 || accounts.isFetching} onClick={() => setPage(v => v - 1)}>Trang trước</button><span>Trang {page}</span><button className="button button-outline" disabled={page * 20 >= accounts.data.total || accounts.isFetching} onClick={() => setPage(v => v + 1)}>Trang sau</button></nav></>}
    {edit && <form className="staff-form" noValidate onSubmit={e => { e.preventDefault(); if (reason.trim().length < 5) { setError('Nhập lý do ít nhất 5 ký tự.'); return; } void action(() => updateStaff(edit.id, { version: edit.version, fullName: edit.fullName, roleCode: edit.roleCode, status: edit.status, reason, adminPassword }), 'Đã cập nhật tài khoản và thu hồi các phiên cũ.'); }}><h2>Quản lý {edit.email ?? edit.fullName}</h2><label>Họ tên cập nhật<input value={edit.fullName} maxLength={150} onChange={e => setEdit({ ...edit, fullName: e.target.value })} disabled={busy} /></label><label>Quyền tài khoản<select value={edit.roleCode} onChange={e => setEdit({ ...edit, roleCode: e.target.value as StaffAccount['roleCode'] })} disabled={busy}><option value="STAFF">STAFF</option><option value="CUSTOMER">CUSTOMER</option></select></label><p>Chỉ cấp STAFF cho tài khoản đã xác minh email và có mật khẩu. Không cấp ADMIN.</p><label>Trạng thái tài khoản<select value={edit.status} onChange={e => setEdit({ ...edit, status: e.target.value as StaffAccount['status'] })} disabled={busy}><option value="ACTIVE">Hoạt động / mở khóa</option><option value="SUSPENDED">Khóa tài khoản</option></select></label><label>Lý do thay đổi<textarea value={reason} minLength={5} maxLength={500} onChange={e => setReason(e.target.value)} disabled={busy} /></label><div className="staff-actions"><button className="button button-dark" disabled={busy}>Lưu thay đổi</button><button type="button" className="button button-outline" disabled={busy} onClick={() => setEdit(null)}>Đóng chỉnh sửa</button></div></form>}
  </div>;
}

export function StaffInvitationPage() {
  usePageTitle('Nhận lời mời nhân viên');
  const location = useLocation(), navigate = useNavigate();
  const readCapability = (hash: string) => {
    const p = new URLSearchParams(hash.slice(1));
    const parsed = z.object({ challengeId: z.uuid(), verificationToken: z.string().regex(/^[A-Za-z0-9_.-]{30,512}$/) }).safeParse({ challengeId: p.get('challengeId'), verificationToken: p.get('verificationToken') });
    return parsed.success ? parsed.data : null;
  };
  const [capability, setCapability] = useState(() => readCapability(location.hash));
  const [success, setSuccess] = useState(false), [error, setError] = useState<string | null>(null), busy = useRef(false);
  const { register, handleSubmit, setError: setFieldError, reset, formState: { errors, isSubmitting } } = useForm<{ code: string; password: string; confirmPassword: string }>();
  useEffect(() => {
    if (!location.hash) return;
    setCapability(readCapability(location.hash)); setSuccess(false); setError(null); reset();
    // Sync the router as well as the address bar: Header/login return state must not retain the capability.
    navigate({ pathname: location.pathname, search: location.search, hash: '' }, { replace: true, state: null });
  }, [location.hash, location.pathname, location.search, navigate, reset]);
  const submit = handleSubmit(async values => {
    if (busy.current || !capability) return;
    const parsed = acceptForm.safeParse(values);
    if (!parsed.success) { const seen = new Set(); for (const issue of parsed.error.issues) { const field = issue.path[0] as keyof typeof values; if (!seen.has(field)) { seen.add(field); setFieldError(field, { message: issue.message }); } } return; }
    busy.current = true; setError(null);
    try { await acceptStaffInvitation({ ...capability, ...parsed.data }); reset(); setCapability(null); setSuccess(true); }
    catch (e) { setError(describeApiError(e).message); reset({ code: '', password: '', confirmPassword: '' }); }
    finally { busy.current = false; }
  });
  return <div className="container auth-page"><section className="auth-verification-card session-card"><span className="eyebrow">ĐỘI NGŨ MAISON DORÉE</span><h1>Chào mừng đến Maison</h1>{success ? <><p role="status">Đã xác minh email và thiết lập mật khẩu nhân viên.</p><Link className="button button-dark auth-submit" to="/dang-nhap">Đăng nhập tài khoản STAFF</Link></> : !capability ? <p role="alert">Mở lại liên kết trong email lời mời. Nếu đã hết hạn, liên hệ ADMIN để nhận lời mời mới.</p> : <><p className="auth-description">Nhập mã trong email và tự chọn mật khẩu riêng. Lời mời dùng một lần, có hiệu lực 15 phút. Không chia sẻ mã hoặc liên kết.</p>{error && <p className="auth-notice auth-notice-error" role="alert">{error}</p>}<form noValidate onSubmit={submit}>{(['code', 'password', 'confirmPassword'] as const).map(field => <div className="auth-field" key={field}><label htmlFor={`invite-${field}`}>{field === 'code' ? 'Mã OTP trong email' : field === 'password' ? 'Mật khẩu mới' : 'Xác nhận mật khẩu mới'}</label><input id={`invite-${field}`} type={field === 'code' ? 'text' : 'password'} inputMode={field === 'code' ? 'numeric' : undefined} autoComplete={field === 'code' ? 'one-time-code' : 'new-password'} maxLength={field === 'code' ? 6 : 72} {...register(field)} disabled={isSubmitting} aria-invalid={Boolean(errors[field])} aria-describedby={errors[field] ? `invite-${field}-error` : undefined} />{errors[field] && <p id={`invite-${field}-error`} className="auth-field-error">{errors[field].message}</p>}</div>)}<p className="auth-hint">Mật khẩu từ 12 ký tự, có chữ hoa, chữ thường và số; tối đa 72 byte.</p><button className="button button-dark auth-submit" disabled={isSubmitting}>{isSubmitting ? 'Đang xác minh…' : 'Xác minh & thiết lập mật khẩu'}</button></form></>}</section></div>;
}
