import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useSession } from '../hooks/useSession';
import { usePageTitle } from '../hooks/usePageTitle';
import { describeApiError } from '../services/api';
import { formatVnd } from '../services/catalog';
import { exportRevenue, getRevenue, monthDates, vietnamToday, type RevenueFilter, type RevenueReport } from '../services/revenue';
import '../styles/revenue.css';

function RevenueChart({ rows }: { rows: RevenueReport['series'] }) {
  const values = rows.map(row => BigInt(row.netRevenue));
  const maximum = values.reduce((max, n) => (n < 0n ? -n : n) > max ? (n < 0n ? -n : n) : max, 1n);
  const y = (n: bigint) => 115 - Number(n * 9000n / maximum) / 100;
  const x = (i: number) => 45 + (rows.length <= 1 ? 335 : i * 670 / (rows.length - 1));
  return <figure className="revenue-chart"><figcaption>Doanh thu thuần theo {rows[0]?.period.length === 7 ? 'tháng' : 'ngày'}</figcaption><svg viewBox="0 0 760 250" role="img" aria-labelledby="revenue-chart-title" aria-describedby="revenue-chart-description"><title id="revenue-chart-title">Biểu đồ doanh thu thuần</title><desc id="revenue-chart-description">Chỉ các kỳ có giao dịch. Số liệu đầy đủ trong bảng theo kỳ bên dưới.</desc><line x1="45" y1="115" x2="715" y2="115" stroke="#917960" strokeDasharray="4 4" /><text x="10" y="119" fontSize="13" fill="#61492f">0</text><polyline fill="none" stroke="#722f37" strokeWidth="3" points={values.map((n, i) => `${x(i)},${y(n)}`).join(' ')} />{rows.map((row, i) => <g key={row.period}><circle cx={x(i)} cy={y(values[i]!)} r="4" fill="#38261f"><title>{row.period}: {formatVnd(row.netRevenue)}</title></circle>{(i === 0 || i === rows.length - 1 || i % Math.max(1, Math.ceil(rows.length / 5)) === 0) && <text x={x(i)} y="235" textAnchor="middle" fontSize="12" fill="#61492f">{row.period}</text>}</g>)}</svg></figure>;
}
export function RevenuePage() {
  usePageTitle('Doanh thu');
  const { user } = useSession(), today = vietnamToday();
  const [mode, setMode] = useState<'day' | 'month' | 'range'>('month'), [day, setDay] = useState(today), [month, setMonth] = useState(today.slice(0, 7));
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`), [to, setTo] = useState(today), [groupBy, setGroupBy] = useState<'day' | 'month'>('day');
  const [filter, setFilter] = useState<RevenueFilter>({ ...monthDates(today.slice(0, 7)), groupBy: 'day', page: 1, pageSize: 20 });
  const [validation, setValidation] = useState(''), [exportError, setExportError] = useState(''), [exporting, setExporting] = useState(false), [exportMessage, setExportMessage] = useState(''), lock = useRef(false);
  const query = useQuery({ queryKey: ['revenue', user?.id, filter], queryFn: ({ signal }) => getRevenue(filter, signal), enabled: user?.roleCode === 'ADMIN', retry: false });
  async function download() {
    if (lock.current) return; lock.current = true; setExporting(true); setExportError(''); setExportMessage('');
    try {
      const blob = await exportRevenue(filter), url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url; link.download = `maison-doree-revenue-${filter.from}-${filter.to}.xlsx`; document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      setExportMessage('Đã tải báo cáo theo bộ lọc đang áp dụng.');
    } catch (error) { setExportError(describeApiError(error).message); }
    finally { lock.current = false; setExporting(false); }
  }
  const data = query.data;
  return <section className="container revenue-page"><header><p className="eyebrow">MAISON DORÉE</p><h1>Doanh thu nhà hàng</h1><Link className="text-link" to="/quan-tri">Về khu vực quản trị</Link></header>
    <form className="revenue-filters" onSubmit={event => {
      event.preventDefault(); const dates = mode === 'month' ? monthDates(month) : mode === 'day' ? { from: day, to: day } : { from, to };
      const days = (Date.parse(dates.to) - Date.parse(dates.from)) / 86400000;
      if (!/^20\d{2}-\d{2}-\d{2}$/.test(dates.from) || !/^20\d{2}-\d{2}-\d{2}$/.test(dates.to) || !Number.isFinite(days) || days < 0 || days >= 366) { setValidation('Chọn ngày hợp lệ, khoảng từ 1 đến 366 ngày.'); return; }
      setValidation(''); setExportMessage(''); setExportError(''); setFilter({ ...dates, groupBy, page: 1, pageSize: 20 });
    }}><label>Loại bộ lọc<select aria-label="Loại bộ lọc" value={mode} onChange={e => setMode(e.target.value as typeof mode)}><option value="day">Theo ngày</option><option value="month">Theo tháng</option><option value="range">Khoảng thời gian</option></select></label>
      {mode === 'day' ? <label>Ngày<input aria-label="Ngày" type="date" required value={day} onChange={e => setDay(e.target.value)} /></label> : mode === 'month' ? <label>Tháng<input aria-label="Tháng" type="month" required value={month} onChange={e => setMonth(e.target.value)} /></label> : <><label>Từ ngày<input aria-label="Từ ngày" type="date" required value={from} onChange={e => setFrom(e.target.value)} /></label><label>Đến ngày<input aria-label="Đến ngày" type="date" required value={to} onChange={e => setTo(e.target.value)} /></label></>}
      <label>Nhóm biểu đồ<select aria-label="Nhóm biểu đồ" value={groupBy} onChange={e => setGroupBy(e.target.value as 'day' | 'month')}><option value="day">Theo ngày</option><option value="month">Theo tháng</option></select></label><button className="button button-dark" disabled={query.isFetching}>Xem báo cáo</button>
    </form>{validation && <p className="revenue-error" role="alert">{validation}</p>}
    <p className="revenue-policy">Múi giờ Việt Nam (UTC+07:00). Thu theo ngày thanh toán; hoàn theo ngày hoàn tiền thành công. Khoản đã thu sau đó REFUNDED vẫn thuộc tiền thu gốc. Thuần = thu − hoàn, không phải lợi nhuận.</p>
    {query.isPending ? <p role="status">Đang tải doanh thu…</p> : query.isError ? <div className="revenue-error" role="alert"><p>{describeApiError(query.error).message}</p><button className="button button-outline" onClick={() => { void query.refetch(); }}>Tải lại doanh thu</button></div> : data && <>
      <div className="revenue-toolbar"><p>Kỳ: {data.filter.from} — {data.filter.to} · Dữ liệu lúc {new Date(data.generatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</p><button className="button button-dark" disabled={exporting || query.isFetching} onClick={() => { void download(); }}><Download size={18} aria-hidden="true" />{exporting ? 'Đang xuất…' : 'Xuất Excel'}</button></div>
      {exportError && <p role="alert" className="revenue-error">{exportError}</p>}{exportMessage && <p role="status">{exportMessage}</p>}
      <dl className="revenue-metrics">{[['Tiền đã thu', formatVnd(data.summary.collected)], ['Tiền hoàn thành công', formatVnd(data.summary.refunded)], ['Doanh thu thuần', formatVnd(data.summary.netRevenue)], ['Số đơn có thu', data.summary.orderCount], ['Giao dịch thu thành công', data.summary.transactionCount], ['Giao dịch hoàn thành công', data.summary.refundCount]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {!data.total ? <p className="revenue-empty">Chưa có giao dịch thu hoặc hoàn thành công trong khoảng này.</p> : <RevenueChart rows={data.series} />}
      <h2>Thu và hoàn theo kỳ</h2><div className="revenue-table" role="region" aria-label="Thu và hoàn theo kỳ" tabIndex={0}><table><thead><tr><th scope="col">Kỳ</th><th scope="col">Đã thu</th><th scope="col">Đã hoàn</th><th scope="col">Thuần</th></tr></thead><tbody>{data.series.map(row => <tr key={row.period}><th scope="row">{row.period}</th><td>{formatVnd(row.collected)}</td><td>{formatVnd(row.refunded)}</td><td>{formatVnd(row.netRevenue)}</td></tr>)}</tbody></table></div>
      <h2>TOP món bán chạy</h2><p className="revenue-policy">Số phần trong các đơn có khoản thu ở kỳ này, mỗi đơn tính một lần. Thành tiền món theo snapshot, chưa phân bổ hoàn tiền theo món.</p>{!data.topItems.length ? <p>Chưa có món từ đơn đã thu.</p> : <div className="revenue-table" role="region" aria-label="Món bán chạy" tabIndex={0}><table><thead><tr><th scope="col">Món</th><th scope="col">Số phần</th><th scope="col">Số đơn</th><th scope="col">Thành tiền món</th></tr></thead><tbody>{data.topItems.map(row => <tr key={row.menuItemId}><th scope="row">{row.name}</th><td>{new Intl.NumberFormat('vi-VN').format(BigInt(row.quantity))}</td><td>{row.orderCount}</td><td>{formatVnd(row.itemTotal)}</td></tr>)}</tbody></table></div>}
      <h2>Chi tiết giao dịch</h2><p>{data.total} giao dịch thu/hoàn thành công · Trang {data.page}</p><div className="revenue-table" role="region" aria-label="Chi tiết doanh thu" tabIndex={0}><table><thead><tr><th scope="col">Thời điểm (VN)</th><th scope="col">Mã đơn</th><th scope="col">Loại</th><th scope="col">Phương thức</th><th scope="col">Số tiền</th><th scope="col">Mã giao dịch</th></tr></thead><tbody>{data.transactions.map(row => <tr key={`${row.kind}-${row.id}`}><td>{new Date(row.occurredAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</td><th scope="row"><Link to={`/nhan-vien/don-hang/${row.orderId}`}>{row.orderCode}</Link></th><td>{row.kind === 'PAYMENT' ? 'Thu tiền' : 'Hoàn tiền'}</td><td>{row.method}</td><td>{formatVnd(row.amount)}</td><td>{row.id}</td></tr>)}</tbody></table></div>
      <nav className="revenue-pagination" aria-label="Phân trang giao dịch"><button className="button button-outline" disabled={filter.page <= 1 || query.isFetching} onClick={() => setFilter({ ...filter, page: filter.page - 1 })}>Trang trước</button><span>Trang {filter.page}</span><button className="button button-outline" disabled={filter.page * filter.pageSize >= data.total || query.isFetching} onClick={() => setFilter({ ...filter, page: filter.page + 1 })}>Trang sau</button></nav>
    </>}
  </section>;
}
