# Tài khoản ADMIN / STAFF — local

Không tạo migration, không reset dữ liệu. API công khai chỉ đăng ký CUSTOMER; không có endpoint tạo/cấp ADMIN.

## Bootstrap ADMIN thật, chạy thủ công một lần

1. Đăng ký `nat2006117@gmail.com` tại `/dang-ky`, nhận Gmail OTP và xác minh tại `/xac-thuc`. Dùng mật khẩu riêng, không gửi qua chat.
2. Tại PowerShell trong thư mục dự án, chạy:

```powershell
npm run accounts:bootstrap-admin -- --apply --email nat2006117@gmail.com --confirm "MaisonDoreeDB:ADMIN:nat2006117@gmail.com"
```

Script chỉ chạy local development/test trên MaisonDoreeDB; cần CUSTOMER thật ACTIVE, có mật khẩu, emailVerifiedAt khớp OTP REGISTER đã dùng, audit xác minh email và outbox được SMTP tiếp nhận. Không dùng cờ xác minh tổng hợp hoặc chỉ Google OAuth. Chỉ cấp ADMIN thật đầu tiên, không sửa email/password; khóa SQL + audit `ACCOUNTS.BOOTSTRAP_ADMIN`, thu hồi phiên cũ. Chạy lại đúng tài khoản trả `ALREADY_APPLIED`, không cấp thêm quyền hoặc thêm audit. Không dùng bootstrap để khôi phục quyền khi đã có ADMIN thật.

## Mời STAFF thật

- Đăng xuất và đăng nhập lại bằng ADMIN trên; mở `/quan-tri/nhan-su` (hoặc Tài khoản → Khu vực quản trị → Quản lý nhân sự).
- Nhập mật khẩu ADMIN hiện tại trong giao diện. Email STAFF thực tế người dùng chọn là **`2400008459@nttu.edu.vn`**, đã nhận lời mời/xác minh/đặt mật khẩu lúc 20:56 ngày 30/11/2026; không cần mời lại tài khoản này. Gmail cũ `nguyenhoangduy06112006@gmail.com` chỉ còn lời mời hết hạn/chưa kích hoạt. Với nhân viên mới, nếu email đã tồn tại, API trả 409 và không ghi đè/chuyển quyền tự động. Tài khoản CUSTOMER đã xác minh email và có mật khẩu có thể được ADMIN chủ động cấp STAFF trong danh sách CUSTOMER, có lý do và audit.
- Nhân viên mở email lời mời → `/nhan-loi-moi`, nhập OTP và tự đặt mật khẩu. Lời mời 15 phút, tối đa 5 lần sai; gửi lại sau 60 giây, tối đa 3 lần/giờ, thu hồi mã cũ. Link/OTP chỉ có trong email/envelope mã hóa; token giữ trong bộ nhớ và xóa khỏi cả address bar/router state. Reload cần mở lại link email.
- UI chỉ báo QUEUED khi xếp hàng; SENT = SMTP tiếp nhận, không phải bằng chứng người dùng đã đọc/nhận. FAILED có retry giới hạn từ worker hiện có. Xác minh/đặt mật khẩu/consume OTP/audit cùng transaction; STAFF chưa xác minh không đăng nhập được.
- ADMIN xem/tìm/lọc/phân trang, sửa tên, khóa/mở trạng thái, cấp/thu hồi STAFF↔CUSTOMER. Mỗi thay đổi cần mật khẩu ADMIN, version và lý do; thu hồi sessions/grants/invites. Không sửa/cấp ADMIN hoặc tự sửa ADMIN qua UI này. Reauthentication và OTP có rate budgets SQL; HTTP/CSRF/RBAC cũng được kiểm tra.

## Demo và kiểm tra

`npm run accounts:verify-demo` chỉ sửa emailVerifiedAt cho đúng 2 ID/email ADMIN/STAFF demo gốc trong development, có audit; không đổi mật khẩu/trạng thái, không xác minh CUSTOMER. Đây là xác minh tổng hợp phục vụ development, không chứng minh sở hữu email. Production từ chối tất cả tài khoản isDemo.

Targeted: `npm run test:staff:db` (SQL thật, toàn bộ fixture rollback; provider giả chỉ trong test), `node scripts/test-staff-browser.mjs` (đọc danh sách thật qua demo ADMIN, không mời/tạo STAFF), Vitest `StaffPages.test.tsx`, `staff.security.test.ts`, `otp-outbox.test.ts`. Report: `artifacts/staff-management`. Kiểm thử gửi/nhận và setup hai Gmail thật là bước riêng do người dùng hoàn tất, không tính provider test là SMTP thật.
