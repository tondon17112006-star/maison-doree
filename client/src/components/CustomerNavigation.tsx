import { useRef } from 'react';
import { CalendarDays, ChevronDown, ChevronRight, MessageSquare, ReceiptText, UserRound } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import '../styles/customer-navigation.css';

const customerLinks = [
  { to: '/tai-khoan/dat-ban', title: 'Đặt bàn của tôi', description: 'Xem lịch hẹn và quản lý những lần ghé Maison.', icon: CalendarDays },
  { to: '/tai-khoan/don-hang', title: 'Đơn hàng của tôi', description: 'Theo dõi món đã đặt và chi tiết từng đơn.', icon: ReceiptText },
  { to: '/tai-khoan/danh-gia', title: 'Đánh giá của tôi', description: 'Xem và chỉnh sửa cảm nhận sau trải nghiệm.', icon: MessageSquare },
  { to: '/tai-khoan', title: 'Thông tin tài khoản', description: 'Kiểm tra thông tin liên hệ và quản lý phiên.', icon: UserRound },
];

export function CustomerNavigation({ cards = false, onNavigate }: { cards?: boolean; onNavigate?: () => void }) {
  return <nav className={`customer-navigation${cards ? ' customer-navigation-cards' : ''}`} aria-label="Chức năng khách hàng">
    {customerLinks.map(({ to, title, description, icon: Icon }) => <Link key={to} to={to} onClick={onNavigate}>
      <Icon size={21} aria-hidden="true" /><span><strong>{title}</strong>{cards && <small>{description}</small>}</span><ChevronRight size={17} aria-hidden="true" />
    </Link>)}
  </nav>;
}

export function CustomerAccountMenu({ fullName, onNavigate }: { fullName: string; onNavigate: () => void }) {
  const panel = useRef<HTMLDetailsElement>(null);
  const close = () => { if (panel.current) panel.current.open = false; onNavigate(); };
  return <div className="customer-account-menu">
    <NavLink to="/tai-khoan" aria-label={`Tài khoản của ${fullName}`} onClick={close}>Tài khoản</NavLink>
    <details ref={panel} onKeyDown={event => {
      if (event.key === 'Escape' && panel.current?.open) {
        event.preventDefault(); event.stopPropagation(); panel.current.open = false;
        panel.current.querySelector('summary')?.focus();
      }
    }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}>
      <summary aria-label="Mở menu tài khoản"><ChevronDown size={17} aria-hidden="true" /></summary>
      <div className="customer-account-popover"><Link className="customer-overview-link" to="/khach-hang" onClick={close}>Khu vực khách hàng</Link><CustomerNavigation onNavigate={close} /></div>
    </details>
  </div>;
}
