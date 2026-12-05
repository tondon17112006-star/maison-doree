# ROADMAP — Maison Dorée

Ngày lập: 11/11/2026; cập nhật 27/11/2026, múi giờ `Asia/Ho_Chi_Minh`. Kế hoạch gồm đúng 18 giai đoạn và giữ đủ 13 chức năng gốc. PROMPT 00–02 đã PASS trong phạm vi tương ứng. PROMPT 03 — CUSTOMER REGISTRATION & OTP VERIFICATION đã đạt code/logic gates (171 unit/contract + 24 auth SQL + 30 regression checks) và SMTP/email end-to-end: người dùng nhận email, nhập OTP trên React, SQL xác nhận emailVerifiedAt. Nghiệm thu toàn giai đoạn còn BLOCKED do SMS thiếu credential và visual QA chưa hoàn tất. PROMPT 04–17 vẫn `NOT_STARTED`; không tự chuyển giai đoạn.

## Các giai đoạn và cổng nghiệm thu

| Giai đoạn | Phạm vi và sản phẩm | Phụ thuộc trực tiếp | Kiểm tra bắt buộc trước PASS |
| --- | --- | --- | --- |
| PROMPT 00 | Khảo sát Windows/toolchain/SQL Server; 8 tài liệu; cấu hình mẫu; khởi tạo Git cục bộ | Không | Tệp đầy đủ, 13 FR, 18 giai đoạn, hợp đồng nhất quán, link hợp lệ, phân biệt kết quả thực với kế hoạch; không cần ứng dụng chạy ở giai đoạn tài liệu |
| PROMPT 01 | npm workspaces `client`, `server`; `database`, `docs`, `scripts` cùng root; React/Vite/TS/Tailwind; Express/TS ESM; Prisma 7.10.1 schema/config/singleton; lint, typecheck, build, Vitest và health/ready | 00 | Cài bằng lockfile; build/typecheck/lint/test; frontend gọi health thật; config sai bị từ chối; thiếu DB credential vẫn chạy liveness nhưng readiness 503; cần Prisma SELECT thật trên MaisonDoreeDB trước PASS, ghi rõ giới hạn browser QA |
| PROMPT 02 | Prisma 7 + adapter MSSQL; 36 model và migration SQL bổ sung CHECK/index/trigger; workflow migrate deploy trên DB development đã xác nhận; seed có nguồn/nhãn rõ, 5 API catalog; không tạo payment thành công | 01 | Generate/validate và migrate trên SQL Server thật; readiness query thật; FK/index/constraints; seed lặp không nhân bản, không xóa/reset password; adapter/CLI cùng DB; API thật và lỗi 503 được kiểm thử. Deploy không cần shadow; probe hiện tại dùng transaction rollback, môi trường shadow/test riêng được chuẩn bị khi workflow cần |
| PROMPT 03 | CUSTOMER REGISTRATION & OTP VERIFICATION: đăng ký email/SĐT, CUSTOMER-only, đồng ý điều khoản, hash mật khẩu; OTP một lần/5 phút; outbox mã hóa, SMTP/Twilio; UI đăng ký/xác thực | 02 | SQL persistence và chống duplicate race; OTP sai/hết hạn/replay/đồng thời, giới hạn thử/gửi lại/IP; không enumeration/nâng quyền; regression 90 kiểm tra nền tảng; SMTP/SMS thật kiểm tra riêng, thiếu credentials ghi BLOCKED; không tự thêm migration |
| PROMPT 04 | Login email/SĐT; Google OAuth; JWT/access và xoay refresh; logout/revoke; RBAC; brute-force; khôi phục mật khẩu | 03 | Login/refresh concurrent/replay; cookie/CSRF; phân quyền và owner access; OAuth state/PKCE/linking; Google thật và reset email thật; không PASS Google nếu chưa có credential |
| PROMPT 05 | Bộ nhận diện sang trọng; responsive shell; trang chủ/giới thiệu/liên hệ/thực đơn/danh mục/chi tiết; Query/Axios/Router | 02 | Menu và ảnh đọc API/SQL Server; loading/empty/error; nav có đích; keyboard; desktop/tablet/mobile; không liên hệ giả qua địa chỉ tự bịa |
| PROMPT 06 | Tìm theo tên, khoảng giá, danh mục/loại món; sắp xếp, phân trang, đồng bộ URL | 05 | Filter kết hợp và Unicode tiếng Việt; giá không hợp lệ; trang rỗng; backend giới hạn phân trang và allowlist sort; SQL thật |
| PROMPT 07 | Tìm bàn trống/đặt/hủy; chọn ngày/giờ/số khách/khu vực; khóa transaction chống trùng; thời gian UTC/VN | 04, 05 | Yêu cầu đồng thời cùng bàn chỉ một thành công; khoảng nửa mở; đủ sức chứa; rollback, retry, qua ngày; quyền chủ sở hữu |
| PROMPT 08 | Màn lễ tân xử lý booking, xếp/chuyển bàn, check-in/no-show; audit chuyển trạng thái | 07 | STAFF/ADMIN được phép, CUSTOMER bị từ chối; đổi bàn/giờ vẫn khóa chung; optimistic version; lịch lọc theo ngày VN; thao tác tại quầy có audit |
| PROMPT 09 | Giỏ món, đơn tại bàn/mang về/giao hàng; giá snapshot; server tính tiền; STAFF xử lý theo loại đơn | 04, 06, 07, 08 | SQL transaction; giá/số lượng giả bị từ chối; DINE_IN kiểm tra bàn và quyền; địa chỉ bắt buộc khi DELIVERY; idempotency; luồng trạng thái riêng |
| PROMPT 10 | ADMIN CRUD chương trình/mã; điều kiện thời gian/giá trị/giới hạn; giữ lượt, sử dụng và giải phóng mã | 09 | Tính tiền chính xác; hạn mức tổng/cá nhân trước concurrency; hết hạn; quote không giữ lượt; rollback và idempotency; giải phóng sau hủy/thất bại |
| PROMPT 11 | Tiền mặt/POS/chuyển khoản có xác nhận được audit; VNPay và MoMo sandbox thật; IPN/webhook, đối soát và hoàn tiền | 09, 10 | HMAC/chữ ký sai/số tiền sai bị từ chối; callback lặp/đảo thứ tự; browser return không quyết định paid; thanh toán và redeem atomic; giao dịch sandbox thật; refund có bằng chứng |
| PROMPT 12 | Lịch sử/tracking đơn và booking; Socket.IO rooms có authorization; outbox phát sau commit; reconnect/refetch | 08, 09, 11 | Người khác không join/read room; token hết hạn; mất kết nối vẫn đọc SQL qua REST; không phát sự kiện khi rollback; event lặp không làm sai UI |
| PROMPT 13 | Review món và dịch vụ sau trải nghiệm; chỉnh sửa có giới hạn, kiểm duyệt minh bạch | 09, 12 | Eligibility theo order/booking hoàn tất; một review/đối tượng; rating 1–5; XSS; owner check; moderation không sửa điểm để bóp méo thống kê |
| PROMPT 14 | ADMIN quản lý thực đơn/danh mục/giá/trạng thái và upload ảnh; cấu hình khu/bàn/chính sách và quản lý tài khoản/quyền hỗ trợ vận hành | 05, 09 | CUSTOMER/STAFF bị từ chối; kiểm MIME/magic bytes/kích thước/path; archive giữ lịch sử giá; optimistic version; đổi khu/bàn dùng booking lock; không loại ADMIN cuối; thay quyền thu hồi phiên |
| PROMPT 15 | Dashboard doanh thu, món bán chạy, ExcelJS; lọc ngày VN và audit export | 11, 14 | Đối chiếu SQL thanh toán/hoàn tiền; không đếm tiền hai lần do JOIN; chỉ paid; range ngày nửa mở UTC; XLSX đọc lại đúng và chống formula injection |
| PROMPT 16 | Tích hợp tất cả 13 FR; E2E, security/RBAC, concurrency SQL Server thật; accessibility, responsive, khả năng phục hồi | 03–15 | Bộ Vitest/Supertest và browser E2E thực sự chạy; không dùng mock thay nghiệm thu tích hợp; external callback thật; truy vết tiêu chí FR → evidence; không còn lỗi nghiêm trọng |
| PROMPT 17 | Đóng gói Windows, dựng mới từ tài liệu/lockfile/migrations; backup và diễn tập restore trên DB riêng; nghiệm thu, hướng dẫn vận hành/bàn giao | 16 | Clean setup SQL Server; kiểm tra từng vai trò; TLS/cookie/mail/provider; backup/restore được chứng minh không đụng DB người dùng; báo cáo giới hạn và bí mật không vào Git |

## Dependency map

```mermaid
flowchart TD
  P00["00 Khảo sát và tài liệu"] --> P01["01 Workspace"]
  P01 --> P02["02 SQL Server / Prisma 7"]
  P02 --> P03["03 Đăng ký, xác thực"]
  P03 --> P04["04 Đăng nhập, Google, RBAC"]
  P02 --> P05["05 UI và thực đơn"]
  P05 --> P06["06 Tìm kiếm"]
  P04 --> P07["07 Đặt bàn"]
  P05 --> P07
  P07 --> P08["08 Lễ tân"]
  P04 --> P09["09 Đặt món"]
  P06 --> P09
  P07 --> P09
  P08 --> P09
  P09 --> P10["10 Khuyến mãi"]
  P09 --> P11["11 Thanh toán"]
  P10 --> P11
  P08 --> P12["12 Tracking / Socket.IO"]
  P09 --> P12
  P11 --> P12
  P09 --> P13["13 Đánh giá"]
  P12 --> P13
  P05 --> P14["14 Quản lý menu / upload"]
  P09 --> P14
  P11 --> P15["15 Doanh thu / Excel"]
  P14 --> P15
  P04 --> P16["16 QA tích hợp toàn bộ 03–15"]
  P06 --> P16
  P08 --> P16
  P10 --> P16
  P12 --> P16
  P13 --> P16
  P15 --> P16
  P16 --> P17["17 Triển khai Windows / bàn giao"]
```

Sơ đồ liệt kê nhánh chính; bảng là nguồn chính xác cho tất cả phụ thuộc trực tiếp. Có thể làm nhánh UI 05–06 song song với 03–04 sau 02. PROMPT 14 được làm sau đơn hàng để kiểm chứng archive menu không phá snapshot lịch sử. Outbox SQL được tạo ở 02 và bắt đầu sử dụng ở 03; Socket.IO consumer hoàn thiện ở 12.

## Phụ thuộc bên ngoài và quản lý phạm vi

| Điều kiện | Cần trước | Khi chưa đáp ứng |
| --- | --- | --- |
| Node/Prisma 7 toolchain được khóa và chạy được | 01–02 | Toolchain gate BLOCKED; không tự thay Prisma 8 hay database khác |
| SQL Server development đúng đích, TCP/TLS và quyền DDL phù hợp; runtime ít quyền trước vận hành | 02 | Thiếu kết nối/quyền cần thiết thì SQL integration BLOCKED; không thay bằng SQLite/in-memory. Hiện migration/SQL API đã đạt; quyền db_owner development đã có sẵn, chưa tự thay quyền |
| Shadow/test DB chuyên dụng tách biệt khi workflow cần shadow hoặc kiểm thử phá hủy/cạnh tranh lớn | Workflow tương ứng ở 02–17 | Không dùng MaisonDoreeDB làm shadow. `migrate deploy` hiện tại không cần shadow; không tự tạo/reset DB khác |
| SMTP tài khoản thật và email nhận kiểm tra | 03 | Email registration/OTP đã PASS thực tế ngày 27/11; reset delivery thuộc PROMPT 04 chưa triển khai/kiểm thử. Khi thiếu cấu hình ở môi trường khác vẫn ghi BLOCKED. |
| Nhà cung cấp SMS và sender được cấp phép | 03 | Phone OTP delivery BLOCKED |
| Google Cloud OAuth app + redirect URI | 04 | Google login BLOCKED |
| Merchant sandbox VNPay/MoMo, secret, callback HTTPS/IPN tới được | 11 | Thanh toán online và nghiệm thu tích hợp liên quan BLOCKED; không sinh payment SUCCEEDED mẫu |
| Thông tin địa chỉ/liên hệ/giờ mở cửa/khu bàn/phí giao hàng/thuế nhà hàng | 02, 05, 07, 09 | Ghi giả định cấu hình, chưa nghiệm thu chính sách kinh doanh tới khi xác nhận |

Ở mỗi giai đoạn: ghi phạm vi, thay đổi, lệnh và exit code/test thực tế, bằng chứng SQL/API/UI, giới hạn và thao tác cần người dùng thực hiện vào [PROGRESS](PROGRESS.md) và [TEST_REPORT](TEST_REPORT.md). Chỉ PASS khi sản phẩm trong phạm vi chạy được và các kiểm tra liên quan đã đạt; với PROMPT 00 sản phẩm là tài liệu. Không đánh dấu cả dự án hoàn thành từ một giai đoạn tài liệu. Không cài dịch vụ/tạo DB/chạy migration trong PROMPT 00. Commit chỉ khi giai đoạn ổn định; không push GitHub.

## Bằng chứng PROMPT 02 đã hoàn thành

Ngày 26/11: migration duy nhất `202611260001_initial_restaurant_core` đã deploy; SQL thực có 36 bảng ứng dụng và `_prisma_migrations`, 50 FK, 88 CHECK, 9 filtered unique indexes và 9 trigger bảo vệ xóa lịch sử. Seed hai lần giữ 113 bản ghi trên 9 nhóm: 3 roles, 3 users, 6 categories, 30 món, 30 ảnh, 3 khu, 20 bàn, 7 giờ và 11 settings. Không có order/payment/review mẫu.

5 API catalog đọc SQL thật và readiness HTTP 200 đã được kiểm tra. `npm run test` đạt 60 tests, `npm run test:db` đạt 30 kiểm tra tích hợp; lint/typecheck/build đã đạt. Cảnh báo kích thước chunk frontend còn là việc tối ưu, browser visual QA và các luồng nghiệp vụ khác chưa được nghiệm thu. Bảng schema hỗ trợ PROMPT sau không làm các PROMPT đó tự chuyển sang PASS.
