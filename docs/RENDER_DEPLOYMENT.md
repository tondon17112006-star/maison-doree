# Render Free — chuẩn bị backend, 07/12/2026

**CODE_PREPARATION=PASS; DEPLOYMENT=BLOCKED. Chưa tạo hoặc deploy service.** Không migration/seed lại, không sửa SQL local/cloud. User xác nhận chưa có nhà cung cấp email HTTPS/domain gửi; không giả báo OTP thành công.

## Cấu hình Web Service

| Trường | Giá trị theo source |
| --- | --- |
| Repository / branch | PRIVATE `tondon17112006-star/maison-doree` / `main` |
| Runtime / plan | Node / Free; Node `26.6.0` (khớp máy kiểm thử) |
| Root Directory | Để trống = repository root; **không đặt `server`** |
| Build Command | `npm ci --include=dev && npm run build:render` |
| Start Command | `npm run start:render` |
| Health Check Path | `/api/v1/health/ready` |
| Health URL sau deploy | `https://<hostname-Render-thực-tế>/api/v1/health/ready` |
| Auto-Deploy | Off trong giai đoạn cấu hình |

`build:render` chỉ generate Prisma 7.10.1 và tsc server; `start:render` chạy `server/dist/server.js` qua workspace. Không build frontend, migrate, seed hoặc chạy cloud scripts trong install/build/start. Root cần thiết vì npm lock/workspaces, schema và Prisma config nằm ngoài `server`. Render không cung cấp file ngoài Root Directory: [monorepo docs](https://render.com/docs/monorepo-support).

Server ưu tiên `PORT` do Render cấp, production bind `0.0.0.0`; không cần tự đặt `PORT` hoặc `API_PORT`. Production không load `.env` local. `TRUST_PROXY_HOPS=1` là giới hạn ban đầu, cần đối chiếu IP chain thực sau deploy; không bật trust proxy toàn bộ. [Port binding](https://render.com/docs/web-services), [proxy trust](https://expressjs.com/en/guide/behind-proxies/).

## Environment Variables

Danh sách đầy đủ: [`.env.render.example`](../.env.render.example), không có secret thực. Đã tạo `.env.render` **private/ignored** với 5 khóa ngẫu nhiên 32-byte base64 độc lập; không in giá trị, không ghi đè `.env`/`.env.cloud`. `npm run prepare:render-env` từ chối ghi đè nếu file đã tồn tại. Không upload file này lên GitHub/Render; chỉ nhập từng biến cần thiết trong Dashboard, giá trị không kèm nháy bao quanh.

| Nhóm | Biến và yêu cầu |
| --- | --- |
| Runtime | `NODE_ENV=production`, `NODE_VERSION=26.6.0`, `API_HOST=0.0.0.0`, `TRUST_PROXY_HOPS=1`, `TZ=UTC`; `PORT` do Render cấp |
| Frontend/CORS | `WEB_ORIGIN` = HTTPS origin Vercel cuối cùng, không path/trailing slash, không wildcard; chưa có origin cuối cùng |
| SQL | `DB_SERVER=sql8010.site4now.net`, `DB_PORT=1433`, `DB_NAME=db_ad1e64_maisondoreedb`, `DB_USER`, `DB_PASSWORD`, `DB_ENCRYPT=true`, `DB_TRUST_SERVER_CERTIFICATE=false`; nhập credential cloud riêng |
| Khóa bí mật | `JWT_ACCESS_SECRET`, `REFRESH_TOKEN_HMAC_SECRET`, `AUTH_OTP_HMAC_KEY`, `AUTH_VERIFICATION_TOKEN_KEY`, `OUTBOX_ENCRYPTION_KEY`: dùng 5 khóa riêng; `OUTBOX_KEY_ID=production-v1` |
| Phiên | `SESSION_COOKIE_SECURE=true`, `SESSION_COOKIE_SAME_SITE=none`, `JWT_ACCESS_TTL_SECONDS=900`, `REFRESH_TOKEN_TTL_DAYS=30`, `SESSION_ABSOLUTE_TTL_DAYS=30` |
| Google | Chỉ bật `GOOGLE_ENABLED=true` sau khi có `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL=https://<API-host>/api/v1/auth/google/callback` khớp Google Console; không dùng localhost callback trên cloud |
| Workers/socket | `AUTH_OUTBOX_WORKER_ENABLED=true`, `AUTH_OUTBOX_POLL_MS=15000`, `REALTIME_ENABLED=true` |
| Kênh chưa sẵn sàng | `MAIL_ENABLED=false`, `SMS_ENABLED=false`, `VNPAY_ENABLED=false`, `MOMO_ENABLED=false`; không dùng SMTP 587 cho Render Free |

Không cần `DATABASE_URL`, `SHADOW_DATABASE_URL`, seed passwords hoặc `VITE_*` trên backend. Không tái tạo khóa mỗi lần restart: có thể làm mất khả năng đọc phiên/outbox còn hiệu lực. Không sao chép tài khoản hoặc token local lên cloud.

## Blockers trước khi deploy đầy đủ

1. **OTP email HTTPS — BLOCKED_EXTERNAL_CREDENTIALS / NOT_IMPLEMENTED_TRANSPORT.** Source hiện vẫn gửi SMTP đã PASS local; chưa thay đổi transport khi user chưa có provider. Render Free chặn 25/465/587: [SMTP restrictions](https://render.com/articles/can-i-send-email-over-smtp-from-render). Phương án HTTPS qua 443, ví dụ [Resend Send Email](https://resend.com/docs/api-reference/emails/send-email), cần provider credential và sender/domain được xác minh. Chọn provider trước rồi thêm adapter vào `OtpProvider`, dùng lại template và SQL outbox; không thay OTP/JWT nghiệp vụ. Với Resend, dùng outboxId làm Idempotency-Key (giữ 24 giờ), timeout hữu hạn, không redirect/raw-body logs, chỉ SENT khi API xác nhận accepted ID; accepted không chứng minh thư đã tới người nhận. [Idempotency docs](https://resend.com/docs/dashboard/emails/idempotency-keys). Chưa gửi email API thật, không claim PASS.
2. **Policies production — BLOCKED_CONFIGURATION.** Read-only check thấy 20 keys booking/order/delivery vẫn `isDemo=true`; production chủ động từ chối Booking/Orders. Cần phê duyệt vận hành và quy trình cập nhật có audit riêng; lượt này không sửa setting hoặc tự bỏ kiểm tra isDemo.
3. **Upload durability — BLOCKED cho chức năng ảnh upload bền vững.** Source hiện lưu file ở `server/uploads/menu`; Render Free không có persistent disk, file mất khi restart/deploy/sleep. Cần object storage/giải pháp bền vững trước khi dùng upload thật. Ảnh seed trong source frontend được giữ. Không tự viết lại Menu/upload trong lượt này. [Filesystem limits](https://render.com/docs/free).
4. **Origin/OAuth/cookies và tài khoản cloud — cấu hình/nghiệm thu còn thiếu.** Refresh/CSRF hỗ trợ Secure+None cho Vercel/Render, OAuth binding giữ Lax, Origin/CSRF/RBAC giữ nguyên. Browser chặn third-party cookies có thể cần custom domains cùng site hoặc proxy cùng origin; phải test refresh/Google hai host thực, chưa claim production login PASS. Cloud không copy local users; cần account mới xác minh và bootstrap quản trị được bảo vệ (script bootstrap hiện chỉ cho DB local, không chạy chồng lên cloud bằng cách sửa .env).

## Socket.IO và outbox trên Free

Giữ `/api/v1/socket.io`, exact frontend Origin, JWT handshake/room RBAC, SQL event lease/dedupe và polling fallback. Chỉ một instance, chưa hỗ trợ multi-instance fanout. Khi Free ngủ hoặc restart, worker trong process ngừng; SQL outbox/leases còn, resume xử lý lại và kiểm OTP expiry. Không khẳng định worker chạy liên tục hoặc OTP chưa gửi vẫn còn hạn sau outage. Free có thể sleep sau 15 phút thiếu inbound traffic; traffic WebSocket được tính theo chính sách hiện hành: [Free docs](https://render.com/docs/free), [WebSocket docs](https://render.com/docs/websocket). Chưa kiểm thử Socket.IO từ Render thực.

## Bằng chứng lượt chuẩn bị

- **47 targeted tests PASS/0 FAIL**: Render/PORT/proxy/cookie/CORS/CSRF cùng regression cấu hình và crypto/JWT/Google liên quan; không chạy suites SQL/Playwright cũ.
- `npm run build:render` PASS: Prisma 7.10.1 generate + tsc backend. Source portability check: 79 runtime source files/332 relative imports, 0 lỗi case/Windows subprocess. Driver MSSQL dùng JavaScript và compiler WASM; chưa chạy Linux thực vì máy không có Docker/WSL, **LINUX_RUNTIME=NOT_RUN_ENVIRONMENT**.
- `npm run lint`, `npm run typecheck` PASS trên root; không chạy migration/seed hoặc Playwright cũ. Các file source cloud còn local từ lượt trước sẽ đi cùng commit chuẩn bị Render, không đưa `.env`, `.env.cloud`, `.env.render` hoặc artifacts lên GitHub.
- `npm run check:render` PASS cho compiled production app + SQL cloud **chỉ đọc**: bind 0.0.0.0, PORT ưu tiên, không load .env local; readiness HTTP 200, CORS đúng origin/credentials, origin lạ 403, admin chưa login 401, Secure/HttpOnly/None CSRF cookie. Không import entrypoint server.ts/start workers, không gửi email, không mutation/seed/migrate. So sánh 37 bảng counts/settings/history trước/sau không đổi; protected files giữ nguyên. [Report local](../artifacts/render/readonly-report.json).
- Database đã có 36 bảng ứng dụng/2 migrations/126 demo rows từ lượt trước; không deploy lại database. Health PASS chỉ xác nhận database, không thay các cổng email/policy/upload/OAuth ở trên.

## Thao tác trên Render sau khi gỡ blockers

Kết nối GitHub private repo (cấp quyền đúng repo), New Web Service → Node/Free/main, Root để trống, nhập commands/health path ở bảng, tắt Auto-Deploy trong giai đoạn cấu hình. Điền Environment từ template bằng secret riêng, origin HTTPS thật và callback Google Console chính xác. Không thêm pre-deploy migrate/seed. Chưa bấm Deploy khi blockers quan trọng còn mở.

Sau khi được phép deploy: kiểm logs không có secrets, health/ready 200, TLS SQL từ Render, đăng ký+OTP API thật, refresh/logout/Google callback, CORS không wildcard, Socket.IO hai phiên/reconnect và polling, storage sau restart. Ghi bằng chứng trước khi đánh dấu deployment PASS. Lượt này chỉ chuẩn bị và push source, không tạo Render service.
