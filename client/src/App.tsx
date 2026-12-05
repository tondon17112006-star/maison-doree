import { RestaurantConfigPage } from './pages/RestaurantConfigPage';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppLayout } from './layouts/AppLayout';
import { HomePage } from './pages/HomePage';
import { AboutPage } from './pages/AboutPage';
import { StaffInvitationPage, StaffManagementPage } from './pages/StaffPages';
import { StatusPage } from './pages/StatusPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { RegistrationPage } from './pages/RegistrationPage';
import { VerificationPage } from './pages/VerificationPage';
import { AccountPage, ForgotPasswordPage, LoginPage, ResetPasswordPage, RoleAreaPage } from './pages/SessionPages';
import { ProtectedRoute } from './components/ProtectedRoute';
import { SessionLifecycle } from './hooks/useSession';
import { MenuPage, MenuItemPage } from './pages/MenuPage';
import { AdminMenuPage } from './pages/AdminMenuPage';
import { BookingPage, ReservationListPage, ReservationDetailPage } from './pages/ReservationPages';
import { CartPage,CheckoutPage,OrderListPage,OrderDetailPage } from './pages/OrderPages';
import { CartLifecycle } from './services/cart';
import { CashPaymentPage } from './components/CashPanel';
import { AdminPromotionsPage } from './pages/AdminPromotionsPage';
import { ReviewManagementPage } from './pages/ReviewPages';
import { RevenuePage } from './pages/RevenuePage';

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="gioi-thieu" element={<AboutPage />} />
        <Route path="nhan-loi-moi" element={<StaffInvitationPage />} />
        <Route element={<ProtectedRoute roles={['ADMIN']} />}><Route path="quan-tri/nhan-su" element={<StaffManagementPage />} /></Route>
        <Route element={<ProtectedRoute roles={['ADMIN']} />}><Route path="quan-tri/cau-hinh" element={<RestaurantConfigPage />} /></Route>
        <Route path="he-thong" element={<StatusPage />} />
        <Route path="thuc-don" element={<MenuPage />} />
        <Route path="thuc-don/:slug" element={<MenuItemPage />} />
        <Route element={<ProtectedRoute roles={['CUSTOMER']} />}><Route path="tai-khoan/danh-gia" element={<ReviewManagementPage />} /></Route>
        <Route element={<ProtectedRoute roles={['ADMIN']} />}><Route path="quan-tri/danh-gia" element={<ReviewManagementPage admin />} /></Route>
        <Route element={<ProtectedRoute roles={['ADMIN']} />}><Route path="quan-tri/doanh-thu" element={<RevenuePage />} /></Route>
        <Route element={<ProtectedRoute roles={['CUSTOMER']} />}><Route path="gio-hang" element={<CartPage/>}/><Route path="dat-mon" element={<CheckoutPage/>}/><Route path="tai-khoan/don-hang" element={<OrderListPage/>}/><Route path="tai-khoan/don-hang/:id" element={<OrderDetailPage/>}/></Route>
        <Route element={<ProtectedRoute/>}><Route path="thanh-toan/:id" element={<CashPaymentPage/>}/></Route>
        <Route element={<ProtectedRoute roles={['STAFF','ADMIN']} />}><Route path="nhan-vien/don-hang" element={<OrderListPage staff/>}/><Route path="nhan-vien/don-hang/:id" element={<OrderDetailPage staff/>}/></Route>
        <Route element={<ProtectedRoute roles={['CUSTOMER']} />}><Route path="dat-ban" element={<BookingPage />} /><Route path="tai-khoan/dat-ban" element={<ReservationListPage />} /><Route path="tai-khoan/dat-ban/:id" element={<ReservationDetailPage />} /></Route>
        <Route element={<ProtectedRoute roles={['STAFF','ADMIN']} />}><Route path="nhan-vien/dat-ban" element={<ReservationListPage staff />} /><Route path="nhan-vien/dat-ban/:id" element={<ReservationDetailPage staff />} /></Route>
        <Route element={<ProtectedRoute roles={['ADMIN']} />}><Route path="quan-tri/thuc-don" element={<AdminMenuPage />} /></Route>
        <Route element={<ProtectedRoute roles={['ADMIN']} />}><Route path="quan-tri/khuyen-mai" element={<AdminPromotionsPage/>}/></Route>
        <Route path="dang-ky" element={<RegistrationPage />} />
        <Route path="xac-thuc" element={<VerificationPage />} />
        <Route path="dang-nhap" element={<LoginPage />} />
        <Route path="quen-mat-khau" element={<ForgotPasswordPage />} />
        <Route path="dat-lai-mat-khau" element={<ResetPasswordPage />} />
        <Route element={<ProtectedRoute />}><Route path="tai-khoan" element={<AccountPage />} /></Route>
        <Route element={<ProtectedRoute roles={['CUSTOMER']} />}><Route path="khach-hang" element={<RoleAreaPage area="customer" />} /></Route>
        <Route element={<ProtectedRoute roles={['STAFF', 'ADMIN']} />}><Route path="nhan-vien" element={<RoleAreaPage area="staff" />} /></Route>
        <Route element={<ProtectedRoute roles={['ADMIN']} />}><Route path="quan-tri" element={<RoleAreaPage area="admin" />} /></Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return <BrowserRouter><SessionLifecycle /><CartLifecycle/><AppRoutes /></BrowserRouter>;
}
