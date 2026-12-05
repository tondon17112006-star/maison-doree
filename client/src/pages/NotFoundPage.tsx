import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePageTitle } from '../hooks/usePageTitle';

export function NotFoundPage() {
  usePageTitle('Không tìm thấy trang');
  return <div className="container not-found"><span className="eyebrow">MAISON DORÉE · 404</span><h1>Có lẽ bạn đang tìm<br /><em>một lối đi khác.</em></h1><p>Trang này không tồn tại hoặc đường dẫn đã thay đổi.</p><Link to="/" className="button button-dark">Về trang chủ <ArrowUpRight size={18} aria-hidden="true" /></Link></div>;
}
