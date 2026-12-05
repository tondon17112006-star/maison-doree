import { Link } from 'react-router-dom';

export function BrandLogo({ light = false }: { light?: boolean }) {
  return (
    <Link className={`brand${light ? ' brand-light' : ''}`} to="/">
      <span className="brand-symbol" aria-hidden="true">M<span>D</span></span>
      <span className="brand-wordmark">Maison Dorée<small>RESTAURANT &amp; MOMENTS</small></span>
      <span className="sr-only"> — về trang chủ</span>
    </Link>
  );
}
