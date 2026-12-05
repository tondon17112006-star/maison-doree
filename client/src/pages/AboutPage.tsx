import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePageTitle } from '../hooks/usePageTitle';
import { EditorialImage } from '../components/EditorialImage';
import { PublishedReviews } from '../components/ReviewComponents';
import '../styles/about.css';

export function AboutPage() {
  usePageTitle('Câu chuyện Maison');
  return <div className="container editorial-page maison-story">
    <Link to="/" className="back-link"><ArrowLeft size={16} aria-hidden="true" /> Trở về Maison</Link>
    <span className="eyebrow">CÂU CHUYỆN MAISON</span>
    <h1>Nơi hương vị<br /><em>gặp gỡ con người.</em></h1>
    <figure className="story-hero">
      <EditorialImage name="story-hero" hero alt="Không gian fine dining với bàn phủ khăn kem, gỗ nâu và ánh đèn vàng ấm — ảnh minh họa Maison Dorée" />
      <figcaption><span>MỘT MÁI NHÀ, NHIỀU CUỘC GẶP</span><span>Không gian & ẩm thực qua ảnh minh họa.</span></figcaption>
    </figure>
    <div className="editorial-grid" id="tinh-than">
      <p className="editorial-lead">Maison Dorée mang ý niệm về một mái nhà ấm áp, nơi tinh thần ẩm thực Á–Âu trở thành điểm khởi đầu cho những cuộc gặp gỡ.</p>
      <div><h2>Thanh lịch và gần gũi</h2><p>Nâu gỗ, sắc kem và những điểm chạm vàng đồng tạo nên ngôn ngữ của Maison: nhẹ nhàng, ấm áp và đầy chủ đích. Một tinh thần để tận hưởng từng khoảnh khắc bên bàn ăn.</p>
        <h2>Một hành trình đang được xây dựng</h2><p>Từ khám phá thực đơn đến hẹn một bàn ăn và lựa chọn món yêu thích, mỗi trải nghiệm trực tuyến là lời mời bắt đầu một cuộc gặp tại Maison.</p>
        <p>Thông tin địa chỉ, giờ mở cửa và liên hệ sẽ được công bố sau khi được nhà hàng xác nhận.</p>
        <Link to="/thuc-don" className="text-link">Khám phá thực đơn <ArrowUpRight size={17} aria-hidden="true" /></Link>
      </div>
    </div>
    <section className="story-moments" aria-labelledby="story-moments-title">
      <div className="story-section-heading"><span className="eyebrow">NHỮNG ĐIỂM CHẠM MAISON</span><h2 id="story-moments-title">Tinh tế trong từng <em>khoảnh khắc.</em></h2><p>Một bàn ăn ấm áp. Một hương vị hài hòa. Một chút chăm chút để cuộc gặp thêm trọn vẹn.</p></div>
      <div className="story-gallery">
        <figure><EditorialImage name="story-table" alt="Bàn ăn với khăn kem, ly thủy tinh và điểm chạm vàng đồng — ảnh minh họa" /><figcaption><span>01 / KHÔNG GIAN</span><h3>Ấm áp từ những điều nhỏ</h3><p>Thanh lịch, nhẹ nhàng và đầy chủ đích.</p></figcaption></figure>
        <figure><EditorialImage name="story-cuisine" alt="Sò điệp áp chảo với rau thơm trên đĩa gốm kem — ảnh minh họa ẩm thực Á–Âu" /><figcaption><span>02 / HƯƠNG VỊ</span><h3>Giao hòa tinh thần Á–Âu</h3><p>Những nguyên liệu quen, một cảm hứng mới.</p></figcaption></figure>
        <figure><EditorialImage name="story-craft" alt="Đôi tay đầu bếp hoàn thiện món ăn bằng rau thơm — ảnh minh họa" /><figcaption><span>03 / TRẢI NGHIỆM</span><h3>Chăm chút cho cuộc gặp</h3><p>Tận hưởng từng khoảnh khắc bên bàn ăn.</p></figcaption></figure>
      </div>
      <p className="story-image-note">Bộ ảnh minh họa tinh thần Maison Dorée; hình ảnh thực tế có thể khác.</p>
    </section>
    <PublishedReviews />
    <div className="story-invitation"><span className="eyebrow">HẸN GẶP TẠI MAISON</span><h2>Dành một bàn cho <em>cuộc gặp của bạn.</em></h2><Link to="/dat-ban" className="button button-dark">Khám phá & đặt bàn <ArrowUpRight size={17} aria-hidden="true" /></Link></div>
  </div>;
}
