# PROGRESS — Maison Dorée

Cập nhật: **09/12/2026** (`Asia/Ho_Chi_Minh`). **PROMPT_15 RESTAURANT SETTINGS ADMIN = FULL_PASS local**; giữ các phần đã PASS. VNPay/MoMo vẫn BLOCKED_EXTERNAL_CREDENTIALS, SMS/thiết bị thật DEFERRED. Không mở PROMPT 16. Quy tắc trạng thái:

- `NOT_STARTED`: chưa triển khai giai đoạn.
- `IN_PROGRESS`: đang làm, chưa vượt cổng kiểm tra.
- `PASS`: sản phẩm trong phạm vi đã có, chạy/kiểm tra phù hợp đã đạt và có bằng chứng. Ở PROMPT 00 sản phẩm là bộ tài liệu; PASS không có nghĩa ứng dụng đã chạy.
- `BLOCKED`: một điều kiện cần thiết đang thiếu, ghi rõ điều kiện và cách gỡ; không giả kết quả tích hợp.
- `NOT_RUN`: kiểm tra cụ thể chưa được chạy; không được tính là PASS. `BLOCKED_EXTERNAL_CREDENTIALS` và `BLOCKED_ENVIRONMENT` là lý do chi tiết của các cổng đang BLOCKED.

## Final staging source preparation — PASS, 09/12/2026

- Review toàn bộ diff và source mới: giữ allowlist 3 tài khoản verified/ACTIVE thật, chặn seed; bắt buộc HTTPS public `WEB_ORIGIN` trong production và từ chối STAGING thiếu demo flag. OTP verify/resend/reset, Google, lời mời STAFF (kể cả case/trailing slash) và upload chưa có storage đều khóa ở backend. Không có HTTP bootstrap ADMIN; STAFF update chỉ CUSTOMER/STAFF và vẫn cần ADMIN/CSRF/reauth/audit. Chính sách DEMO chỉ được dùng trong profile cloud STAGING đúng target/allowlist, không sửa giá trị SQL.
- **153 server + 8 React = 161 targeted tests PASS**, lint/typecheck/build PASS. Sửa regression lấy NODE_ENV trong guard để dùng cấu hình đã xác thực; giữ chặn demo/thiếu xác minh trong production. Source portability **82 files/352 imports, 0 issues**; Linux thực NOT_RUN_ENVIRONMENT. Giữ bằng chứng cloud password/RBAC/refresh/logout **33/33 PASS** từ lần trước, không chạy lại SQL/provider tests và không kết nối/sửa DB trong lượt push.
- Repo `tondon17112006-star/maison-doree` vẫn **PRIVATE**, branch `main`, trước push không divergence, 0 repository push hooks/0 deployment records. Secrets scan bắt buộc trên index trước commit; lịch sử có 4 false positives đã review (3 password trống, 1 fixture validation), không có secret thật. `.env*` private, hashes/tokens/backups/artifacts không đưa vào commit; thêm ignore encrypted backup. Bàn giao source qua commit trên main; SHA và remote equality được xác nhận trong báo cáo cuối. Không deploy/migrate/seed.
- Cấu hình và toàn bộ env: [STAGING_DEMO](STAGING_DEMO.md). Hosting còn cần origin/API URL thật và kiểm thử cookies/Socket.IO/TLS SQL từ Render; Mailjet/Google/SMS/VNPay/MoMo DEFERRED, upload mới khóa, bundle lớn/Free sleep là giới hạn còn lại. Các mục dưới giữ lịch sử trước lượt push này.

## STAGING demo — 3 tài khoản Local → Cloud PASS, 09/12/2026

- Chủ dự án đã chọn đúng 3 email trong file private ignored; chuyển **1 ADMIN + 1 STAFF + 1 CUSTOMER**, ACTIVE, `isDemo=false`, giữ hash bcrypt và verified timestamps. Có bằng chứng OTP consumed/outbox accepted hoặc Google creation thật từ local; không dùng xác minh giả của seed. Backup AES-256-GCM trước ghi, cloud UUID mới/roleCode FK đúng, một Serializable transaction + **3 audit**. Verify real SQL PASS, không trùng; local chỉ SELECT, `.env`/`.env.cloud`/schema/2 migrations giữ nguyên. Cloud trước import 0 Users; sau import **3 Users**, OTP/refresh/OAuth/orders/payments đều **0** trước login test. [Evidence](../artifacts/staging-demo/verify-report.json).
- **98 targeted tests PASS** (90 server/8 React), lint/typecheck/build PASS; **23 compiled production API + SQL read-only checks PASS**, readiness 200. Flags STAGING bắt buộc allowlist đúng 3 ID và tài khoản không phải seed, giữ verified/ACTIVE/JWT/CSRF/RBAC. Tắt register/resend/reset/invitation/mail/Google/SMS/online payments; giữ OTP/provider source và Gmail local. 20 policy rows DEMO không sửa; chỉ profile STAGING được dùng, production thường vẫn từ chối. Upload file mới tạm khóa vì chưa có storage bền vững. [Hướng dẫn](STAGING_DEMO.md).
- **Password login ADMIN/STAFF/CUSTOMER = PASS**: chủ dự án nhập mật khẩu ẩn qua PowerShell, **33/33 compiled API + SQL cloud checks PASS** lúc 11:47 ngày 09/12. Cả ba giữ mật khẩu cũ, đúng RBAC, refresh rotation và logout/revocation. Đối chiếu SQL chỉ đọc: mỗi role có 1 LOGIN thành công, 1 audit LOGIN/1 LOGOUT, 2 token tạo mới và 0 phiên còn hoạt động; Orders/Payments/OTP vẫn 0. [Login report](../artifacts/staging-demo/login-report.json), [SQL evidence](../artifacts/staging-demo/login-sql-evidence.json). Không truy cập SQL local, protected files giữ nguyên; không chạy lại tests đã PASS.
- `.env.render` private đã có cloud DB credential và ID allowlist, JWT staging đã thay mới; không thay key local. `render.yaml`/examples và Vercel SPA config đã chuẩn bị. Hosting **NOT_DEPLOYED**, còn `WEB_ORIGIN`, `VITE_API_URL` host thật, browser cookies/refresh/realtime qua Internet. Mailjet chuyển **DEFERRED cho demo**, kết quả provider blocked bên dưới giữ làm lịch sử. Chưa push/commit/deploy.

## Mailjet HTTPS OTP — CODE PASS / REAL_SEND BLOCKED_PROVIDER_ACCOUNT, 09/12/2026

- Thêm provider Mailjet v3.1 qua HTTPS, dùng lại template đăng ký/reset/mời STAFF và outbox; giữ TTL/rate limit/JWT/RBAC, Gmail SMTP local không đổi. Timeout 20 giây, bounded response, safe errors, receipt đúng recipient mới SENT; retry/lease và provider campaign dedupe theo outboxId. [Hướng dẫn](MAILJET_SETUP.md), [Render config](RENDER_DEPLOYMENT.md), `.env.render.example` và `render.yaml` đã cập nhật, secrets chỉ ở file ignored.
- **55/55 targeted tests PASS/0 FAIL** (25 Mailjet + 21 outbox + 9 Auth service), lint/typecheck/build:render PASS. Integration dùng HTTP/in-memory DB fixtures, không tuyên bố SQL integration mới. Compiled production API kiểm SQL cloud chỉ đọc: readiness **200**, 37 bảng counts/settings/history giữ nguyên; không workers, migrations hoặc seed.
- Mailjet auth GET/sender Active **PASS**, đủ 3 biến Mailjet. User cho phép đúng 1 email tới sender; lượt gửi thật **bị từ chối**, không có acceptance hoặc Inbox evidence, không gửi lại. Sandbox không phát thư xác nhận **HTTP 401 / mj-0001: account temporarily blocked, contact support**. Cần user liên hệ Mailjet mở lại quyền gửi rồi cho phép kiểm tra mới. [Probe](../artifacts/mailjet/probe-report.json), [Sandbox](../artifacts/mailjet/sandbox-report.json).
- Render vẫn **BLOCKED**: Mailjet account, 20 DEMO policies, upload storage, origin/OAuth/cloud onboarding. `.env.render` còn thiếu `WEB_ORIGIN`, `DB_USER`, `DB_PASSWORD` (không tự copy secret từ cloud/local); Google tắt đến khi có cấu hình cloud. Không đổi SQL local/cloud, `.env` hoặc migration; chưa commit/push/deploy.

## Render Free backend — CODE_PREPARATION PASS / DEPLOYMENT BLOCKED, 07/12/2026

Ghi nhận lịch sử; blocker email được thay thế bằng kết quả Mailjet 09/12 ở trên.

- Chuẩn bị `render.yaml` (Free/main/repo root/auto deploy off), `build:render` generate + tsc server, `start:render` compiled Node; không migrate/seed trong startup. Production dùng PORT/0.0.0.0, không load .env local, proxy hops giới hạn; refresh/CSRF cookies có Secure+None, OAuth binding giữ Lax, default development Lax không đổi. [Commands, env và thao tác](RENDER_DEPLOYMENT.md); `.env.render.example` public, `.env.render` ignored chứa 5 khóa độc lập mới, không in/commit secrets.
- **47 targeted config/JWT/Google regression tests PASS**, lint/typecheck/build:render PASS. Source portability 79 files/332 relative imports, 0 case/Windows-runtime issues; Linux thực NOT_RUN_ENVIRONMENT (không Docker/WSL). Compiled production app nối SQL cloud chỉ đọc: health/ready **200**, CORS exact/credentials, origin xấu **403**, admin chưa login **401**, cookie secure; không start workers. 37 bảng counts/settings/history và protected files trước/sau không đổi. [Evidence](../artifacts/render/readonly-report.json).
- **Dừng trước deploy:** user chưa có email HTTPS provider/domain; source SMTP local không dùng được qua Render Free ports 25/465/587. 20 policy keys booking/order/delivery vẫn DEMO, không được tự duyệt; upload disk local không bền trên Free. Origin Vercel/callback Google, account bootstrap cloud và browser cross-site login còn chờ cấu hình/nghiệm thu. Socket/outbox/polling giữ nguyên; workers không chạy liên tục khi Free sleep. Không sửa DB, Auth/JWT/OTP/RBAC/Orders nghiệp vụ, không deploy Render/Vercel.

## SQL Server Cloud — CLOUD_DATABASE_DEPLOYMENT PASS, 05/12/2026

- Đích riêng `sql8010.site4now.net` / `db_ad1e64_maisondoreedb`; `.env.cloud` ignored, không đọc/ghi `.env` hay kết nối SQL local. Thêm cloud config/CLI với preflight, pinned checksums, Prisma migrate deploy và seed không tài khoản/giao dịch. [Quy trình](CLOUD_SQLSERVER_DEPLOYMENT.md).
- ELOGIN đã giải quyết sau khi người dùng quote password. Preflight SQL mới PASS: đúng DB, SQL Server `16.0.4145.4`, TCP/SQL login, mandatory TLS/certificate validation, đủ quyền và **0 bảng** trước deploy. Prisma validate/migrate deploy/status PASS: **2 migrations**, **37 bảng = 36 ứng dụng + history**, không pending/failed, checksum giữ nguyên. 106 safeguards nằm sẵn trong migration đầu; không chạy `constraints.sql` riêng. [Report](../artifacts/cloud-sql/migrate-report.json).
- Seed/verify **PASS**: hai lượt đều **126 rows** (3 roles, 6 categories, 30 món/30 ảnh, 3 khu vực, 20 bàn, 7 giờ, 27 settings); toàn bộ rows/timestamps không đổi sau lượt 2. **50 FK NoAction/trusted/enabled, 88 CHECK, 9 filtered unique indexes, 9 triggers**; Users/OTP/token/OAuth/outbox/Orders/Payments/Refunds/Reviews và các bảng ngoài seed đều 0. Readiness **HTTP 200**, health router hiện có nối SQL cloud trong harness local, chưa phải API hosting. [Seed + SQL evidence](../artifacts/cloud-sql/seed-report.json).
- `.env`, schema/constraints/migrations/root Prisma config local giữ nguyên, không kết nối SQL local; secrets chỉ trong `.env.cloud` ignored. 14 safeguards + targeted TypeScript/lint PASS ở lượt chuẩn bị, không chạy lại suite cũ. Chưa push các file cloud mới; chưa Render/Vercel. Policies vẫn DEMO, phải duyệt/cấu hình trước production và thiết lập tài khoản cloud mới, không copy tài khoản local.

## PROMPT 15 — Restaurant Settings Admin, FULL_PASS local, 05/12/2026

- `/quan-tri/cau-hinh`, liên kết từ khu vực ADMIN: khu vực thêm/sửa/ẩn/kích hoạt; bàn thêm/sửa khu vực/sức chứa/trạng thái; 7 thứ có giờ qua đêm; ngày nghỉ riêng toàn nhà hàng/khu vực; 9 chính sách `booking.*` hiện có. Chỉ lưu khi ADMIN nhập lý do và xác nhận, không tự áp dụng defaults. Ngày nghỉ đã bắt đầu chỉ xem; mã bàn có lịch sử không đổi. STAFF được đọc `GET /api/v1/restaurant-config`, CUSTOMER không được đọc; toàn bộ writes ADMIN + CSRF/rate limit + kiểm lại role SQL.
- Serializable transaction dùng đúng thứ tự khóa `reservation:write` → `order:write`, revision SHA-256 toàn cấu hình + version khu vực/bàn, audit nguyên tử. Chặn đổi bàn/ẩn khu vực có booking/đơn đang mở, thu hẹp giờ/ngày nghỉ trùng cam kết và chính sách chặt hơn gây ảnh hưởng. Đơn tại bàn chưa kết thúc cũng chặn ngày nghỉ trong phạm vi. Booking/Availability đọc cùng bảng, dùng chung predicate giờ hoạt động; snapshot thời gian/buffer/hold của booking cũ không đổi. Không sửa nghiệp vụ Auth/Orders/CASH/Reviews/Revenue/Socket.IO, không migration mới.
- **15 server + 9 React tests + 15 SQL/API + 11 browser checks PASS, 0 FAIL cuối**; lint/typecheck/build PASS. [SQL/browser report](../artifacts/prompt15/config-report.json), [browser evidence](../artifacts/prompt15/browser-evidence.json), PNG 375/768/1440px, không overflow/axe/contrast/runtime lỗi trong vùng cấu hình; đã xem ảnh mobile. Fixture chạy SQL thật trong rollback transaction, không mock business response; dữ liệu cấu hình, bookings/links, orders và migration history so sánh giữ nguyên, không còn QA15 users.
- SQL thực sau nghiệm thu vẫn **3 khu vực, 20 bàn, 7 khung tuần, 0 ngày nghỉ**, 2 migrations không đổi; chính sách development giữ 120 phút, đệm 0/15, giữ chỗ 15, đặt trước 60 phút–30 ngày, hạn đổi/hủy 120 phút, tối đa 20 khách, idempotency 48 giờ. SQL tests chứng minh cấu hình mới ảnh hưởng Availability và giữ cam kết CONFIRMED, hai SPID không vượt coordinator, stale write bị từ chối và audit lỗi rollback toàn bộ.
- Manual tài khoản/thiết bị thật **NOT_RUN**, không chặn cổng local có browser/SQL thật: ADMIN → Cấu hình nhà hàng → chọn mục → kiểm tra giá trị → lý do/xác nhận → lưu; đối chiếu trang đặt bàn. 409 yêu cầu tải lại/giải quyết booking hoặc đơn liên quan, không ép ghi đè. Bundle JS 1076.91 kB/gzip 303.04 kB còn technical debt; [build log](../artifacts/prompt15/build.log). Không chạy suite PROMPT cũ; dừng sau PROMPT 15.

## PROMPT 14 — Realtime Socket.IO, FULL_PASS local, 03/12/2026

- Express HTTP server + Socket.IO `/api/v1/socket.io`; JWT từ memory auth handshake, Origin allowlist, server-derived user/role rooms, typed order/booking subscription kiểm SQL owner/role. Kiểm lại session trước mỗi packet/gửi event, heartbeat thu hồi phiên và timer JWT hết hạn. UI thông báo tiếng Việt, refetch API theo eventId/version, reconnect đồng bộ cache; giữ nguyên polling 15 giây. [Giao thức/vận hành](REALTIME.md).
- Consumer chỉ đọc outbox ORDER_CHANGED/RESERVATION_CHANGED/PAYMENT_CHANGED sau COMMIT, lease SQL + READPAST, fence/retry tối đa 10 và dead-letter giữ hàng. OTP không bị consumer này nhận. Payload chỉ ID/type/status/version; delivery là hint at-least-once, client bỏ trùng/cũ và HTTP là nguồn trạng thái. Orders/Reservations/CASH nghiệp vụ không sửa, không migration mới.
- **15 server + 15 client ordering + 8 React + 10 SQL/socket + 11 browser checks PASS/0 FAIL cuối**. Hai context CUSTOMER/STAFF có WebSocket native thật, 5/7 event nhận, tạo mới/STAFF đổi trạng thái đơn và đặt bàn cập nhật dưới 5 giây không reload, khớp SQL. Mất socket polling vẫn cập nhật; reconnect bù version bỏ lỡ. [Report](../artifacts/prompt14/realtime-report.json), [browser evidence](../artifacts/prompt14/browser-evidence.json), 3 PNG 375/768/1440px, 0 runtime/overflow/axe/contrast lỗi trong phạm vi kiểm tra.
- Test COMMIT cần giữ QA rows: đơn/đặt bàn đã CANCELLED, CASH chưa thu/CANCELLED, QA users SUSPENDED + phiên thu hồi, immutable history/audit giữ marker QA14; không có thu tiền giả. Fixture rollback không phát event; originals Orders/Reservations/Payments và migration history giữ nguyên. QA envelopes thử lỗi được archive rõ `QA14_TEST_ARCHIVED`, không đồng nghĩa gửi SMTP; pending QA cuối = 0.
- Lint/typecheck/build PASS, audit dependency 0 vulnerabilities (ws override 8.23.1); bundle 1047.17 kB/gzip 296.23 kB còn warning. Nghiệm thu một API process/local; đa instance cần adapter/fanout riêng. Manual tài khoản thật/thiết bị thật NOT_RUN. Không chạy suite cũ, không reset DB, không đổi Reviews/Revenue/Auth logic; dừng sau PROMPT 14.

## PROMPT 13 — Advanced Menu Filters, FULL_PASS local, 03/12/2026

- `/thuc-don` có min/max giá VND, 4 loại ẩm thực, còn/hết món; kết hợp search/danh mục/sort/page, xóa toàn bộ và giữ URL/reload/back. Giá giữ chuỗi nguyên 18 chữ số, query key chứa mọi filter và Axios AbortSignal tránh kết quả cũ; loading/empty/error/retry, responsive/keyboard. Tái sử dụng `GET /api/v1/menu-items`, không endpoint mới; backend chỉ sửa guard validation để giá sai không ném BigInt ngoài Zod.
- **18 server + 21 frontend + 24 SQL/API + 12 browser checks PASS/0 FAIL cuối**. [Report](../artifacts/prompt13/filters-report.json), PNG 375/768/1440px với 0 overflow/axe/contrast/runtime issues trong vùng kiểm tra. SQL thật kiểm từng lọc/kết hợp/giá 0 và 18 chữ số, count/page/sort, hidden/deleted và sold-out; đối chiếu độc lập trên 30 món thật có 1 kết quả khớp bộ lọc giá 199000/EUROPEAN/mon-au/còn món. Fixture đều rollback, menu/category/images và migration history giữ nguyên.
- Lint/typecheck/build PASS; bundle 995.03 kB/gzip 280.08 kB còn warning. Không chạy suite cũ, không reset/schema/migration/dependency mới hoặc đổi Auth/Orders/Payments/Reviews/Revenue. Thử `/thuc-don?minPrice=100000&maxPrice=300000&cuisineType=ASIAN&isAvailable=true&sort=price_asc`, reload rồi đổi/xóa lọc; hết món có thể trống theo dữ liệu hiện tại. Manual tài khoản/thiết bị thật NOT_RUN. Dừng sau PROMPT 13.

## PROMPT 12 — Revenue Dashboard & Excel, FULL_PASS local, 03/12/2026

- ADMIN `/quan-tri/doanh-thu`, link trong `/quan-tri`; API `GET /api/v1/admin/revenue` và `/export`. Lọc ngày/tháng/khoảng ≤366 ngày theo Asia/Ho_Chi_Minh, cards/biểu đồ/bảng/phân trang/TOP món, XLSX hai sheet tổng hợp/chi tiết, audit VIEW/EXPORT và RBAC kiểm lại SQL. [Chính sách/cách thử](REVENUE.md).
- **16 server/XLSX + 12 React + 13 SQL/HTTP + 11 browser checks PASS/0 FAIL cuối**. Dashboard và file tải từ React khớp SQL thật, PNG 375/768/1440px không overflow/axe/contrast/runtime errors trong vùng kiểm tra. Mọi payment/refund fixture rollback; Orders/Items/Payments/Refunds và hai migration cũ giữ nguyên. [SQL/browser report](../artifacts/prompt12/revenue-report.json).
- Đối chiếu 2026 bằng truy vấn độc lập: thu/thuần **776.000đ**, hoàn **0đ**, 1 đơn/1 payment; mã `MD-O-20261130-EE224E18FE` xuất hiện đúng 1 lần. Đây là kết quả dữ liệu hiện tại, không hardcode tổng; Refunds thật đang 0 hàng. Refund logic chỉ kiểm bằng fixture SQL rollback, không tạo nghiệp vụ hoàn tiền thật. [XLSX SQL thực](../artifacts/prompt12/revenue-2026.xlsx).
- Lint/typecheck/build PASS; bundle 989.29 kB/gzip 278.77 kB còn warning. ExcelJS 4.4.0 + overrides dependency audit 0 vulnerabilities; không đổi Prisma 7.10.1. Không có artifact-tool/Excel/LibreOffice: XLSX được đọc lại bằng ExcelJS, kiểm số/kiểu/format/no-formula và xem HTML preview từng sheet; native Excel/thiết bị thật/manual account acceptance = NOT_RUN. Không reset/migration mới, không sửa Orders/Payments/Reviews nghiệp vụ, không chạy suite cũ, dừng sau PROMPT 12.

## CUSTOMER navigation — PASS frontend, 01/12/2026

- `/khach-hang` có 4 liên kết đặt bàn/đơn hàng/đánh giá/tài khoản, dùng route đã có; trang tài khoản và menu desktop/mobile có lối vào review. Chi tiết đơn COMPLETED có nút viết/sửa/xem theo quyền owner và trạng thái review từ API hiện có, chuyển đến form cũ. Menu hỗ trợ Escape/focus, layout thu gọn trên tablet/mobile.
- **16 navigation + 12 review + 2 Header tests PASS; frontend typecheck/build PASS**. Không đổi API/SQL/Auth/Orders/Reviews business logic, không thêm route hay migration, không chạy suite cũ hoặc SQL tests. Bundle 970.27 kB còn warning; browser visual mới NOT_RUN (lượt này chỉ component tests). Dừng sau sửa điều hướng, không PROMPT 12.

## PROMPT 11 — Reviews, FULL_PASS local, 01/12/2026

- CUSTOMER đánh giá món đã mua/dịch vụ từ đơn COMPLETED của mình tại `/tai-khoan/don-hang/:id`; lịch sử `/tai-khoan/danh-gia`. Một đánh giá/đối tượng, 1–5 sao, văn bản 5–2000 ký tự; mặc định PENDING. Sửa trong 168 giờ (`REVIEW_EDIT_WINDOW_HOURS`, 1–720 giờ), sửa phải duyệt lại. ADMIN `/quan-tri/danh-gia` lọc/duyệt/từ chối/ẩn, bắt buộc lý do khi từ chối/ẩn; không sửa điểm/nội dung khách. Công khai tại `/thuc-don/:slug` và `/gioi-thieu`, chỉ PUBLISHED được tính điểm trung bình, không lộ liên hệ khách.
- **20 server + 12 React tests; 19 SQL/HTTP + 17 browser checks PASS, 0 FAIL cuối**. React/Axios → Express → Prisma/SQL Server thật; khóa SQL transaction, filtered unique indexes và version ngăn tạo/sửa/duyệt trùng. Có RBAC/owner/CSRF, audit before/after, rate limit và render text an toàn. [Report](../artifacts/prompt11/reviews-report.json); 9 PNG tại 375/768/1440px, không overflow/axe/contrast/runtime lỗi trong phạm vi kiểm tra.
- Migration bổ sung `202612010001_review_moderation` chỉ thay CHECK/default để hỗ trợ PENDING/REJECTED; không đổi/xóa hàng dữ liệu, không sửa migration cũ. Hai migration đã áp dụng, không pending/failed. [Đối chiếu bảo toàn](../artifacts/prompt11/review-migration-result.json). Tất cả fixture rollback; Reviews/Orders/Payments gốc và checksum/history cũ không đổi, không giữ review giả công khai.
- Lint/typecheck/build PASS; bundle 964.02 kB/gzip 273.33 kB còn technical debt. Chỉ chạy tests mới; không đổi nghiệp vụ Auth/Orders/Payment/Promotions. File chính: `modules/reviews/*`, `ReviewComponents.tsx`, `ReviewPages.tsx`, `services/reviews.ts`, `styles/reviews.css`, tích hợp trang đơn/món/Câu chuyện, App/link ADMIN, migration và scripts QA. **Kiểm thử thủ công bằng tài khoản thật: NOT_RUN**; không thay thế bằng chứng tự động bằng xác nhận người dùng. Cách thử: chủ đơn COMPLETED gửi → ADMIN duyệt → xem điểm/nội dung công khai. Số PROMPT 11 hiện theo yêu cầu mới; review trong ROADMAP cũ nằm ở PROMPT 13.

## Nghiệm thu người dùng TAKEAWAY → CASH → hoàn tất — PASS local, 30/11/2026

- Đối chiếu **chỉ SELECT** đơn thật trong local do người dùng kiểm thử `MD-O-20261130-EE224E18FE`: TAKEAWAY, 4 snapshot món cộng đúng **776.000đ**, không giảm giá/thuế/phí; Order **COMPLETED**, PAID tính từ đúng **1 CASH SUCCEEDED 776.000đ** và không refund. Không suy ra giao nhận tiền vật lý độc lập từ SQL.
- Người thu là STAFF thật `2400008459@nttu.edu.vn`: **1 evidence**, **1 CASH_COLLECTED event/audit**, 5 history + 5 ORDER.CHANGE audit khớp PENDING→CONFIRMED→PREPARING→READY→COMPLETED. Thứ tự SQL: thu **21:31:04**, READY **21:31:16**, hoàn tất **21:31:17** (VN). Không phát hiện thu trùng; 1 idempotency confirm COMPLETED/200 gắn cùng payment, TTL 48h; unique indexes đang bật. Review code transaction/locks/version/amount/idempotency phù hợp bằng chứng 27 CASH checks đã PASS trước đó, không phát lại request thu tiền.
- **9 đối chiếu dữ liệu chỉ đọc PASS**, không đổi DB/source nghiệp vụ, không chạy lại suite. [Bằng chứng](../artifacts/acceptance/takeaway-cash-20261130-EE224E18FE.json). Nghiệm thu local cho luồng này; trạng thái VNPay/MoMo BLOCKED và các phạm vi khác giữ nguyên.

## STAFF management & real accounts — PASS local + real email setup, 30/11/2026

- Đã hoàn thiện `/quan-tri/nhan-su`, `/nhan-loi-moi`, API ADMIN list/invite/resend/update và public accept lời mời có capability+OTP. STAFF-only creation, ADMIN password reauthentication/CSRF/RBAC/version/audit, khóa/mở và cấp/thu hồi CUSTOMER↔STAFF, thu hồi phiên. OTP + outbox mã hóa hiện có (LINK_CONTACT), không migration, không sửa OTP/Google business flow.
- Bootstrap ADMIN là CLI **chạy thủ công**; chỉ CUSTOMER thật đã có bằng chứng Gmail OTP + SMTP acceptance, chỉ ADMIN thật đầu tiên; không public API nâng ADMIN. SQL xác nhận `nat2006117@gmail.com`: **ADMIN ACTIVE, email verified, có password, 1 bootstrap audit**. Người dùng xác nhận đổi email STAFF sang **`2400008459@nttu.edu.vn`**: ADMIN này đã mời, SMTP tiếp nhận **20:53:24 ngày 30/11** (VN), OTP consume/emailVerifiedAt khớp **20:56:19**, có password và audit INVITATION_ACCEPTED, **STAFF ACTIVE**. Thiết lập hai tài khoản thật **PASS**. Gmail STAFF cũ `nguyenhoangduy06112006@gmail.com` vẫn chưa xác minh/chưa password, lời mời hết hạn; không đổi/xóa tài khoản này. [Thao tác](STAFF_MANAGEMENT.md).
- **40 unit/component + 24 SQL/HTTP + 9 browser checks PASS/0 FAIL cuối**, 6 PNG 375/768/1440px. SQL fixtures rollback; provider giả không phải SMTP thật. Lint/typecheck/build PASS. Sửa fragment mời trên cùng tab để không còn token trong router/login-return. Hai demo ADMIN/STAFF gốc được xác minh tổng hợp bằng script development có audit; production chặn demo, không bỏ xác thực chung.
- Đối chiếu lúc **21:00** thấy dev frontend/API đã dừng; đã chạy lại `npm run dev`. Frontend/readiness HTTP 200; probe public accept với JSON rỗng trả 400 VALIDATION_ERROR đúng, không cần đăng nhập và không đổi tài khoản. Chênh lệch trạng thái xác minh ban đầu đã giải quyết sau khi người dùng chỉ rõ email STAFF thực tế; không phát hiện lỗi code mới, không chạy lại suites. Chưa kiểm chứng đăng nhập thật của STAFF sau setup; không tuyên bố PASS bước đó thay người dùng.

## UI polish trước hosting — PASS local, 30/11/2026

- Thực đơn có 30 ảnh minh họa riêng đúng món, ưu tiên URL từ SQL, `srcSet` 640/1280px, lazy loading và fallback khi thiếu/lỗi; giữ tìm kiếm/lọc/sắp xếp/phân trang/chi tiết/thêm giỏ. `/gioi-thieu` thêm 1 hero + 3 ảnh phụ, bố cục responsive, chỉnh typography và 2 điểm tương phản. [Ảnh + nguồn/prompt imagegen](../client/public/images/demo-images/README.md).
- 34 ảnh concept do **built-in imagegen** tạo, 68 WebP tổng 5.33 MB, lớn nhất 156,980 bytes; không phải ảnh chụp thực tế. SQL chỉ nâng cấp 30 demo placeholder gốc và primary image tương ứng, có backup/audit/khóa/version; lần hai cập nhật **0**. Giá và các trường nghiệp vụ Menu, số bản ghi ảnh, migration history/checksum không đổi. Không reset/xóa dữ liệu hay sửa migration.
- **19 targeted React tests + 23 browser checks PASS/0 FAIL cuối**, 9 PNG Menu/chi tiết/Câu chuyện tại **375/768/1440px**; 0 overflow/axe/contrast/runtime lỗi trong vùng nội dung kiểm tra. Readiness 200; 30 URL/primary images đối chiếu API SQL thật. Lint/typecheck/build PASS; bundle **921.80 kB/gzip 263.42 kB** còn technical debt. [Browser report](../artifacts/ui-polish/browser-report.json).
- File: `MenuPage.tsx`, `AboutPage.tsx`, `EditorialImage.tsx`, `services/demo-images.ts`, `styles/menu.css`, `styles/about.css`, 2 UI test files, `database/seed.ts`, 3 scripts ảnh/QA và assets/manifest. Backend nghiệp vụ/Auth/OTP/Reservation/Orders không đổi; không chạy lại suite cũ, không deploy hay bắt đầu giai đoạn tiếp theo. Trạng thái external integration trước đó giữ nguyên.

## PROMPT 08 — CASH first & Promotions, 30/11/2026

- Checkout CASH tạo intent PENDING cùng order/items trong SQL transaction, Order vẫn UNPAID. Chỉ STAFF/ADMIN xác nhận đã thực thu đúng amount SQL, có version/idempotency, người thu/thời gian/evidence/audit/outbox; CUSTOMER bị chặn. Chống thu trùng, giữ chính xác VND 18 chữ số, rollback khi lỗi, không tự hoàn tất order hoặc giả thanh toán. UI paid order không đề nghị hủy trực tiếp.
- Sau CASH PASS đã hoàn thiện ADMIN CRUD/archive khuyến mãi, hiệu lực/cap/min/category/quota tổng/mỗi khách, version và snapshot cũ. CUSTOMER áp code thật ở checkout; CASH thu thành công redeem một lần, hủy/expiry chưa thu cancel intent và release một lần. Mọi writer dùng chung giao thức SQL locks của Orders/Reservations.
- **25 unit/component + 27 CASH + 23 promotion checks PASS, 0 FAIL cuối**; integration 32 SQL + 18 browser, 10 PNG 375/768/1440px, 0 axe/contrast/overflow/runtime lỗi. Hai SPID kiểm Cash lock contention (receipt rollback), hai kết nối tranh coupon cuối chỉ một pending order. Lint/typecheck/build PASS; readiness/frontend HTTP 200; bundle 914.50 kB còn warning. Không chạy suite cũ. [CASH report](../artifacts/prompt08/cash-report.json), [promotion report](../artifacts/prompt08/promotion-report.json).
- Mọi receipt SUCCEEDED tổng hợp chỉ tồn tại trong rollback tests; không commit thu tiền giả. Fixture commit chỉ còn UNPAID/CANCELLED, users/promo archive mềm, immutable history giữ QA8; original financial data/settings và migration checksum không đổi. VNPay/MoMo tắt/thiếu sandbox; adapter online chỉ chuẩn bị, chưa mount/chưa nghiệm thu. [API/cách dùng/giới hạn](CASH_PROMOTIONS.md). **Không chuyển PROMPT 09.**

## PROMPT 07 — Cart & Food Ordering, 30/11/2026

- Đã triển khai giỏ theo tài khoản (ID/quantity/note, không giá/token), Menu add, checkout DINE_IN/TAKEAWAY/DELIVERY, quote chống đổi giá trước xác nhận, snapshot giá/món/địa chỉ, history/detail/cancel owner-only và STAFF/ADMIN search/fulfillment state machine. Orders/items/promo quota/idempotency/history/audit/outbox cùng SQL transaction, khóa theo giao thức Reservation; chặn kết thúc lượt khi còn đơn mở. Không giả thanh toán: UNPAID, COMPLETED cần bằng chứng thu đủ tiền.
- **39 unit/component + 22 SQL + 16 browser checks PASS, 0 FAIL cuối**. Hai SQL connections/SPIDs độc lập kiểm idempotency HTTP và tranh quota cuối. Browser kiểm đủ 3 hình thức, 9 PNG 375/768/1440px, 0 axe/contrast/overflow/runtime lỗi; đã sửa xuống dòng tiền mobile. Lint/typecheck/build PASS, bundle 888.56 kB là technical debt. Không chạy lại suite PROMPT 01–06.
- **Đã gỡ BLOCKED_CONFIGURATION:** sau xác nhận của người dùng, chạy `configure-order-development.ts --user-approved`, thêm 10 keys còn thiếu và giữ phí giao hàng 0đ hiện có; `check:order-config` PASS đủ 11 keys. **10/10 checks bổ sung PASS** với chính các khóa `order.*` đã lưu (không namespace override): options/giỏ/quote/create đủ 3 hình thức, thuế/phí 0đ, UNPAID, retry không trùng, history/detail và rollback toàn bộ fixture; backend readiness/frontend HTTP 200. Guard demo policy trong production vẫn hoạt động. [Bằng chứng](../artifacts/prompt07/policy-acceptance.json), [hướng dẫn](FOOD_ORDERS.md). Lint/typecheck script mới PASS; giữ bằng chứng unit/browser/build đã PASS, không chạy lại suite cũ.
- Test policy được lưu trong **namespace QA7 riêng tại SQL thật**, không thay chính sách vận hành. Main fixtures rollback; concurrency fixtures cancel/revoke/soft archive, giữ immutable history/outbox, xóa đúng settings fixture; original orders/menu/settings và migration checksum không đổi. Payment SQL fixture chỉ kiểm guard, không chứng minh thu tiền/provider. [Report](../artifacts/prompt07/sql-report.json). Không triển khai PROMPT 08.

## PROMPT 06 — Reservation System, 30/11/2026

- Đã hoàn thiện chọn ngày/giờ/khách/khu vực, bàn trống SQL thật, mã đặt bàn, lịch sử/chi tiết/đổi/hủy của chủ tài khoản; STAFF/ADMIN tìm kiếm, đặt PHONE/WALK_IN, xác nhận/từ chối/nhận bàn/hoàn tất/vắng mặt và chuyển bàn. Có validation, CSRF, RBAC, version và loading/error/empty states.
- SERIALIZABLE + SQL application locks dùng chung cho mọi mutation/expiry; kiểm sức chứa, giờ mở cửa/đóng cửa đặc biệt, buffer/cross-midnight. Worker hủy giữ chỗ PENDING hết hạn có history/audit/outbox; không bỏ qua hold chỉ bằng thời gian. Idempotency 48 giờ, retry không tạo trùng. Đã lưu 6 chính sách development theo xác nhận người dùng, giữ nguyên 3 chính sách booking sẵn có; production cần chính sách thật.
- **26 unit/component + 26 SQL checks + 15 browser checks PASS, 0 FAIL cuối**; hai SQL sessions độc lập kiểm create/idempotency/đổi lịch/cancel-confirm đồng thời. 375/768/1440px: 9 screenshots, 0 axe/contrast/overflow/runtime lỗi. Lint/typecheck/build PASS; readiness HTTP 200. Đã sửa mất trường lý do khi đổi version sau reschedule; fixture cleanup dùng SUSPENDED hợp lệ.
- Main fixtures rollback; concurrency fixtures QA6 được hủy, thu hồi phiên và archive mềm, giữ immutable history, không xóa dữ liệu thật. Original rows không đổi, vẫn 3 khu vực/20 bàn hoạt động, migration cũ giữ nguyên. [Report](../artifacts/prompt06/sql-report.json), [hợp đồng/API/chạy test](RESERVATIONS.md). Warning bundle 852.76 kB; chưa nghiệm thu production/load/thiết bị thật hoặc gửi thông báo reservation. **Không triển khai PROMPT 07.**

## PROMPT 05 — Menu & Search, 29/11/2026

- `/thuc-don`, `/thuc-don/:slug`: đọc SQL thật, ảnh/giá VND chính xác, search/category/sort/pagination/loading/empty/error. `/quan-tri/thuc-don`: ADMIN CRUD món/danh mục/ảnh/giá/còn-hết; CUSTOMER/STAFF bị backend chặn. Xóa món/danh mục là lưu trữ mềm, có version chống ghi đè và audit.
- Upload JPEG/PNG tối đa 5 MB/8 MP; kiểm MIME/nội dung/CRC/kích thước, mã hóa lại PNG và bỏ metadata, tên file UUID, SQL QUARANTINED→READY, không nhận URL/file name từ client. Bộ giải mã JavaScript chạy được dưới Windows Application Control; không đổi chính sách bảo mật. Cookie CSRF mở phạm vi `/api/v1` cho quản trị và xóa cookie CSRF legacy; refresh cookie vẫn `/api/v1/auth`, không đổi OTP/JWT/RBAC.
- **47 targeted unit/contract + 18 SQL checks + 10 browser checks PASS, 0 FAIL cuối**. Browser kiểm thực đơn/detail/admin tại 375/768/1440px, axe/contrast/overflow và CRUD/upload/search qua API/SQL thật. Lint/typecheck/build PASS, frontend/catalog/readiness live HTTP 200; catalog gốc vẫn 30 món. Test writes/files rollback/cleanup riêng, không đụng dữ liệu thật; không chạy lại suite PROMPT 03–04.
- Schema đủ, không migration. Đã xử lý rounding DECIMAL của driver bằng string/SQL CAST, nhãn tiếng Việt, duplicate React keys sau sửa ảnh và phạm vi CSRF. [Bằng chứng](../artifacts/prompt05/sql-report.json), [TEST_REPORT](TEST_REPORT.md). Bundle 822.90 kB là technical debt; file ảnh immutable chưa tham chiếu được giữ lại để xử lý retention sau. **Không triển khai PROMPT 06.**

## Final acceptance PROMPT 04 — 29/11/2026

- **FULL_PASS:** login email/SĐT và kiểm tra xác minh; JWT/refresh hash/rotation/reuse/logout; reset OTP/grant/revoke; Google PKCE/state/nonce/liên kết an toàn; RBAC API/React và UX điều hướng/giữ phiên/Header. Đối chiếu bằng chứng theo từng tiêu chí tại [TEST_REPORT](TEST_REPORT.md).
- Google OAuth/link/login và nhận Gmail reset thật: **PASS theo xác nhận trực tiếp của người dùng trong yêu cầu nghiệm thu**. Đặt mật khẩu mới/thu hồi phiên được chứng minh bởi SQL/browser tests đã lưu; không ghi thành thao tác thủ công thật chưa được người dùng mô tả.
- Giữ các kết quả đã PASS: 44 SQL, 24 auth regression, 25 browser checks; 9 SQL UX và 47 targeted checks điều hướng cuối, cùng lint/typecheck/build/readiness. Các bộ có phần trùng nhau, không cộng thành tổng mới. Không chạy lại trong lượt chốt.
- Ngoại lệ: SMS Twilio/thiết bị thật **DEFERRED theo phạm vi đã thống nhất**; warning bundle 782.46 kB là technical debt. HTTPS production, kiểm tải/HTTP concurrency nhiều process chưa được nghiệm thu; FULL_PASS này không phải release production. **PROMPT 05 NOT_STARTED**.

Các mục bên dưới giữ lịch sử/bằng chứng của từng lượt; trạng thái thiếu credential/NOT_RUN cũ của Google và nhận Gmail reset được thay thế bởi xác nhận nghiệm thu ở trên.

## Sửa điều hướng Google OAuth — 29/11/2026

- Bỏ nhánh callback ép `/tai-khoan?google=linked`; cả login/link thành công đều về luồng hoàn tất frontend rồi `/` hoặc đích nghiệp vụ nội bộ hợp lệ. `/tai-khoan` trong return URL/state cũ bị bỏ qua; nút Tài khoản chủ động vẫn hoạt động.
- **47 targeted tests PASS/0 FAIL** (42 client, 5 callback HTTP); lint các file sửa, typecheck/build PASS. Kiểm cả cookie refresh được cấp/giữ nguyên và chặn redirect ngoài. Không đổi OAuth verification/JWT/refresh/RBAC/SQL, không chạy toàn suite hay Google thật.

## FIX AUTH UX PROMPT 04 — 29/11/2026

- Login email/Google về `/` hoặc URL nội bộ trước đó (giữ query/hash); có chặn open redirect và lưu đường dẫn quay lại Google tối đa 10 phút, không lưu token.
- Login/refresh/me trả `googleLinked` và `hasPassword` từ SQL. Trang tài khoản kiểm tra lại `/me`, ẩn form khi đã liên kết, không tin riêng `?google=linked`; chỉ mở nhập mật khẩu sau thao tác chủ động. Header có trạng thái tài khoản, đăng xuất/loading/error và về trang chủ.
- **41 client + 23 backend targeted tests, 9 SQL checks PASS, 0 FAIL**; lint/typecheck/build PASS, frontend/readiness live HTTP 200. SQL fixture rollback, dữ liệu/tài khoản/migration hiện hữu giữ nguyên; tạo CUSTOMER Google mới và email collision an toàn được kiểm bằng provider logic fixture, không giả Google thật PASS. Không chạy toàn bộ Playwright. Bundle còn warning 782.45 kB. [TEST_REPORT](TEST_REPORT.md).

## PROMPT 04 — Authentication & RBAC (kết quả trước lượt sửa UX)

- API login/CSRF/refresh/logout/logout-all/me, guards CUSTOMER/STAFF/ADMIN; JWT HS256 15 phút, opaque refresh cookie HttpOnly/SameSite, SQL chỉ giữ HMAC, rotation/reuse revoke family, absolute lifetime 30 ngày. Mỗi protected request đọc trạng thái/quyền/phiên từ SQL; Origin + CSRF bắt buộc cho POST mới.
- Quên mật khẩu qua OTP email, grant 5 phút dùng một lần, 5 lần thử, cooldown 60 giây/3 yêu cầu mỗi giờ; reset hash bcrypt và revoke mọi phiên trong transaction. Tái sử dụng outbox/worker; template reset riêng, không đổi template đăng ký.
- React có `/dang-nhap`, `/quen-mat-khau`, `/dat-lai-mat-khau`, `/tai-khoan`, `/khach-hang`, `/nhan-vien`, `/quan-tri`; token chỉ ở memory, tự refresh/single-flight/Web Locks và logout. Google Code + PKCE/state/nonce, JWT Google RS256/JWKS; email trùng không tự liên kết, link cần mật khẩu và phiên còn hiệu lực.
- **153 targeted unit/contract, 44 SQL checks, 24 auth regression, 25 browser checks PASS; 0 FAIL cuối.** Lint/typecheck/build PASS; SELECT 1 và readiness live HTTP 200. Các writes test rollback; Users vẫn 4, RefreshTokens 0 sau test; history vẫn 1 migration thành công. Không lặp 236 visual checks hoặc gửi lại Gmail đăng ký.
- Google thật BLOCKED: thiếu GOOGLE_ENABLED, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET. GOOGLE_CALLBACK_URL hiện đã có; điền client riêng trong `.env`, bật flag và đăng ký callback chính xác `http://localhost:3000/api/v1/auth/google/callback`, restart API rồi kiểm tra Google trên React. Không gửi secret qua chat. Reset SMTP dùng transport đã PASS; riêng nhận email reset thật NOT_RUN, browser reset dùng provider test được kiểm soát.
- File thay đổi chính: `server/src/modules/session/*`, `server/src/app.ts`, phần purpose/template trong messaging; `client/src/services/session*`, `hooks/useSession.ts`, `pages/SessionPages.tsx`, `components/ProtectedRoute.tsx`, Header/App/auth.css; hai scripts `test-session-*`, manifests/lockfile và `.env.example`. Hai khóa phiên mới được tạo riêng trong `.env` development bị ignore, không in giá trị. [TEST_REPORT](TEST_REPORT.md) có bằng chứng và lệnh. Bundle 778.19 kB là technical debt. Chưa triển khai PROMPT 05.

## Chốt PROMPT 03 trước quyết định DEFERRED — 29/11/2026 (lịch sử)

- Visual Chrome cục bộ đã gỡ `BLOCKED_ENVIRONMENT`: 236 PASS/0 FAIL, 39 ảnh; hash source khớp. Sửa contrast, focus menu, accessible name logo và font tiếng Việt trong UI; không đổi luồng OTP/SMTP.
- Targeted tests 24/24 PASS; lint/typecheck/build exit 0. Giữ bằng chứng unit/SQL đã PASS; bundle 752.12 kB là technical debt, không phải lỗi build.
- SMS thiếu SMS_ENABLED, SMS_PROVIDER, SMS_ACCOUNT_SID, SMS_AUTH_TOKEN, SMS_FROM. Người dùng tự cấu hình `.env` theo [hướng dẫn Twilio](AUTH_SETUP_WINDOWS.md#4-twilio-sms-thật), restart API/worker rồi nhận/nhập OTP thật trên React; không gửi secret qua chat.
- [TEST_REPORT](TEST_REPORT.md) có ảnh/report và trạng thái từng cổng. [Checklist thủ công](VISUAL_QA_CHECKLIST.md) giữ NOT_RUN cho phần chưa có bằng chứng. Chưa đủ điều kiện FULL_PASS; không triển khai PROMPT 04.

## Trạng thái 18 giai đoạn

| Giai đoạn | Trạng thái | Sản phẩm / bằng chứng / điều kiện |
| --- | --- | --- |
| PROMPT 00 | PASS | Đủ 8 tài liệu; đã duyệt chéo và chạy Test-Prompt00.ps1: 14 PASS, 0 FAIL, exit 0. SQL khảo sát read-only qua TCP thành công. Không phải PASS của ứng dụng. |
| PROMPT 01 | PASS | Nền tảng theo cổng ROADMAP đạt: lint/typecheck/build và 34 tests PASS; Prisma SELECT 1 thật trên MaisonDoreeDB bằng maison_doree_dev; readiness backend đang chạy và bản build đều HTTP 200; frontend Axios/strict smoke PASS. Giới hạn visual QA giữ riêng, không tuyên bố UI hay 13 nghiệp vụ đã nghiệm thu. |
| PROMPT 02 | PASS | 36 bảng ứng dụng + history; một migration đã deploy, checksum/status đúng; seed lặp giữ nguyên dữ liệu; SQL constraints và 5 API thật đạt; 60 unit tests + 30 integration checks PASS, lint/typecheck/build PASS. Deploy không dùng shadow; SQL probes development luôn rollback. |
| PROMPT 03 | PASS | Phạm vi được người dùng chấp nhận: email OTP/SQL và 236 visual tự động PASS. SMS/thiết bị thật DEFERRED theo yêu cầu giao PROMPT 04; không tuyên bố FULL_PASS của các phần deferred. Không thêm migration. |
| PROMPT 04 | PASS | FULL_PASS trong phạm vi Authentication & RBAC local: logic/SQL/browser/UX/quality gates đã PASS, Google OAuth/link/login và nhận Gmail reset thật được người dùng xác nhận ngày 29/11. Ngoại lệ deferred/production ghi tại final acceptance; không triển khai PROMPT 05. |
| PROMPT 05 | PASS | Menu/search/detail + ADMIN CRUD/upload trên SQL thật; 47 unit/contract, 18 SQL, 10 browser checks PASS; responsive 375/768/1440, lint/typecheck/build đạt. Không migration. |
| PROMPT 06 | PASS local | Phạm vi mới theo người dùng: Reservation System. React/API/SQL, concurrency, hold expiry, idempotency, CUSTOMER ownership và STAFF/ADMIN quản lý đã kiểm thử; không mở giai đoạn tiếp theo. |
| PROMPT 07 | PASS local | Cart & Food Ordering: code/logic/SQL/browser PASS; cấu hình development được người dùng chấp nhận và 10 checks checkout theo policy SQL thật PASS. Không nghiệm thu production/thanh toán ngoài phạm vi. |
| PROMPT 08 | PASS local / BLOCKED online | Theo phạm vi CASH-first mới: CASH và khuyến mãi PASS local; VNPay/MoMo BLOCKED_EXTERNAL_CREDENTIALS. Không FULL_PASS toàn bộ online. Nghiệp vụ lễ tân cũ ngoài phần đã có ở PROMPT 06 chưa mở rộng. |
| PROMPT 09 | NOT_STARTED | Cốt lõi đặt món tại bàn/mang về/giao hàng đã chuyển vào PROMPT 07; chỉ mở phần bổ sung khi được giao, không bỏ các nghiệp vụ còn lại. |
| PROMPT 10 | NOT_STARTED | CRUD/checkout/quota khuyến mãi cốt lõi đã gộp vào PROMPT 08; chỉ mở phần bổ sung khi được giao. |
| PROMPT 11 | FULL_PASS local — Reviews | Theo yêu cầu mới 01/12: CUSTOMER review và ADMIN moderation, SQL/browser PASS. Phần thanh toán của số 11 trong ROADMAP cũ: CASH đã gộp PROMPT 08; POS/chuyển khoản/hoàn tiền và VNPay/MoMo thật chưa nghiệm thu, online còn BLOCKED. |
| PROMPT 12 | FULL_PASS local — Revenue & Excel | Phạm vi mới 03/12: ADMIN dashboard/XLSX/SQL PASS. Realtime trạng thái của cách đánh số cũ đã gộp PROMPT 14 mới. |
| PROMPT 13 | FULL_PASS local — Advanced Menu Filters | Phạm vi mới 03/12: lọc thực đơn/URL/SQL/browser PASS. Review theo cách đánh số cũ đã gộp PROMPT 11 mới. |
| PROMPT 14 | FULL_PASS local — Realtime | Phạm vi mới 03/12: Socket.IO/outbox/two-session SQL/browser PASS. CRUD thực đơn theo số cũ đã gộp PROMPT 05. |
| PROMPT 15 | Cốt lõi đã gộp | Doanh thu/món bán chạy/Excel đã PASS local trong PROMPT 12 mới; không tự mở phạm vi bổ sung. |
| PROMPT 16 | NOT_STARTED | QA tích hợp, security, E2E, responsive. |
| PROMPT 17 | NOT_STARTED | Dựng mới Windows, backup/restore và bàn giao. |

## Điều kiện tích hợp chưa sẵn sàng

Các trạng thái dưới đây là **cổng tích hợp**, không thay thế trạng thái `NOT_STARTED` của giai đoạn chưa được giao.

| Cổng | Trạng thái | Bằng chứng và cách gỡ |
| --- | --- | --- |
| SQL Server local và schema PROMPT 02 | PASS | 26/11: Prisma SQL Authentication tới DESKTOP-LA2KHPI:1433 / MaisonDoreeDB; kiểm kê mới trước deploy không có bảng/history; sau deploy có 36 bảng ứng dụng + _prisma_migrations. Không đổi security mode/login/quyền SQL Server. |
| `sqlcmd` CLI | BLOCKED | Exit 1: thiếu ODBC Driver 17 mà binary hiện tại yêu cầu. Cài driver tương ứng hoặc bộ sqlcmd tương thích trong bước cấu hình thủ công. |
| Prisma 7 runtime tới MaisonDoreeDB | PASS | Root .env đã được tạo, người dùng tự nhập DB_PASSWORD. db:check exit 0; truy vấn bản build xác minh value=1, DB_NAME=MaisonDoreeDB, ORIGINAL_LOGIN=maison_doree_dev. Không dùng Windows integrated hoặc DB giả để thay kết quả. |
| Node/toolchain triển khai | PASS | Node 26.6.0/npm 11.18.0; metadata engines Prisma 7.10.1 cho phép >=24. Install/lint/typecheck/build/test đã chạy đạt; không đổi Node toàn máy. |
| Frontend/backend HTTP | PASS | 26/11: npm run dev khởi động Vite 5173 và Express 3000; health/readiness và 5 Catalog API HTTP 200. check:smoke/check:client-api với --require-db exit 0; Axios client gọi API thật. Đây là HTTP/service QA, không thay visual QA. |
| Readiness khi lỗi DB | PASS | Missing config trả 503 DATABASE_NOT_CONFIGURED. Probe HTTP qua Prisma với cổng không lắng nghe trả 503 DATABASE_UNAVAILABLE, không có data ready hoặc lộ credential. Đây là kiểm tra nhánh lỗi, không phải SQL-success. |
| Browser/visual QA | PASS trong phạm vi tự động | Local Playwright/Chrome 158: 236 PASS, 0 FAIL, 39 ảnh ở 375/768/1440px; layout/overflow, contrast/axe, validation, loading/error/success và keyboard. Browser host cũ vẫn không dùng được, nhưng không còn chặn local automation. Manual thiết bị thật/Safari/zoom 200% NOT_RUN; xem checklist. |
| SMTP/email | PASS | Nodemailer verify() thật PASS trên 587/STARTTLS với certificate validation. Flow thực tế có 1 CUSTOMER mới, outbox 1 attempt/dispatched/không lỗi, OTP consumed ở attempt 1 và emailVerifiedAt đã ghi; người dùng xác nhận nhận email/nhập OTP React thành công. Không đọc code từ SQL. Backend dùng SMTP_FROM, không fallback EMAIL_FROM. |
| SMS/phone OTP | DEFERRED | Người dùng cho phép hoãn khi giao PROMPT 04. Twilio vẫn thiếu credential/bị tắt; gửi/nhận SMS thật NOT_RUN, không tính là PASS. |
| Google OAuth | PASS | Người dùng xác nhận kiểm thử thành công Google OAuth thật, liên kết Google và đăng nhập trong final acceptance 29/11. Kiểm tra PKCE/state/nonce/claims, tạo CUSTOMER và chống auto-link email trùng có bằng chứng automated trước đó; không chạy lại provider trong lượt chốt. |
| VNPay | BLOCKED | Chưa có merchant sandbox/hash secret và URL callback/IPN công khai; VNPAY_ENABLED=false. |
| MoMo | BLOCKED | Chưa có partner/access/secret và callback/IPN công khai; MOMO_ENABLED=false. |
| Chính sách và nội dung nhà hàng | BLOCKED | Cần xác nhận địa chỉ/liên hệ/giờ mở cửa, khu/bàn, menu/ảnh được phép sử dụng, thuế/phí giao hàng/hủy bàn. Giá trị 120 phút chỉ là đề xuất cấu hình. |

`.env` hiện có ở root và được gitignore; mật khẩu do người dùng nhập thủ công, không chép vào báo cáo. [Mẫu cấu hình](../.env.example) đã bỏ giá trị password/connection string có credential. Chẩn đoán chỉ xuất tên biến thiếu, mã driver allowlist và số lỗi SQL, không raw message/stack/URL. Lần tìm kiếm ban đầu vô tình xuất dòng URL từ tệp mẫu đã được ghi nhận và không lặp lại. Không tạo/xóa DB, sửa dịch vụ, bật Mixed Mode, thay Node hoặc push GitHub trong lượt sửa này.

## Xác minh cấu hình SMTP thật — 27/11/2026

- Đọc cấu hình bằng loader root `.env` như backend, chỉ xuất cờ hiện diện/tên biến, không in SMTP_PASSWORD hoặc địa chỉ nhận. SMTP_HOST/USER/PASSWORD/FROM đã có; SMTP_PORT=587, SMTP_SECURE=false với requireTLS và certificate validation.
- `MAIL_ENABLED` còn false khi bắt đầu. Đã chạy Nodemailer verify() bằng cấu hình đó trong probe kết nối riêng và đạt; sau đó bật MAIL_ENABLED=true theo yêu cầu thử đăng ký email, không thay credential SQL. Restart `npm run dev`; frontend 5173/API 3000, strict smoke và Axios health/readiness PASS.
- `npm run auth:delivery:check` với cấu hình chính thức trả smtpConnectivity=PASS, recipientAcceptance=NOT_RUN. Exit tổng vẫn nonzero vì SMS chưa cấu hình; không diễn giải thành SMTP thất bại hoặc gửi thư thành công.
- Baseline trước flow: 3 seed Users, 0 AUTH_OTP events pending. Worker bật, batch 1/poll 15000 ms, khởi động sau API listen. Flow thật tạo 1 event liên kết đúng challenge; event gửi ở attempt 1, dispatchedAt=2026-11-27T06:29:08.239Z, lastErrorCode=NULL, ciphertext/nonce/authTag đã purge. Không gọi CLI drain trong flow này; register chỉ QUEUED nên event là bằng chứng worker nền xử lý thực tế.
- Người dùng tự đăng ký bằng email kiểm soát và xác nhận đã nhận thư/nhập OTP trên React. Query SQL chỉ đọc khớp baseline và quan hệ User → OTPVerification → OutboxEvent: đúng 1 CUSTOMER mới, version=2, emailVerifiedAt=2026-11-27T06:29:29.060Z; consumedAt cùng timestamp, attempts=1/maxAttempts=5. Audit có AUTH.REGISTER và AUTH.VERIFY_CONTACT. Không đọc/giải mã OTP hoặc password hash; không in email, password hay token.
- Kết luận nhánh email: **SMTP connectivity, provider acceptance, nhận thư do người dùng xác nhận và OTP React/SQL đều PASS**. Không suy ra SMS hoặc visual responsive QA đã PASS. Hai cổng đó vẫn chặn nghiệm thu toàn PROMPT 03.
- Lint/typecheck/test chạy lại PASS (171 tests); build PASS với warning bundle 751.90 kB. Chưa sửa source/migration hoặc reset database trong lượt kiểm SMTP.

## Final acceptance PROMPT 03 — 27/11/2026 (trước khi cấu hình SMTP)

- Đã đọc lại tài liệu/source thực tế, Git status/diff và các scripts đã lưu. Repo chưa có tracked baseline/commit nên diff rỗng trong khi source còn untracked; không coi diff rỗng là bằng chứng không có thay đổi. Không ghi đè source đã hoạt động.
- Hoàn thiện bốn API `/api/v1/auth/register`, `/verify-otp`, `/resend-otp`, `/verification-status`; register/resend trả **202 QUEUED ngay sau transaction**, capability được trả trước I/O gửi. Worker và polling cập nhật SENT/FAILED/EXPIRED; SENT chỉ là provider acceptance, không phải delivered.
- CUSTOMER-only, email/SĐT chuẩn hóa, bcrypt cost 12, policy mật khẩu đồng nhất Unicode/72 byte ở frontend/backend, đồng ý điều khoản được audit. Không trả hash/OTP và không cấp JWT/login session. Challenge/capability không cho chọn user khác hoặc nâng quyền ADMIN/STAFF. Recovery cần mật khẩu gốc khớp và kênh chưa xác minh, không thay tên/profile/hash, vô hiệu OTP cũ.
- OTP CSPRNG 6 chữ số, HMAC, TTL 5 phút, 5 lần thử, cooldown 60 giây, resend budget bền vững. Xác minh dùng thời gian mới sau chờ khóa/budget và conditional SQL update; sai mã vẫn commit counter. SQL applock/SERIALIZABLE và unique constraints bảo vệ duplicate/replay. Chống spam có HTTP limiter trước bcrypt và AuthAttempts theo IP/định danh.
- Outbox AES-256-GCM có lease/fence, retry tối đa 5 lần và purge ciphertext. Worker nền xử lý một item mỗi lượt để dừng trong timeout; CLI batch vẫn có thể chạy riêng. Kiểm tra lỗi provider giữ event để retry; claim song song chỉ gửi một lần trong phạm vi kiểm thử. Hệ thống at-least-once vẫn có cửa sổ gửi lặp nếu process chết sau provider acceptance trước SQL mark; không cam kết exactly-once.
- **171 unit/contract + 24 auth SQL + 30 regression = 225 kiểm tra PASS, 0 FAIL.** Trong đó 6 DOM/axe checks mới xác minh labels, ARIA errors, dialog/focus/keyboard, QUEUED, retry và không render capability. Provider fixture chỉ kiểm tra logic, không được tính là gửi SMTP/SMS thật.
- SQL integration dùng SQL Server thật, AEAD/lease thật và controlled test provider. Mọi writes được rollback; snapshot counts cả 36 bảng + history và toàn bộ Users trước/sau giữ nguyên. Có thêm proof hai connections/SPID độc lập tranh chấp applock và giải phóng khi rollback. Concurrent service calls trong harness không phải stress test HTTP nhiều process/commits độc lập.
- SQL vẫn 36 bảng ứng dụng + 1 history, 50 FK, 88 CHECK; một migration `202611260001_initial_restaurant_core` up to date, 113 seed records. Không tạo/chạy migration mới, không DROP/reset/DELETE dữ liệu, không thay checksum migration cũ.
- Lint, typecheck, build, Prisma validate/generate, db:check/status/verify, strict smoke và Axios health/readiness đạt. Axios auth thật cũng nhận đúng lỗi validation/nâng quyền/capability từ backend đang chạy. `auth:outbox` xử lý 0 item không lỗi; đây không phải bằng chứng gửi email. Audit dependency: 0 vulnerabilities.
- Technical debt: Vite JS chunk **751.90 kB**, gzip **228.85 kB**; không tăng threshold hoặc thay frontend lớn để che warning. Không còn lỗi logic đã biết làm fail các gate hiện tại; external delivery và visual QA vẫn chặn nghiệm thu toàn giai đoạn.
- File/contracts/hướng dẫn: [TEST_REPORT](TEST_REPORT.md), [API_SPEC](API_SPEC.md), [AUTH_SETUP_WINDOWS](AUTH_SETUP_WINDOWS.md). Việc còn lại: người dùng điền credential riêng, restart API, kiểm tra SMTP/provider acceptance và nhập OTP đã nhận trên React; hoàn tất visual desktop/mobile khi môi trường browser sẵn sàng. **PROMPT 04 NOT_STARTED**.

## Nghiệm thu PROMPT 02 — 26/11/2026 (lịch sử)

- Đã đọc đặc tả, thiết kế và tiến độ; đối chiếu source/migration/seed/catalog thực tế. Git chưa có commit và toàn bộ source còn untracked nên `git diff` không phản ánh thay đổi của các phiên trước; không xóa hoặc tạo lại dự án.
- Truy vấn mới trước deploy xác nhận MaisonDoreeDB không có bảng/history, tài khoản đã có quyền DDL. Hoàn thiện 36 model: đủ 25 bảng bắt buộc và 11 bảng phụ trợ; Decimal(18,0), UTC, NoAction FK, snapshots, SQL CHECK và filtered indexes. Không dùng Prisma enum/Json hoặc cascade xóa lịch sử.
- Migration duy nhất `202611260001_initial_restaurant_core` được review trước apply: không DROP/TRUNCATE/DELETE dữ liệu. Lỗi P3019 ban đầu xảy ra trước DDL; kiểm kê lại vẫn trống, sửa khóa provider nội bộ thành `mssql` theo CLI 7.10.1 trong khi datasource vẫn `sqlserver`. Deploy thành công; deploy lại không còn pending và history vẫn một bản.
- Metadata thực tế: **36 bảng ứng dụng, 37 bảng tổng, 50 FK, 88 CHECK, 66 unique indexes (gồm PK), 9 filtered unique indexes, 37 PK và 9 trigger chống hard delete**. FK/CHECK enabled/trusted, không cascade paths.
- Hai lượt seed đều PASS, không tăng số lượng: 3 roles, 3 demo users, 6 categories, 30 menu items, 30 images, 3 dining areas, 20 tables, 7 hours, 11 settings — tổng 113 records. Một lượt kiểm tra bổ sung so sánh đầy đủ trước/sau: dữ liệu, password hashes và timestamps không đổi; ba hash khớp các mật khẩu development riêng. Không xuất hash/mật khẩu và không tạo order/payment/review mẫu.
- Năm API `/categories`, `/menu-items`, `/menu-items/:slug`, `/dining-areas`, `/restaurant-tables` dưới `/api/v1` đọc SQL thật; có Zod validation, phân trang/filter và lỗi 400/404/503 an toàn. Giá là chuỗi VND nguyên; ACTIVE bàn không phải xác nhận còn trống theo giờ.
- `npm install`, validate/generate/check/status/verify, lint/typecheck/build/test đều exit 0. **60 unit tests, 30 SQL/API integration checks PASS, 0 FAIL** ở lượt cuối. Kiểm thử ràng buộc ghi trong transaction rồi rollback; probe lỗi kết nối dùng adapter thật với cổng đóng, không tắt SQL Server hay giả repository.
- Không còn lỗi chặn PROMPT 02. Vite còn cảnh báo bundle JS 719.87 kB; npm nhắc review allow-scripts nhưng install/generate/build thành công và audit 0 vulnerabilities. Chưa kiểm thử visual UI, concurrency booking/promotion/payment, delivery của SMTP/SMS/OAuth hay sandbox thanh toán. Tài khoản hiện tại vốn có db_owner trong development; tách tài khoản runtime ít quyền là việc DBA trước triển khai, không tự cấp/thu hồi quyền.
- Tài liệu tiếp tục: [TEST_REPORT](TEST_REPORT.md), [DATABASE_DESIGN](DATABASE_DESIGN.md), [API_SPEC](API_SPEC.md), [ERD](../database/ERD.md), [MIGRATION_GUIDE](DATABASE_MIGRATION_GUIDE.md), [SEED_GUIDE](SEED_DATA_GUIDE.md). **PROMPT 03 vẫn NOT_STARTED**; không tự thực hiện.

Các nhật ký dưới đây là lịch sử của thời điểm tương ứng, không thay kết quả nghiệm thu mới nhất ở trên.

### Final acceptance sau lần tiếp tục — 26/11/2026

Đã chạy lại đúng scripts trong package.json: db:check, db:validate, db:generate, db:status, db:verify, lint, typecheck, build, test và test:db đều exit 0; vẫn 60/60 unit/contract tests và 30/30 integration checks. Truy vấn history mới xác nhận 1 dòng thành công, 0 failed, 0 pending, không trùng tên và checksum khớp. Không tạo hoặc áp dụng migration mới trong bước final acceptance. Seed idempotency đã đủ bằng chứng full-row/hash/timestamp nên không chạy lại seed không cần thiết.

Dev server đã dừng qua gián đoạn; smoke/Axios ban đầu không kết nối được. Khởi động lại bằng npm run dev rồi kiểm tra strict smoke/Axios đạt và readiness/catalog đọc SQL thật. Dependency audit mới: 0 vulnerabilities, gồm 0 high/critical. Review source có phạm vi không thấy SQL injection hoặc lộ DTO/secret; `.env`/generated client được ignore và mẫu secret để trống. Đây không phải security audit toàn hệ thống.

Technical debt không chặn nghiệm thu local: bundle lớn; cần kiểm TLS của DATABASE_URL explicit khi dùng CLI production, giới hạn tải public Catalog, tách runtime DB ít quyền và review SQL thủ công ngoài regex bảo vệ. Trước triển khai dùng credential mạnh riêng, certificate hợp lệ và test DB chuyên dụng. PROMPT 03 khi được giao: đăng ký CUSTOMER, hash mật khẩu, OTP một lần/hết hạn/giới hạn thử, outbox gửi SMTP/SMS thật và giao diện xác thực; cần người vận hành cung cấp kênh gửi/credential riêng. Chưa bắt đầu các việc này.

## Nhật ký PROMPT 00

- Phát hiện thư mục dự án ban đầu trống; không có mã nguồn hoặc AGENTS.md bên trong để kế thừa.
- `git init --initial-branch=main .` thành công tại đúng thư mục dự án; chưa có remote, chưa commit, chưa push.
- Đã kiểm tra Node/npm/Git/VS Code/PowerShell/SQL Server/SSMS, truy vấn SQL chỉ đọc và kiểm tra các tên biến môi trường cần thiết.
- Đã thống nhất modular monolith, SQL Server duy nhất, Prisma ORM 7, giao thức tiền/thời gian, RBAC và transaction; kiến trúc vẫn là thiết kế, chưa có runtime.
- Đã hoàn tất duyệt chéo và đồng bộ TTL booking, công thức tổng đơn, doanh thu/hoàn tiền, phạm vi promo, payment state và điều kiện review. Bổ sung thiết kế outbox mã hóa và OAuth/reset grant dùng một lần.
- Đã thực thi `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-Prompt00.ps1`: 14 PASS, 0 FAIL, exit 0. Kết quả và lần kiểm tra cần sửa trước đó được ghi thật trong TEST_REPORT.
- PROMPT 00 đạt cổng tài liệu. 17 giai đoạn triển khai tiếp theo vẫn NOT_STARTED, các cổng tích hợp chưa sẵn sàng vẫn BLOCKED; không tuyên bố hoàn thành hệ thống.

## Nhật ký PROMPT 01 — 11/11/2026

- Giữ source hiện có; chỉ hoàn thiện phần thiếu/lỗi, không xóa project hoặc tạo lại repo. Giữ nguyên bản dependency backup trong artifacts từ phiên bị gián đoạn; không xóa file hiện hữu.
- Cấu trúc theo yêu cầu mới: client/server/database/docs/scripts; cấu hình `.env.example` dùng DB_NAME=MaisonDoreeDB và VITE_API_URL. Không tạo workspace lồng.
- Khóa Prisma/Client/adapter ở 7.10.1. Sửa native type DateTime2 không tham số; generate chỉ tạo client, chưa migrate hoặc seed.
- Sửa test 404 chọn link quá rộng; bỏ qua hash URL malformed; validate VITE_API_URL ở Vite dev/build trước khi mount React.
- Cập nhật concurrently/Zod và override minimatch 11.0.7 cho toolchain; npm audit hiện 0 vulnerabilities. Lint được kiểm chứng vẫn bắt lỗi TypeScript qua stdin sau override.
- npm install, lint, typecheck, build, test, db:validate/db:generate đạt. Vitest: client 7 + server 15 = 22 tests; HTTP test có injected probe được ghi nhãn, không thay DB integration.
- npm run check:smoke và check:client-api đạt phần HTTP/Axios; DB vẫn BLOCKED. npm run db:check trả lỗi đúng vì thiếu cấu hình; chưa có thanh toán hoặc nghiệp vụ giả.
- Không đổi SQL security mode, tạo login/database, cấp quyền, restart dịch vụ, reset DB, commit hoặc push.

## Khắc phục DATABASE_NOT_CONFIGURED — 23/11/2026

- Nguyên nhân: chỉ có .env.example, chưa có root .env. Đường dẫn dotenv vốn đúng; db:check và backend dùng cùng loader, không tự nạp tệp mẫu.
- Tạo .env cục bộ với server/database/login người dùng cung cấp, để trống bí mật; người dùng tự nhập và lưu DB_PASSWORD. Không suy đoán hoặc thử các mật khẩu mẫu.
- Runtime chỉ bắt buộc DB_USER/DB_PASSWORD; DB_SERVER/DB_PORT/DB_NAME có default nhưng đã cấu hình đúng đích được yêu cầu. DATABASE_URL dùng cho Prisma CLI, không phải điều kiện của runtime SELECT 1.
- Thêm đường dẫn/cờ đã nạp env trong CLI, danh sách biến thiếu chính xác và chẩn đoán driver/SQL được lọc. Thêm regression tests cho metadata thật của adapter, bảo toàn password và không rò nội dung lỗi.
- Kết quả cuối: lint/typecheck/build PASS, 34 tests PASS, db:validate/generate PASS, db:check PASS cả khi chạy script từ server cwd. Readiness thật 200 trên backend đang chạy và compiled backend; strict smoke/Axios PASS.
- PROMPT 01 PASS theo phạm vi nền tảng trong ROADMAP. Visual QA và nghiệm thu 13 chức năng vẫn chưa được chứng minh; không lấy kết quả SQL/HTTP để thay browser render.
- PROMPT 02 vẫn NOT_STARTED; chưa chạy migration/seed. Giai đoạn đó cần DATABASE_URL, shadow/test DB riêng và quyền migration phù hợp, được chuẩn bị khi có nhiệm vụ tiếp theo.

Bằng chứng, lệnh và giới hạn chi tiết ở [TEST_REPORT](TEST_REPORT.md); cách điền env và khởi động lại backend ở [SETUP_WINDOWS](SETUP_WINDOWS.md).
