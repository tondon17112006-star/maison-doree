import { useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Search, Utensils } from 'lucide-react';
import { describeApiError } from '../services/api';
import { formatVnd, getCategories, getMenu, getMenuItem, menuImageUrl } from '../services/catalog';
import { usePageTitle } from '../hooks/usePageTitle';
import { useSession } from '../hooks/useSession';
import { AddToCart } from '../components/AddToCart';
import { PublishedReviews } from '../components/ReviewComponents';
import { demoImageSources } from '../services/demo-images';
import { cuisineLabels, priceRange, readMenuFilters } from '../services/menu-filters';
import '../styles/menu.css';
import '../styles/menu-filters.css';

export function DishImage({ url, name }: { url?: string | null | undefined; name: string }) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const src = menuImageUrl(url);
  return <div className="menu-photo">{src && src !== failedSource ? <img src={src} srcSet={demoImageSources(src)} sizes="(max-width: 650px) calc(100vw - 40px), (max-width: 1000px) 46vw, 580px" width={1280} height={960} alt={name} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailedSource(src)} /> : <div className="menu-image-fallback" role="img" aria-label={`Ảnh ${name} chưa sẵn sàng`}><Utensils size={36} aria-hidden="true" /><span>Maison Dorée</span></div>}</div>;
}
export function MenuPage() {
  usePageTitle('Thực đơn');
  const [params, setParams] = useSearchParams();
  const { user } = useSession();
  const parsed = readMenuFilters(params), filters = parsed.filters;
  const q = params.get('q') ?? '', categorySlug = params.get('category') ?? '', sort = filters?.sort ?? 'featured', page = filters?.page ?? 1;
  const minPrice = params.get('minPrice') ?? '', maxPrice = params.get('maxPrice') ?? '';
  const [prices, setPrices] = useState({ minPrice, maxPrice }), [priceError, setPriceError] = useState('');
  const [search, setSearch] = useState(q);
  useEffect(() => { setSearch(q); }, [q]);
  useEffect(() => { setPrices({ minPrice, maxPrice }); setPriceError(''); }, [minPrice, maxPrice]);
  const categories = useQuery({ queryKey: ['catalog', 'categories'], queryFn: ({ signal }) => getCategories(signal) });
  const items = useQuery({ queryKey: ['catalog', 'menu', filters], queryFn: ({ signal }) => getMenu(filters!, signal), enabled: Boolean(filters) });
  const change = (key: string, value: string) => { const next = new URLSearchParams(params); if (value) next.set(key, value); else next.delete(key); if (key !== 'page') next.delete('page'); setParams(next); };
  const reset = () => { setSearch(''); setPrices({ minPrice: '', maxPrice: '' }); setPriceError(''); setParams({}); };
  const returnTo = `/thuc-don${params.size ? `?${params.toString()}` : ''}`;
  return <div className="menu-page container"><header className="menu-heading"><span className="eyebrow">THE MAISON TABLE</span><h1>Hương vị của <em>những cuộc gặp.</em></h1><p>Khám phá sự giao hòa Á–Âu, từ món khai vị tinh tế đến những dư vị ngọt ngào.</p>{user?.roleCode === 'ADMIN' && <Link className="text-link" to="/quan-tri/thuc-don">Quản lý thực đơn <ArrowRight size={16} aria-hidden="true" /></Link>}</header>
    <div className="menu-toolbar"><form role="search" onSubmit={e => { e.preventDefault(); change('q', search.trim()); }}><label className="sr-only" htmlFor="menu-search">Tìm tên món</label><input id="menu-search" type="search" maxLength={100} value={search} placeholder="Tìm món bạn yêu thích…" onChange={e => setSearch(e.target.value)} /><button className="button button-dark" type="submit"><Search size={16} aria-hidden="true" /> Tìm món</button></form><label>Danh mục<select aria-label="Danh mục" value={categorySlug} disabled={categories.isPending} onChange={e => change('category', e.target.value)}><option value="">Tất cả danh mục</option>{categories.data?.map(c => <option key={c.id} value={c.slug}>{c.name}</option>)}</select></label><label>Sắp xếp<select aria-label="Sắp xếp" value={sort} onChange={e => change('sort', e.target.value)}><option value="featured">Maison gợi ý</option><option value="name_asc">Tên A–Z</option><option value="price_asc">Giá tăng dần</option><option value="price_desc">Giá giảm dần</option></select></label></div>
    <section className="menu-filter-panel" aria-label="Bộ lọc nâng cao">
      <form className="menu-price-form" noValidate onSubmit={event => {
        event.preventDefault(); const values = { ...(prices.minPrice.trim() ? { minPrice: prices.minPrice.trim() } : {}), ...(prices.maxPrice.trim() ? { maxPrice: prices.maxPrice.trim() } : {}) }, result = priceRange.safeParse(values);
        if (!result.success) { setPriceError(result.error.issues[0]?.message ?? 'Khoảng giá không hợp lệ.'); return; }
        const next = new URLSearchParams(params); for (const key of ['minPrice', 'maxPrice'] as const) { if (result.data[key] !== undefined) next.set(key, result.data[key]); else next.delete(key); } next.delete('page'); setPriceError(''); setParams(next);
      }}><fieldset><legend>Khoảng giá (VND)</legend><div><label htmlFor="menu-min-price">Giá từ<input id="menu-min-price" inputMode="numeric" maxLength={18} value={prices.minPrice} onChange={e => setPrices({ ...prices, minPrice: e.target.value })} aria-invalid={Boolean(priceError)} aria-describedby={`menu-price-hint${priceError ? ' menu-price-error' : ''}`} /></label><label htmlFor="menu-max-price">Giá đến<input id="menu-max-price" inputMode="numeric" maxLength={18} value={prices.maxPrice} onChange={e => setPrices({ ...prices, maxPrice: e.target.value })} aria-invalid={Boolean(priceError)} aria-describedby={`menu-price-hint${priceError ? ' menu-price-error' : ''}`} /></label><button type="submit" className="button button-outline">Áp dụng giá</button></div></fieldset><p id="menu-price-hint">Nhập số nguyên không âm, không dấu phân cách. Có thể để trống một đầu.</p>{priceError && <p id="menu-price-error" className="field-error" role="alert">{priceError}</p>}</form>
      <label>Loại ẩm thực<select aria-label="Loại ẩm thực" value={params.get('cuisineType') ?? ''} onChange={e => change('cuisineType', e.target.value)}><option value="">Tất cả ẩm thực</option>{Object.entries(cuisineLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Tình trạng món<select aria-label="Tình trạng món" value={params.get('isAvailable') ?? ''} onChange={e => change('isAvailable', e.target.value)}><option value="">Tất cả tình trạng</option><option value="true">Còn phục vụ</option><option value="false">Tạm hết món</option></select></label>
      <button type="button" className="button button-outline menu-reset" disabled={!params.size && !search && !prices.minPrice && !prices.maxPrice && !priceError} onClick={reset}>Xóa toàn bộ bộ lọc</button>
    </section>
    {parsed.error && <div className="menu-notice" role="alert">{parsed.error}</div>}
    {categories.isError && <div className="menu-notice" role="alert">Chưa tải được danh mục. <button onClick={() => { void categories.refetch(); }}>Thử lại danh mục</button></div>}
    {!filters ? null : items.isPending ? <div className="menu-loading" role="status" aria-live="polite">Đang chuẩn bị thực đơn…</div> : items.isError ? <div className="menu-notice" role="alert"><p>{describeApiError(items.error).message}</p><button className="button button-outline" onClick={() => { void items.refetch(); }}>Thử tải lại</button></div> : <>
      <p className="menu-count" role="status">{items.data.meta.total} món trong thực đơn</p>
      {!items.data.data.length ? <div className="menu-empty"><Utensils size={35} aria-hidden="true" /><h2>Chưa tìm thấy món phù hợp.</h2><p>Thử nới khoảng giá, tình trạng hoặc chọn danh mục khác.</p><button className="button button-outline" onClick={reset}>Xóa bộ lọc</button></div> : <div className="menu-grid">{items.data.data.map(item => <article className="dish-card" key={item.id}><Link to={`/thuc-don/${item.slug}`} state={{ from: returnTo }} className="dish-image-link" aria-label={`Xem ${item.name}`}><DishImage key={item.imageUrl} url={item.imageUrl} name={item.name} /></Link><div className="dish-copy"><p className="dish-category">{item.category.name} {item.isFeatured && '· Maison gợi ý'}</p><h2><Link to={`/thuc-don/${item.slug}`} state={{ from: returnTo }}>{item.name}</Link></h2><p className="dish-description">{item.description}</p><div className="dish-bottom"><strong>{formatVnd(item.price)}</strong><span className={item.isAvailable ? 'dish-available' : 'dish-unavailable'}>{item.isAvailable ? 'Còn phục vụ' : 'Tạm hết món'}</span></div><AddToCart id={item.id} available={item.isAvailable}/><Link className="text-link" to={`/thuc-don/${item.slug}`} state={{ from: returnTo }}>Chi tiết món <ArrowRight size={14} aria-hidden="true" /></Link></div></article>)}</div>}
      <nav className="menu-pagination" aria-label="Phân trang thực đơn"><button className="button button-outline" disabled={page <= 1 || items.isFetching} onClick={() => change('page', String(page - 1))}>Trang trước</button><span>Trang {page} / {Math.max(1, items.data.meta.totalPages)}</span><button className="button button-outline" disabled={page >= items.data.meta.totalPages || items.isFetching} onClick={() => change('page', String(page + 1))}>Trang sau</button></nav>
    </>}
  </div>;
}
export function MenuItemPage() {
  const { slug = '' } = useParams(); const location = useLocation();
  const item = useQuery({ queryKey: ['catalog', 'detail', slug], queryFn: ({ signal }) => getMenuItem(slug, signal) });
  usePageTitle(item.data?.name ?? 'Chi tiết món');
  const previous: unknown = location.state && typeof location.state === 'object' && 'from' in location.state ? location.state.from : null;
  const back = typeof previous === 'string' && previous.startsWith('/thuc-don?') ? previous : '/thuc-don';
  return <div className="menu-page container"><Link className="auth-back" to={back}><ArrowLeft size={15} aria-hidden="true" /> Về thực đơn</Link>{item.isPending ? <p role="status">Đang tải món ăn…</p> : item.isError ? <section className="menu-empty" role="alert"><h1>Chưa thể hiển thị món ăn.</h1><p>{describeApiError(item.error).message}</p><button className="button button-outline" onClick={() => { void item.refetch(); }}>Thử lại</button></section> : <><article className="dish-detail"><div><DishImage key={item.data.imageUrl} url={item.data.imageUrl} name={item.data.name} /><div className="dish-gallery">{item.data.images.filter(i => i.url !== item.data.imageUrl).map(i => <DishImage key={i.id} url={i.url} name={i.altText ?? item.data.name} />)}</div></div><div className="dish-detail-copy"><span className="eyebrow">{item.data.category.name}</span><h1>{item.data.name}</h1><p className="dish-detail-price">{formatVnd(item.data.price)}</p><p className={item.data.isAvailable ? 'dish-available' : 'dish-unavailable'}>{item.data.isAvailable ? 'Còn phục vụ' : 'Tạm hết món'}</p><p>{item.data.description}</p>{item.data.ingredients && <section><h2>Thành phần</h2><p>{item.data.ingredients}</p></section>}{item.data.allergens && <section><h2>Thông tin dị ứng</h2><p>{item.data.allergens}</p></section>}{item.data.preparationMinutes != null && <p>Thời gian chuẩn bị tham khảo: {item.data.preparationMinutes} phút.</p>}<AddToCart id={item.data.id} available={item.data.isAvailable}/><p className="dish-note">Vui lòng thông báo cho nhân viên nếu bạn có yêu cầu về dị ứng hoặc chế độ ăn.</p></div></article><PublishedReviews key={item.data.slug} slug={item.data.slug}/></>}</div>;
}
