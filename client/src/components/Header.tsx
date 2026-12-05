import { useEffect, useRef, useState } from 'react';
import { Menu, X, ArrowUpRight } from 'lucide-react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { BrandLogo } from './BrandLogo';
import { useSession } from '../hooks/useSession';
import { logout } from '../services/session';
import { describeApiError } from '../services/api';
import { useCart } from '../services/cart';
import { CustomerAccountMenu } from './CustomerNavigation';

export function Header() {
  const { user } = useSession();
  const cart=useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutFailure, setLogoutFailure] = useState<string | null>(null);
  const logoutBusy = useRef(false);
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const navigation = useRef<HTMLElement>(null);
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !open) return;
      const restoreFocus = navigation.current?.contains(document.activeElement);
      setOpen(false);
      if (restoreFocus) menuButton.current?.focus();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [open]);
  const exit = async () => {
    if (logoutBusy.current) return;
    logoutBusy.current = true; setLoggingOut(true); setLogoutFailure(null);
    try { await logout(); setOpen(false); navigate('/', { replace: true }); }
    catch (error) { setLogoutFailure(describeApiError(error).message); }
    finally { logoutBusy.current = false; setLoggingOut(false); }
  };

  return (
    <><header className="site-header">
      <div className="container header-inner">
        <BrandLogo />
        <button ref={menuButton} className="menu-toggle" type="button" aria-label={open ? 'Đóng điều hướng' : 'Mở điều hướng'} aria-expanded={open} aria-controls="dieu-huong" onClick={() => setOpen(!open)}>
          {open ? <X size={24} aria-hidden="true" /> : <Menu size={24} aria-hidden="true" />}
        </button>
        <nav ref={navigation} id="dieu-huong" className={`main-nav${open ? ' is-open' : ''}`} aria-label="Điều hướng chính">
          <NavLink to="/" end onClick={() => setOpen(false)}>Trang chủ</NavLink>
          <NavLink to="/gioi-thieu" onClick={() => setOpen(false)}>Câu chuyện Maison</NavLink>
          <NavLink to="/thuc-don" onClick={() => setOpen(false)}>Thực đơn</NavLink>
          <NavLink to={user && user.roleCode !== 'CUSTOMER' ? '/nhan-vien/dat-ban' : '/dat-ban'} onClick={() => setOpen(false)}>Đặt bàn</NavLink>
          <NavLink to={user&&user.roleCode!=='CUSTOMER'?'/nhan-vien/don-hang':'/gio-hang'} onClick={()=>setOpen(false)}>{user&&user.roleCode!=='CUSTOMER'?'Đơn hàng':`Giỏ (${cart.reduce((n,i)=>n+i.quantity,0)})`}</NavLink>
          {!user && <NavLink to="/dang-ky" onClick={() => setOpen(false)}>Đăng ký</NavLink>}
          {user ? <>
            {user.roleCode === 'CUSTOMER' ? <CustomerAccountMenu fullName={user.fullName} onNavigate={() => setOpen(false)} /> : <NavLink to="/tai-khoan" aria-label={`Tài khoản của ${user.fullName}`} onClick={() => setOpen(false)}>Tài khoản</NavLink>}
            <button className="header-logout" type="button" disabled={loggingOut} onClick={() => { void exit(); }}>{loggingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}</button>
          </> : <NavLink to="/dang-nhap" state={{ from: `${location.pathname}${location.search}${location.hash}` }} onClick={() => setOpen(false)}>Đăng nhập</NavLink>}
          <Link className="header-link" to="/gioi-thieu#tinh-than" onClick={() => setOpen(false)}>Tinh thần Á–Âu <ArrowUpRight size={16} aria-hidden="true" /></Link>
        </nav>
      </div>
    </header>{logoutFailure && <p className="header-auth-error" role="alert">{logoutFailure}</p>}</>
  );
}
