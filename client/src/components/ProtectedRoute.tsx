import { Navigate, Outlet, Link, useLocation } from 'react-router-dom';
import { useSession } from '../hooks/useSession';
import type { SessionUser } from '../services/session';

export function ProtectedRoute({ roles }: { roles?: SessionUser['roleCode'][] }) {
  const session = useSession();
  const location = useLocation();
  if (session.loading) return <section className="auth-page container" role="status">Đang kiểm tra phiên đăng nhập…</section>;
  if (!session.user) return <Navigate to="/dang-nhap" replace state={{ from: `${location.pathname}${location.search}${location.hash}` }} />;
  if (roles && !roles.includes(session.user.roleCode)) return <section className="auth-page container"><h1>Không có quyền truy cập</h1><p role="alert">403 — Tài khoản của bạn không được phép sử dụng khu vực này.</p><Link to="/tai-khoan">Về tài khoản</Link></section>;
  return <Outlet />;
}
