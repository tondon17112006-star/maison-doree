import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BrandLogo } from './BrandLogo';

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-main">
        <div><BrandLogo light /><p className="footer-description">Một cuộc gặp gỡ giữa hương vị,<br />sự tinh tế và những khoảnh khắc bên nhau.</p></div>
        <div className="footer-links"><span className="eyebrow">KHÁM PHÁ MAISON</span><Link to="/gioi-thieu">Câu chuyện của chúng tôi <ArrowUpRight size={15} aria-hidden="true" /></Link><Link to="/he-thong">Trạng thái kết nối <ArrowUpRight size={15} aria-hidden="true" /></Link></div>
      </div>
      <div className="container footer-bottom"><span>© {new Date().getFullYear()} Maison Dorée</span><span>ẨM THỰC Á–ÂU · TINH THẦN HIẾU KHÁCH</span></div>
    </footer>
  );
}
