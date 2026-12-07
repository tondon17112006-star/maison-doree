# Maison Dorée

Hệ thống đặt bàn và quản lý nhà hàng Á–Âu. Giao diện tiếng Việt, tiền tệ VND, múi giờ nghiệp vụ `Asia/Ho_Chi_Minh`.

Phạm vi hiện tại đến **PROMPT 15 — Restaurant Settings Admin**, nghiệm thu local ngày **05/12/2026**. Source React/Vite/TypeScript, Express/TypeScript và Prisma 7/SQL Server nằm trong `client/`, `server/`, `database/`, dùng npm workspaces tại root.

Đã có đăng ký/email OTP, đăng nhập/JWT/Google/RBAC, quản lý STAFF, thực đơn và bộ lọc, đặt bàn, giỏ/đặt món, CASH/khuyến mãi, đánh giá, doanh thu/Excel, Socket.IO và cấu hình nhà hàng ADMIN. Chi tiết nghiệm thu và giới hạn từng phần nằm trong [PROGRESS](docs/PROGRESS.md) và [TEST_REPORT](docs/TEST_REPORT.md). Riêng PROMPT 15 có 50 targeted tests/checks PASS và lint/typecheck/build PASS; không đồng nghĩa đã chạy lại toàn bộ suite.

VNPay/MoMo vẫn `BLOCKED_EXTERNAL_CREDENTIALS`; SMS/thiết bị thật `DEFERRED`. Chưa triển khai hosting. `.env`, dữ liệu SQL, uploads và artifacts kiểm thử local không thuộc source Git; chỉ `.env.example` được chia sẻ. Xem [kiểm tra trước khi publish](docs/SOURCE_PUBLISH_CHECK.md).

## Chạy trên Windows PowerShell

```powershell
Set-Location -LiteralPath 'C:\Users\MyPC\Documents\nhahangMaisonDoree'
npm install
npm run dev
```

Mở `http://localhost:5173`; trang `/he-thong` gọi API thật. Backend: `http://127.0.0.1:3000/api/v1/health`. Dừng bằng Ctrl+C. Liveness hoạt động khi chưa có `.env`; readiness chỉ thành công sau truy vấn SQL thật. Điền cấu hình từ `.env.example` theo SETUP_WINDOWS, không ghi đè `.env` hiện hữu.

Đăng ký tại `/dang-ky`, nhập OTP và theo dõi trạng thái tại `/xac-thuc`. API trả QUEUED sau khi lưu transaction; worker gửi sau. Thiếu cấu hình SMTP/SMS trả lỗi an toàn, không giả báo đã gửi hoặc đã xác thực. Xem hướng dẫn auth bên dưới để cấu hình kênh gửi thật.

```powershell
npm run lint
npm run typecheck
npm run build
npm run test
npm run db:validate
npm run db:generate
npm run db:check
npm run db:status
npm run db:verify
npm run test:db
npm run test:auth:db
```

Database hiện tại đã migrate và seed. Khi dựng môi trường development mới đã được xác nhận an toàn, dùng `npm run db:migrate`, chuẩn bị ba biến mật khẩu `SEED_*_PASSWORD` riêng trong `.env`, rồi `npm run db:seed`. Không tạo lại initial migration hoặc reset database đang có dữ liệu. Xem hướng dẫn migration và seed bên dưới trước khi thao tác.

Trong cửa sổ PowerShell thứ hai, khi `npm run dev` đang chạy:

```powershell
npm run check:smoke
npm run check:client-api
```

Hai smoke check xác minh HTTP và mã dịch vụ Axios thật; không thay cho kiểm tra hiển thị trên trình duyệt. Thêm `-- --require-db` để chúng trả exit lỗi khi readiness DB bị chặn. `npm run db:check` cũng trả lỗi khi chưa kết nối SQL Server, không dùng DB giả.

## Tài liệu

- [Đặc tả 13 chức năng và tiêu chí nghiệm thu](docs/MASTER_SPEC.md)
- [Kiến trúc và các quyết định kỹ thuật](docs/ARCHITECTURE.md)
- [Thiết kế SQL Server](docs/DATABASE_DESIGN.md)
- [ERD: 36 bảng và 50 foreign keys](database/ERD.md)
- [Quy trình migration an toàn](docs/DATABASE_MIGRATION_GUIDE.md)
- [Seed development và tài khoản demo](docs/SEED_DATA_GUIDE.md)
- [Hợp đồng API](docs/API_SPEC.md)
- [Lộ trình PROMPT 00–17 và phụ thuộc](docs/ROADMAP.md)
- [Tiến độ và các điểm đang bị chặn](docs/PROGRESS.md)
- [Kết quả kiểm tra thực tế](docs/TEST_REPORT.md)
- [Thiết lập Windows và dịch vụ ngoài](docs/SETUP_WINDOWS.md)
- [Thiết lập registration/OTP, SMTP và Twilio trên Windows](docs/AUTH_SETUP_WINDOWS.md)
- [SQL Server Cloud: migrations và seed demo an toàn](docs/CLOUD_SQLSERVER_DEPLOYMENT.md)
- [Chuẩn bị Render Free: commands, env và blockers trước deploy](docs/RENDER_DEPLOYMENT.md)

## Bằng chứng PROMPT 00

PROMPT 00 từng đạt 14 kiểm tra tài liệu. `scripts/Test-Prompt00.ps1` được giữ như công cụ lịch sử của giai đoạn chỉ có tài liệu; điều kiện “chưa có scaffold” không còn áp dụng cho source PROMPT 01 hiện tại. Dùng các lệnh npm phía trên cho nền tảng hiện tại. Thông tin bí mật để trong `.env` cục bộ, không ghi vào `.env.example` hoặc Git.
