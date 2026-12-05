import { ArrowDown, ArrowUpRight, Flower2, HeartHandshake, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePageTitle } from '../hooks/usePageTitle';

export function HomePage() {
  usePageTitle('Ẩm thực Á–Âu');
  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <span className="eyebrow hero-eyebrow"><span />ẨM THỰC Á–ÂU · MAISON DORÉE</span>
            <h1>Dành chỗ cho<br />những khoảnh khắc<br /><em>đáng nhớ.</em></h1>
            <p>Hương vị Á–Âu trong một tinh thần đồng điệu.<br className="desktop-break" /> Tinh tế trong từng chi tiết, ấm áp trong mỗi cuộc gặp.</p>
            <Link className="button button-gold" to="/gioi-thieu">Câu chuyện Maison <ArrowUpRight size={18} aria-hidden="true" /></Link>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="art-frame"><div className="art-arch"><div className="art-medallion"><span className="medallion-top">MAISON DORÉE</span><span className="medallion-mark">M<span>D</span></span><span className="medallion-bottom">L’ART DE RECEVOIR</span></div><span className="art-spark">✧</span><div className="art-lines" /></div><span className="art-caption">THE ART OF SHARING A MOMENT</span></div>
          </div>
        </div>
        <div className="container hero-bottom"><a href="#tinh-than">Khám phá tinh thần Maison <ArrowDown size={15} aria-hidden="true" /></a><span>HƯƠNG VỊ GẶP GỠ CẢM XÚC</span></div>
      </section>
      <section className="spirit-section container" id="tinh-than">
        <div className="section-intro"><span className="eyebrow">TINH THẦN MAISON</span><h2>Một bàn ăn.<br /><em>Nhiều điều để sẻ chia.</em></h2><p>Maison Dorée được định hình bởi sự gặp gỡ: giữa hai nền ẩm thực, giữa nét thanh lịch và sự gần gũi, giữa món ăn và câu chuyện quanh bàn.</p></div>
        <div className="values-grid">
          <article><Flower2 size={28} strokeWidth={1.2} aria-hidden="true" /><span className="value-number">01</span><h3>Hài hòa Á–Âu</h3><p>Trân trọng bản sắc của mỗi nền ẩm thực trong một ngôn ngữ hương vị cởi mở.</p></article>
          <article><Sparkles size={28} strokeWidth={1.2} aria-hidden="true" /><span className="value-number">02</span><h3>Tinh tế vừa đủ</h3><p>Để từng chi tiết góp phần tạo nên cảm giác thoải mái và đáng trân trọng.</p></article>
          <article><HeartHandshake size={28} strokeWidth={1.2} aria-hidden="true" /><span className="value-number">03</span><h3>Ấm áp kết nối</h3><p>Vì điều ở lại sau bữa ăn còn là cuộc trò chuyện và thời gian dành cho nhau.</p></article>
        </div>
      </section>
      <section className="closing-note"><div className="container"><span className="eyebrow">MAISON — MỘT MÁI NHÀ</span><p>Những cuộc gặp đẹp<br />bắt đầu từ <em>sự đón chào.</em></p><Link className="text-link" to="/gioi-thieu">Tìm hiểu về Maison Dorée <ArrowUpRight size={17} aria-hidden="true" /></Link></div></section>
    </>
  );
}
