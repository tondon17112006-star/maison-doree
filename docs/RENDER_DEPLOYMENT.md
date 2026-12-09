# Render Free — chuẩn bị backend, cập nhật 09/12/2026

**Cập nhật demo 3 tài khoản:** `render.yaml` và `.env.render.example` hiện dùng STAGING khóa đăng ký/email và allowlist đúng 3 ID. Mailjet tạm hoãn theo yêu cầu; không còn chặn bản demo bị giới hạn này. Source gửi mail vẫn giữ. Xem [STAGING_DEMO](STAGING_DEMO.md) cho trạng thái transfer/login và cấu hình mới; các blockers dưới đây vẫn áp dụng cho production đầy đủ.

Login mật khẩu ADMIN/STAFF/CUSTOMER với SQL cloud đã **PASS 33/33 checks**, đối chiếu SQL xác nhận các phiên test đã thu hồi. Chưa triển khai hosting; cần origin/API URL thật và kiểm cookies/realtime trên Render/Vercel.

**CODE_PREPARATION=PASS; DEPLOYMENT=BLOCKED. Chưa tạo hoặc deploy service.** Không migration/seed lại, không sửa SQL local/cloud. Mailjet HTTPS đã tích hợp; credentials và sender Active được kiểm tra thật, nhưng API gửi đang chặn tài khoản. Chưa có email được Mailjet chấp nhận trong lần kiểm tra này. [Cấu hình và bằng chứng Mailjet](MAILJET_SETUP.md).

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
| Email HTTPS | `MAIL_ENABLED=true`, `MAIL_PROVIDER=mailjet`, `MAILJET_API_KEY`, `MAILJET_SECRET_KEY`, `MAILJET_SENDER_EMAIL`; sender phải Active dưới đúng API key, tài khoản phải được phép gửi. Không dùng SMTP 587 cho Render Free |
| Kênh chưa sẵn sàng | `SMS_ENABLED=false`, `VNPAY_ENABLED=false`, `MOMO_ENABLED=false` |

Không cần `DATABASE_URL`, `SHADOW_DATABASE_URL`, seed passwords hoặc `VITE_*` trên backend. Không tái tạo khóa mỗi lần restart: có thể làm mất khả năng đọc phiên/outbox còn hiệu lực. Không sao chép tài khoản hoặc token local lên cloud.

## Blockers trước khi deploy đầy đủ

1. **OTP email HTTPS — CODE PASS / BLOCKED_PROVIDER_ACCOUNT.** Mailjet v3.1 qua HTTPS/443 đã dùng lại template đăng ký/reset password/mời STAFF và outbox hiện có; timeout 20 giây, không fallback SMTP, không log raw body/credentials/OTP. Chỉ SENT khi API trả thành công và receipt đúng người nhận; `CustomCampaign` theo outboxId + `DeduplicateCampaign` hỗ trợ chống gửi trùng khi retry. API credentials/sender Active PASS, nhưng đúng một lượt gửi thật được user cho phép đã bị từ chối. Sandbox không phát thư xác nhận **HTTP 401 / `mj-0001`: account temporarily blocked, contact support**. Cần Mailjet mở lại quyền gửi, sau đó user cho phép kiểm tra mới; không tự gửi lại hoặc nhận định đã nhận thư. Gmail SMTP local vẫn giữ nguyên. [Hướng dẫn](MAILJET_SETUP.md), [SMTP restrictions](https://render.com/articles/can-i-send-email-over-smtp-from-render).
2. **Policies production — BLOCKED_CONFIGURATION.** Read-only check thấy 20 keys booking/order/delivery vẫn `isDemo=true`; production chủ động từ chối Booking/Orders. Cần phê duyệt vận hành và quy trình cập nhật có audit riêng; lượt này không sửa setting hoặc tự bỏ kiểm tra isDemo.
3. **Upload durability — BLOCKED cho chức năng ảnh upload bền vững.** Source hiện lưu file ở `server/uploads/menu`; Render Free không có persistent disk, file mất khi restart/deploy/sleep. Cần object storage/giải pháp bền vững trước khi dùng upload thật. Ảnh seed trong source frontend được giữ. Không tự viết lại Menu/upload trong lượt này. [Filesystem limits](https://render.com/docs/free).
4. **Origin/OAuth/cookies và tài khoản cloud — cấu hình/nghiệm thu còn thiếu.** Refresh/CSRF hỗ trợ Secure+None cho Vercel/Render, OAuth binding giữ Lax, Origin/CSRF/RBAC giữ nguyên. Browser chặn third-party cookies có thể cần custom domains cùng site hoặc proxy cùng origin; phải test refresh/Google hai host thực, chưa claim production login PASS. Cloud không copy local users; cần account mới xác minh và bootstrap quản trị được bảo vệ (script bootstrap hiện chỉ cho DB local, không chạy chồng lên cloud bằng cách sửa .env).

## Socket.IO và outbox trên Free

Giữ `/api/v1/socket.io`, exact frontend Origin, JWT handshake/room RBAC, SQL event lease/dedupe và polling fallback. Chỉ một instance, chưa hỗ trợ multi-instance fanout. Khi Free ngủ hoặc restart, worker trong process ngừng; SQL outbox/leases còn, resume xử lý lại và kiểm OTP expiry. Không khẳng định worker chạy liên tục hoặc OTP chưa gửi vẫn còn hạn sau outage. Free có thể sleep sau 15 phút thiếu inbound traffic; traffic WebSocket được tính theo chính sách hiện hành: [Free docs](https://render.com/docs/free), [WebSocket docs](https://render.com/docs/websocket). Chưa kiểm thử Socket.IO từ Render thực.

## Bằng chứng lượt chuẩn bị

- Cập nhật 09/12: **55/55 targeted Mailjet/outbox/Auth tests PASS** (HTTP và database fixtures được ghi rõ, không phải SQL integration mới); lint/typecheck/build:render PASS. `mailjet:check` xác nhận auth/sender Active; `mailjet:probe` một lần được cho phép nhưng bị từ chối; `mailjet:sandbox` xác nhận account blocked. [Báo cáo](../artifacts/mailjet/sandbox-report.json). Không gửi lại email thật, không chạy suite cũ.
- **47 targeted tests PASS/0 FAIL**: Render/PORT/proxy/cookie/CORS/CSRF cùng regression cấu hình và crypto/JWT/Google liên quan; không chạy suites SQL/Playwright cũ.
- `npm run build:render` PASS: Prisma 7.10.1 generate + tsc backend. Source portability check: 79 runtime source files/332 relative imports, 0 lỗi case/Windows subprocess. Driver MSSQL dùng JavaScript và compiler WASM; chưa chạy Linux thực vì máy không có Docker/WSL, **LINUX_RUNTIME=NOT_RUN_ENVIRONMENT**.
- `npm run lint`, `npm run typecheck` PASS trên root; không chạy migration/seed hoặc Playwright cũ. Các file source cloud còn local từ lượt trước sẽ đi cùng commit chuẩn bị Render, không đưa `.env`, `.env.cloud`, `.env.render` hoặc artifacts lên GitHub.
- `npm run check:render` PASS cho compiled production app + SQL cloud **chỉ đọc**: bind 0.0.0.0, PORT ưu tiên, không load .env local; readiness HTTP 200, CORS đúng origin/credentials, origin lạ 403, admin chưa login 401, Secure/HttpOnly/None CSRF cookie. Không import entrypoint server.ts/start workers, không gửi email, không mutation/seed/migrate. So sánh 37 bảng counts/settings/history trước/sau không đổi; protected files giữ nguyên. [Report local](../artifacts/render/readonly-report.json).
- Database đã có 36 bảng ứng dụng/2 migrations/126 demo rows từ lượt trước; không deploy lại database. Health PASS chỉ xác nhận database, không thay các cổng email/policy/upload/OAuth ở trên.

## Thao tác trên Render sau khi gỡ blockers

Kết nối GitHub private repo (cấp quyền đúng repo), New Web Service → Node/Free/main, Root để trống, nhập commands/health path ở bảng, tắt Auto-Deploy trong giai đoạn cấu hình. Điền Environment từ template bằng secret riêng, origin HTTPS thật và callback Google Console chính xác. Không thêm pre-deploy migrate/seed. Chưa bấm Deploy khi blockers quan trọng còn mở.

Sau khi được phép deploy: kiểm logs không có secrets, health/ready 200, TLS SQL từ Render, đăng ký+OTP API thật, refresh/logout/Google callback, CORS không wildcard, Socket.IO hai phiên/reconnect và polling, storage sau restart. Ghi bằng chứng trước khi đánh dấu deployment PASS. Lượt Mailjet chỉ lưu source/config, chưa commit/push hoặc tạo Render service.
