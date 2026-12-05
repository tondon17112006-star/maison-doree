import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Clock3, LoaderCircle, MailCheck, RefreshCw, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePageTitle } from '../hooks/usePageTitle';
import { describeApiError } from '../services/api';
import { clearRegistrationReceipt, getVerificationStatus, readRegistrationReceipt, resendOtp, saveRegistrationReceipt, verifyOtp } from '../services/auth';
import { otpFormSchema } from '../services/registration-validation';
import '../styles/auth.css';

function countdown(seconds: number) { return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; }

export function VerificationPage() {
  usePageTitle('Xác thực tài khoản');
  const queryClient = useQueryClient();
  const [receipt, setReceipt] = useState(readRegistrationReceipt);
  const [now, setNow] = useState(Date.now);
  const [action, setAction] = useState<'verify' | 'resend' | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const busy = useRef(false);
  const { register, handleSubmit, setError, reset, formState: { errors } } = useForm<{ code: string }>({ defaultValues: { code: '' } });
  const queryKey = ['customer-verification', receipt?.challengeId];
  const status = useQuery({
    queryKey,
    queryFn: ({ signal }) => getVerificationStatus({ challengeId: receipt!.challengeId, verificationToken: receipt!.verificationToken }, signal),
    enabled: Boolean(receipt),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: query => query.state.data?.verified || query.state.error ? false : 5000,
    refetchOnWindowFocus: false,
  });
  useEffect(() => { const interval = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(interval); }, []);
  const data = status.data;
  const details = data ?? receipt;
  const expiry = details ? Math.max(0, Math.ceil((new Date(details.expiresAt).getTime() - now) / 1000)) : 0;
  const resendWait = details ? Math.max(0, Math.ceil((new Date(details.resendAfter).getTime() - now) / 1000)) : 0;
  const expired = expiry === 0 || details?.deliveryStatus === 'EXPIRED';
  const verified = data?.verified === true;

  const submit = async (values: { code: string }) => {
    if (!receipt || busy.current) return;
    const parsed = otpFormSchema.safeParse(values);
    if (!parsed.success) { setError('code', { message: parsed.error.issues[0]?.message ?? 'Mã xác thực chưa hợp lệ.' }); return; }
    busy.current = true; setAction('verify'); setFailure(null);
    try {
      await queryClient.cancelQueries({ queryKey });
      const result = await verifyOtp({ challengeId: receipt.challengeId, verificationToken: receipt.verificationToken }, parsed.data.code);
      queryClient.setQueryData(queryKey, result);
      reset();
    } catch (error) { setFailure(describeApiError(error).message); }
    finally { busy.current = false; setAction(null); }
  };

  const resend = async () => {
    if (!receipt || busy.current || resendWait > 0) return;
    busy.current = true; setAction('resend'); setFailure(null);
    try {
      const updated = await resendOtp({ challengeId: receipt.challengeId, verificationToken: receipt.verificationToken });
      saveRegistrationReceipt(updated);
      await queryClient.cancelQueries({ queryKey });
      setReceipt(updated);
      reset();
      setNow(Date.now());
    } catch (error) { setFailure(describeApiError(error).message); }
    finally { busy.current = false; setAction(null); }
  };

  const restart = () => { clearRegistrationReceipt(); };
  return <div className="auth-page auth-verification-page container">
    <Link to="/dang-ky" className="auth-back"><ArrowLeft size={15} aria-hidden="true" /> Về đăng ký</Link>
    <section className="auth-verification-card" aria-labelledby="verification-title">
      <span className="eyebrow">TÀI KHOẢN MAISON DORÉE</span>
      {!receipt ? <>
        <div className="auth-state-icon"><ShieldCheck size={32} aria-hidden="true" /></div>
        <h1 id="verification-title">Bắt đầu từ<br /><em>lời chào.</em></h1>
        <p className="auth-description">Không có yêu cầu xác thực trong phiên trình duyệt này. Đăng ký để nhận mã qua email hoặc số điện thoại của bạn.</p>
        <Link className="button button-dark auth-submit" to="/dang-ky">Đến trang đăng ký<ArrowRight size={17} aria-hidden="true" /></Link>
      </> : verified ? <>
        <div className="auth-state-icon auth-state-success"><CheckCircle2 size={34} aria-hidden="true" /></div>
        <span className="auth-step-status"><Check size={14} aria-hidden="true" /> ĐÃ XÁC THỰC</span>
        <h1 id="verification-title">Chào mừng bạn<br /><em>đến với Maison.</em></h1>
        <p className="auth-description" role="status">Máy chủ đã xác nhận thông tin liên hệ của bạn. Việc xác thực không tự tạo phiên đăng nhập.</p>
        <Link className="button button-dark auth-submit" to="/">Khám phá Maison Dorée<ArrowRight size={17} aria-hidden="true" /></Link>
      </> : <>
        <div className="auth-state-icon"><MailCheck size={32} aria-hidden="true" /></div>
        <span className="auth-step-status">BƯỚC 02 · XÁC THỰC THÔNG TIN</span>
        <h1 id="verification-title">Một bước nhỏ,<br /><em>thêm an tâm.</em></h1>
        <p className="auth-description">Mã 6 chữ số dành cho {details?.channel === 'EMAIL' ? 'email' : 'số điện thoại'} <strong className="auth-masked-contact">{details?.maskedDestination}</strong>.</p>
        {status.isPending ? <div className="auth-notice" role="status"><LoaderCircle size={16} className="spin" aria-hidden="true" /> Đang lấy trạng thái xác thực từ máy chủ…</div> : status.error ? <div className="auth-notice auth-notice-error" role="alert"><p>{describeApiError(status.error).message}</p><button className="auth-inline-button" type="button" onClick={() => { void status.refetch(); }} disabled={status.isFetching}>Kiểm tra lại trạng thái</button></div> : expired ? <div className="auth-notice auth-notice-warning" role="status"><Clock3 size={17} aria-hidden="true" /><p>Mã đã hết hạn. Hãy yêu cầu mã mới để tiếp tục xác thực.</p></div> : details?.deliveryStatus === 'FAILED' ? <div className="auth-notice auth-notice-error" role="status"><p>Gửi mã chưa thành công. Tài khoản vẫn chưa được xác thực. Bạn có thể yêu cầu gửi lại khi hết thời gian chờ.</p></div> : details?.deliveryStatus === 'QUEUED' ? <div className="auth-notice" role="status"><Clock3 size={17} aria-hidden="true" /><p>Yêu cầu đang chờ gửi. Trạng thái sẽ tự cập nhật khi kênh gửi phản hồi.</p></div> : <div className="auth-notice" role="status"><p>Mã đã được bàn giao cho kênh gửi. Việc nhận thư hoặc tin nhắn có thể mất ít phút. Với email, hãy kiểm tra cả thư rác.</p></div>}
        <form noValidate onSubmit={handleSubmit(submit)} aria-busy={action === 'verify'}>
          <div className="auth-field auth-otp-field"><label htmlFor="verification-code">Mã xác thực</label><input id="verification-code" type="text" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} {...register('code')} disabled={Boolean(action) || expired || status.isPending} aria-invalid={Boolean(errors.code)} aria-describedby={`verification-code-hint${errors.code ? ' verification-code-error' : ''}`} placeholder="000000" /><p id="verification-code-hint" className="auth-hint">{expired ? 'Mã cũ không còn hiệu lực.' : `Mã có hiệu lực trong ${countdown(expiry)}. Không chia sẻ mã này.`}</p>{errors.code && <p id="verification-code-error" className="auth-field-error" role="alert">{errors.code.message}</p>}</div>
          {failure && <div className="auth-notice auth-notice-error" role="alert"><p>{failure}</p></div>}
          <button className="button button-dark auth-submit" type="submit" disabled={Boolean(action) || expired || status.isPending}>{action === 'verify' ? <><LoaderCircle size={17} className="spin" aria-hidden="true" />Đang xác thực…</> : <>Xác thực thông tin<ArrowRight size={17} aria-hidden="true" /></>}</button>
        </form>
        <div className="auth-resend"><p>Chưa nhận được mã?</p><button type="button" className="auth-inline-button auth-resend-button" onClick={() => { void resend(); }} disabled={Boolean(action) || resendWait > 0 || status.isPending}>{action === 'resend' ? <><LoaderCircle size={15} className="spin" aria-hidden="true" />Đang yêu cầu gửi lại…</> : resendWait > 0 ? `Gửi lại sau ${countdown(resendWait)}` : <><RefreshCw size={14} aria-hidden="true" />Gửi lại mã</>}</button></div>
        <p className="auth-fine-print">Mỗi mã chỉ dùng một lần. Khi yêu cầu mã mới được chấp nhận, mã trước đó không còn hiệu lực.</p>
        <Link to="/dang-ky" className="auth-pending-link" onClick={restart}>Dùng thông tin liên hệ khác</Link>
      </>}
    </section>
  </div>;
}
