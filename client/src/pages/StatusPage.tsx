import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { CheckCircle2, CircleAlert, Database, LoaderCircle, RefreshCw, Server } from 'lucide-react';
import { useHealth } from '../hooks/useHealth';
import { usePageTitle } from '../hooks/usePageTitle';
import { describeApiError } from '../services/api';

const refreshPreference = z.object({ interval: z.enum(['manual', '30', '60']) });
type RefreshValues = { interval: string };

function CheckState({ pending, error, ready, children }: { pending: boolean; error: unknown; ready: boolean; children: ReactNode }) {
  if (pending) return <p className="check-message" role="status"><LoaderCircle className="spin" size={18} aria-hidden="true" /> Đang kiểm tra kết nối thực tế…</p>;
  if (error) {
    const details = describeApiError(error);
    const blocked = details.code === 'DATABASE_NOT_CONFIGURED';
    return <div className="check-error" role="status"><span className="status-badge status-warning"><CircleAlert size={14} aria-hidden="true" />{blocked ? 'BLOCKED · Chưa cấu hình' : 'Chưa sẵn sàng'}</span><p>{details.message}</p><code>{details.code}</code>{details.requestId && <small>Mã yêu cầu: {details.requestId}</small>}</div>;
  }
  if (ready) return <div><span className="status-badge status-success"><CheckCircle2 size={14} aria-hidden="true" /> Đã kết nối</span>{children}</div>;
  return <p>Chưa có kết quả kiểm tra.</p>;
}

export function StatusPage() {
  usePageTitle('Trạng thái kết nối');
  const [interval, setRefetchInterval] = useState<number | false>(false);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<RefreshValues>({ defaultValues: { interval: 'manual' } });
  const { health, readiness } = useHealth(interval);
  const isFetching = health.isFetching || readiness.isFetching;
  const refresh = () => { void health.refetch(); void readiness.refetch(); };

  const applyRefresh = (values: RefreshValues) => {
    const parsed = refreshPreference.safeParse(values);
    if (!parsed.success) { setError('interval', { message: 'Chọn chu kỳ kiểm tra hợp lệ.' }); return; }
    setRefetchInterval(parsed.data.interval === 'manual' ? false : Number(parsed.data.interval) * 1000);
  };

  return <div className="container status-page"><div className="status-heading"><div><span className="eyebrow">KIỂM TRA KẾT NỐI</span><h1>Trạng thái hệ thống</h1><p>Trang kỹ thuật kiểm tra trực tiếp API và kết nối SQL Server của Maison Dorée.</p></div><button className="button button-dark" type="button" disabled={isFetching} onClick={refresh}><RefreshCw className={isFetching ? 'spin' : ''} size={17} aria-hidden="true" />{isFetching ? 'Đang kiểm tra' : 'Kiểm tra lại'}</button></div><div className="checks-grid"><section className="check-card" aria-busy={health.isFetching}><div className="check-card-heading"><span className="check-icon"><Server size={22} aria-hidden="true" /></span><div><span className="eyebrow">DỊCH VỤ BACKEND</span><h2>Máy chủ API</h2></div></div><CheckState pending={health.isPending} error={health.error} ready={health.isSuccess}><p>Backend đang phản hồi yêu cầu HTTP.</p>{health.data && <dl><div><dt>Dịch vụ</dt><dd>{health.data.data.service}</dd></div><div><dt>Thời điểm máy chủ</dt><dd>{new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(health.data.data.timestamp))}</dd></div><div><dt>Thời gian hoạt động</dt><dd>{Math.floor(health.data.data.uptimeSeconds)} giây</dd></div></dl>}</CheckState></section><section className="check-card" aria-busy={readiness.isFetching}><div className="check-card-heading"><span className="check-icon"><Database size={22} aria-hidden="true" /></span><div><span className="eyebrow">DỮ LIỆU</span><h2>Microsoft SQL Server</h2></div></div><CheckState pending={readiness.isPending} error={readiness.error} ready={readiness.isSuccess}><p>Prisma đã thực hiện truy vấn kiểm tra trên database được cấu hình.</p></CheckState></section></div><div className="monitor-settings"><form onSubmit={handleSubmit(applyRefresh)}><label htmlFor="refresh-interval">Tự động kiểm tra</label><div className="monitor-controls"><select id="refresh-interval" {...register('interval')} aria-invalid={Boolean(errors.interval)} aria-describedby={errors.interval ? 'refresh-error' : undefined}><option value="manual">Thủ công</option><option value="30">Mỗi 30 giây</option><option value="60">Mỗi 60 giây</option></select><button className="button button-outline" type="submit">Áp dụng</button></div>{errors.interval && <p id="refresh-error" role="alert">{errors.interval.message}</p>}<p className="monitor-caption" role="status">{interval ? `Đang kiểm tra mỗi ${interval / 1000} giây khi trang được mở.` : 'Chế độ thủ công. Dùng “Kiểm tra lại” để lấy kết quả mới.'}</p></form><p className="technical-note">API hoạt động không đồng nghĩa database đã kết nối. Khi thiếu cấu hình hoặc truy vấn SQL thất bại, trạng thái database được hiển thị đúng lỗi; không tạo dữ liệu mô phỏng.</p></div></div>;
}
