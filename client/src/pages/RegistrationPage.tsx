import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { ArrowLeft, ArrowRight, Eye, EyeOff, LoaderCircle, Mail, ShieldCheck, Smartphone, X } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { usePageTitle } from '../hooks/usePageTitle';
import { describeApiError } from '../services/api';
import { readRegistrationReceipt, registerCustomer, saveRegistrationReceipt } from '../services/auth';
import { registrationFormSchema, toRegistrationInput, type RegistrationFormValues } from '../services/registration-validation';
import '../styles/auth.css';
import { STAGING_DEMO } from '../config/staging-demo';

function TermsDialog({ onClose }: { onClose: () => void }) {
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeButton.current?.focus(); }, []);
  return <div className="auth-modal-backdrop" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="auth-terms-dialog" role="dialog" aria-modal="true" aria-labelledby="terms-title" onKeyDown={event => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'Tab') { event.preventDefault(); closeButton.current?.focus(); }
    }}>
      <button ref={closeButton} type="button" className="auth-icon-button auth-dialog-close" onClick={onClose} aria-label="Đóng điều khoản"><X size={20} aria-hidden="true" /></button>
      <span className="eyebrow">TÀI KHOẢN MAISON DORÉE</span><h2 id="terms-title">Điều khoản đăng ký</h2>
      <p className="auth-hint">Phiên bản điều khoản tài khoản: 26/11/2026.</p>
      <p>Vui lòng cung cấp thông tin liên hệ mà bạn có quyền sử dụng. Email hoặc số điện thoại được dùng để gửi mã xác thực quyền sở hữu tài khoản.</p>
      <p>Bạn chịu trách nhiệm giữ riêng mật khẩu và mã xác thực; không chia sẻ mã với người khác. Đăng ký không tự xác nhận đặt bàn, đặt món hoặc thanh toán.</p>
      <p>Tài khoản khách hàng chỉ hoàn tất xác thực khi mã hợp lệ được máy chủ chấp nhận. Các điều kiện đặt bàn, phí và chính sách giao dịch sẽ được hiển thị khi những chức năng đó được cung cấp.</p>
    </section>
  </div>;
}

export function RegistrationPage() {
  usePageTitle('Đăng ký khách hàng');
  const navigate = useNavigate();
  const busy = useRef(false);
  const termsButton = useRef<HTMLButtonElement>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [isRegistering, setIsRegistering] = useState(false);
  const [hasPendingChallenge] = useState(() => Boolean(readRegistrationReceipt()));
  const { register, handleSubmit, watch, setValue, setError, clearErrors, resetField, formState: { errors, isSubmitting: formSubmitting } } = useForm<RegistrationFormValues>({
    defaultValues: { channel: 'EMAIL', fullName: '', identifier: '', password: '', confirmPassword: '', acceptTerms: false },
  });
  const channel = watch('channel');
  const isSubmitting = formSubmitting || isRegistering;
  const closeTerms = () => { setShowTerms(false); termsButton.current?.focus(); };

  const submit = async (values: RegistrationFormValues) => {
    if (busy.current) return;
    clearErrors();
    const parsed = registrationFormSchema.safeParse(values);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) setError(issue.path[0] as keyof RegistrationFormValues, { message: issue.message });
      return;
    }
    busy.current = true;
    setIsRegistering(true);
    setFailure(null);
    try {
      const receipt = await registerCustomer(toRegistrationInput(parsed.data));
      saveRegistrationReceipt(receipt);
      resetField('password');
      resetField('confirmPassword');
      navigate('/xac-thuc');
    } catch (error) { setFailure(describeApiError(error).message); }
    finally { busy.current = false; setIsRegistering(false); }
  };

  if (STAGING_DEMO) return <div className="auth-page container"><section className="auth-verification-card session-card"><h1>Đăng ký tạm ngừng trong bản demo.</h1><p>Vui lòng đăng nhập bằng tài khoản đã được chuẩn bị và xác minh.</p><Link className="button button-dark" to="/dang-nhap">Về đăng nhập</Link></section></div>;
  return <div className="auth-page container">
    <Link to="/" className="auth-back"><ArrowLeft size={15} aria-hidden="true" /> Về Maison Dorée</Link>
    <div className="auth-shell">
      <aside className="auth-intro">
        <span className="eyebrow">BIENVENUE À MAISON DORÉE</span>
        <div className="auth-ornament" aria-hidden="true"><span>M<span>D</span></span></div>
        <h1>Một khởi đầu<br /><em>đầy tinh tế.</em></h1>
        <p>Tạo tài khoản khách hàng và xác thực thông tin liên hệ của bạn. Một bước nhỏ để sẵn sàng cho những trải nghiệm tại Maison.</p>
        <div className="auth-assurance"><ShieldCheck size={23} aria-hidden="true" /><span>Mật khẩu được bảo vệ.<br />Mã xác thực chỉ dành cho bạn.</span></div>
        <span className="auth-intro-foot">MAISON DORÉE · ASIAN & EUROPEAN CUISINE</span>
      </aside>
      <section className="auth-form-panel" aria-labelledby="registration-title">
        <span className="eyebrow">TÀI KHOẢN KHÁCH HÀNG</span><h2 id="registration-title">Chào mừng bạn.</h2>
        <p className="auth-description">Đăng ký bằng email hoặc số di động. Bạn sẽ xác thực thông tin liên hệ ở bước tiếp theo.</p>
        <form noValidate onSubmit={handleSubmit(submit)} aria-busy={isSubmitting}>
          <input type="hidden" {...register('channel')} />
          <div className="auth-channel-options" role="group" aria-label="Phương thức đăng ký">
            <button type="button" aria-pressed={channel === 'EMAIL'} disabled={isSubmitting} onClick={() => { setValue('channel', 'EMAIL'); clearErrors('identifier'); }}><Mail size={17} aria-hidden="true" />Email</button>
            <button type="button" aria-pressed={channel === 'SMS'} disabled={isSubmitting} onClick={() => { setValue('channel', 'SMS'); clearErrors('identifier'); }}><Smartphone size={17} aria-hidden="true" />Số điện thoại</button>
          </div>
          <div className="auth-field"><label htmlFor="registration-name">Họ và tên</label><input id="registration-name" autoComplete="name" maxLength={150} {...register('fullName')} aria-invalid={Boolean(errors.fullName)} aria-describedby={errors.fullName ? 'registration-name-error' : undefined} disabled={isSubmitting} placeholder="Họ và tên của bạn" />{errors.fullName && <p id="registration-name-error" className="auth-field-error" role="alert">{errors.fullName.message}</p>}</div>
          <div className="auth-field"><label htmlFor="registration-contact">{channel === 'EMAIL' ? 'Email' : 'Số di động Việt Nam'}</label><input id="registration-contact" type={channel === 'EMAIL' ? 'email' : 'tel'} autoComplete={channel === 'EMAIL' ? 'email' : 'tel'} maxLength={320} {...register('identifier')} aria-invalid={Boolean(errors.identifier)} aria-describedby={errors.identifier ? 'registration-contact-error' : undefined} disabled={isSubmitting} placeholder={channel === 'EMAIL' ? 'ban@example.com' : '09xx xxx xxx'} />{errors.identifier && <p id="registration-contact-error" className="auth-field-error" role="alert">{errors.identifier.message}</p>}</div>
          <div className="auth-field"><label htmlFor="registration-password">Mật khẩu</label><div className="auth-password-input"><input id="registration-password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" {...register('password')} aria-invalid={Boolean(errors.password)} aria-describedby={`registration-password-hint${errors.password ? ' registration-password-error' : ''}`} disabled={isSubmitting} /><button className="auth-icon-button" type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>{showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}</button></div><p id="registration-password-hint" className="auth-hint">Từ 12 ký tự, có chữ hoa, chữ thường và chữ số. Tối đa 72 byte.</p>{errors.password && <p id="registration-password-error" className="auth-field-error" role="alert">{errors.password.message}</p>}</div>
          <div className="auth-field"><label htmlFor="registration-confirm">Xác nhận mật khẩu</label><input id="registration-confirm" type={showPassword ? 'text' : 'password'} autoComplete="new-password" {...register('confirmPassword')} aria-invalid={Boolean(errors.confirmPassword)} aria-describedby={errors.confirmPassword ? 'registration-confirm-error' : undefined} disabled={isSubmitting} />{errors.confirmPassword && <p id="registration-confirm-error" className="auth-field-error" role="alert">{errors.confirmPassword.message}</p>}</div>
          <div className="auth-consent"><label><input type="checkbox" {...register('acceptTerms')} disabled={isSubmitting} aria-invalid={Boolean(errors.acceptTerms)} aria-describedby={errors.acceptTerms ? 'registration-terms-error' : undefined} /><span>Tôi đồng ý với <button ref={termsButton} className="auth-inline-button" type="button" onClick={() => setShowTerms(true)}>điều khoản đăng ký</button> của Maison Dorée.</span></label>{errors.acceptTerms && <p id="registration-terms-error" className="auth-field-error" role="alert">{errors.acceptTerms.message}</p>}</div>
          {failure && <div className="auth-notice auth-notice-error" role="alert"><strong>Chưa hoàn tất yêu cầu đăng ký</strong><p>{failure}</p></div>}
          <button className="button button-dark auth-submit" type="submit" disabled={isSubmitting}>{isSubmitting ? <><LoaderCircle size={17} className="spin" aria-hidden="true" />Đang gửi yêu cầu…</> : <>Tạo tài khoản khách hàng<ArrowRight size={17} aria-hidden="true" /></>}</button>
          <p className="auth-fine-print">Tài khoản chưa xác thực chưa thể sử dụng các chức năng yêu cầu xác minh. Việc đăng ký không tự đăng nhập.</p>
          {hasPendingChallenge && <Link className="auth-pending-link" to="/xac-thuc">Tiếp tục yêu cầu xác thực trong phiên này <ArrowRight size={14} aria-hidden="true" /></Link>}
        </form>
      </section>
    </div>
    {showTerms && <TermsDialog onClose={closeTerms} />}
  </div>;
}
