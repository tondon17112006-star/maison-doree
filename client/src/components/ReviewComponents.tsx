import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { describeApiError } from '../services/api';
import { useSession } from '../hooks/useSession';
import { createReview, editReview, getOrderReviews, getPublishedReviews, reviewInput, reviewLabels, type ReviewTarget } from '../services/reviews';
import '../styles/reviews.css';

export function ReviewStars({ rating }: { rating: number }) { return <span className="review-score" aria-label={`${rating} trên 5 sao`}><span aria-hidden="true">★</span> {rating}/5</span>; }
function ReviewComposer({ orderId, target, onSaved }: { orderId: string; target: ReviewTarget; onSaved: () => Promise<void> }) {
  const row = target.review, [open, setOpen] = useState(false), [rating, setRating] = useState(row?.rating ?? 5), [comment, setComment] = useState(row?.comment ?? ''), [error, setError] = useState(''), [busy, setBusy] = useState(false), lock = useRef(false);
  const key = target.orderItemId ?? 'service';
  async function submit() {
    if (lock.current) return;
    const parsed = reviewInput.safeParse({ rating, comment });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Dữ liệu chưa hợp lệ.'); return; }
    lock.current = true; setBusy(true); setError('');
    try {
      if (row) await editReview(row.id, { ...parsed.data, version: row.version });
      else await createReview(orderId, { ...parsed.data, reviewType: target.reviewType, ...(target.orderItemId ? { orderItemId: target.orderItemId } : {}) });
      setOpen(false); await onSaved();
    } catch (e) { setError(describeApiError(e).message); }
    finally { lock.current = false; setBusy(false); }
  }
  return <article className="review-card"><h3>{target.label}</h3>{row ? <><div className="review-meta"><ReviewStars rating={row.rating} /><span>{reviewLabels[row.moderationStatus]}</span></div><p className="review-comment">{row.comment}</p>{row.moderationReason && <p className="review-reason">Lý do kiểm duyệt: {row.moderationReason}</p>}<p className="review-help">{row.canEdit ? `Có thể sửa đến ${new Date(row.editableUntil).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}. Sửa sẽ chờ duyệt lại.` : 'Đã hết thời hạn sửa đánh giá.'}</p></> : <p>Chia sẻ nhận xét về trải nghiệm của bạn.</p>}
    {!open && (!row || row.canEdit) && <button className="button button-outline" onClick={() => setOpen(true)}>{row ? 'Sửa đánh giá' : 'Viết đánh giá'} {target.label}</button>}
    {open && <form noValidate aria-busy={busy} onSubmit={e => { e.preventDefault(); void submit(); }}><fieldset className="review-rating" disabled={busy}><legend>Chọn số sao cho {target.label}</legend><div>{[1, 2, 3, 4, 5].map(value => <label key={value} className={rating === value ? 'is-selected' : ''}><input type="radio" name={`rating-${key}`} value={value} checked={rating === value} onChange={() => setRating(value)} /><Star size={18} fill={value <= rating ? 'currentColor' : 'none'} aria-hidden="true" /><span>{value} sao</span></label>)}</div></fieldset><label className="review-field" htmlFor={`comment-${key}`}>Nhận xét {target.label}<textarea id={`comment-${key}`} aria-label={`Nhận xét ${target.label}`} value={comment} maxLength={2000} rows={4} disabled={busy} onChange={e => setComment(e.target.value)} aria-describedby={`review-help-${key}${error ? ` review-error-${key}` : ''}`} aria-invalid={Boolean(error)} /></label><p id={`review-help-${key}`} className="review-help">5–2000 ký tự. Nội dung chỉ công khai sau khi ADMIN duyệt; không chia sẻ thông tin cá nhân.</p>{error && <p id={`review-error-${key}`} role="alert" className="review-error">{error}</p>}<div className="review-actions"><button className="button button-dark" disabled={busy}>{busy ? 'Đang gửi…' : 'Gửi đánh giá chờ duyệt'}</button><button className="button button-outline" type="button" disabled={busy} onClick={() => { setOpen(false); setError(''); }}>Hủy chỉnh sửa</button></div></form>}
  </article>;
}
export function OrderReviews({ orderId }: { orderId: string }) {
  const { user } = useSession();
  const cache = useQueryClient(), [message, setMessage] = useState('');
  const query = useQuery({ queryKey: ['reviews', 'order', user?.id, orderId], queryFn: () => getOrderReviews(orderId), refetchInterval: 30000, enabled: user?.roleCode === 'CUSTOMER' });
  return <section className="reviews-section" aria-labelledby="order-reviews-title"><h2 id="order-reviews-title">Đánh giá trải nghiệm</h2><p>Đánh giá món đã mua và dịch vụ sau khi hoàn tất đơn. Mỗi đối tượng được gửi một lần.</p><Link className="text-link" to="/tai-khoan/danh-gia">Đánh giá của tôi</Link>{query.isPending ? <p role="status">Đang tải đánh giá…</p> : query.isError ? <div role="alert"><p>{describeApiError(query.error).message}</p><button className="button button-outline" onClick={() => { void query.refetch(); }}>Tải lại đánh giá</button></div> : !query.data.eligible ? <p>Đơn chưa hoàn tất nên chưa thể đánh giá.</p> : <>{message && <p role="status" className="review-success">{message}</p>}<p className="review-help">Thời hạn sửa: {query.data.editWindowHours} giờ từ lần gửi đầu tiên.</p><div className="review-targets">{query.data.targets.map(target => <ReviewComposer key={`${target.orderItemId ?? 'service'}-${target.review?.version ?? 0}`} orderId={orderId} target={target} onSaved={async () => { setMessage('Đã lưu đánh giá chờ duyệt.'); await cache.invalidateQueries({ queryKey: ['reviews'] }); }} />)}</div></>}</section>;
}
export function PublishedReviews({ slug }: { slug?: string }) {
  const [page, setPage] = useState(1);
  const query = useQuery({ queryKey: ['reviews', 'published', slug ?? 'service', page], queryFn: () => getPublishedReviews(slug, page) });
  return <section className="reviews-section" aria-label={slug ? 'Đánh giá món ăn đã duyệt' : 'Đánh giá dịch vụ đã duyệt'}><h2>{slug ? 'Cảm nhận về món ăn' : 'Cảm nhận về dịch vụ'}</h2>{query.isPending ? <p role="status">Đang tải cảm nhận…</p> : query.isError ? <div role="alert"><p>{describeApiError(query.error).message}</p><button className="button button-outline" onClick={() => { void query.refetch(); }}>Thử lại cảm nhận</button></div> : <>{query.data.averageRating === null ? <p>Chưa có đánh giá đã duyệt.</p> : <p className="review-summary"><ReviewStars rating={query.data.averageRating} /> · {query.data.total} đánh giá đã duyệt</p>}<div className="review-public-list">{query.data.data.map(row => <article className="review-card" key={row.id}><div className="review-meta"><ReviewStars rating={row.rating} /><span>{row.reviewerName}</span></div><p className="review-comment">{row.comment}</p><time dateTime={row.createdAt}>{new Date(row.createdAt).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</time></article>)}</div>{query.data.total > query.data.pageSize && <nav className="review-actions" aria-label="Phân trang đánh giá công khai"><button className="button button-outline" disabled={page <= 1 || query.isFetching} onClick={() => setPage(v => v - 1)}>Trang trước</button><span>Trang {page}</span><button className="button button-outline" disabled={page * query.data.pageSize >= query.data.total || query.isFetching} onClick={() => setPage(v => v + 1)}>Trang sau</button></nav>}</>}</section>;
}
