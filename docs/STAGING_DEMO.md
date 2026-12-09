# Demo online bằng 3 tài khoản có sẵn — 09/12/2026

**ACCOUNT_TRANSFER=PASS; CLOUD_PASSWORD_AUTH=PASS; HOSTING=NOT_DEPLOYED.** Chuyển đúng 3 tài khoản được chủ dự án chọn bằng file private, không sao chép khách khác hoặc dữ liệu giao dịch. Không in email đầy đủ/hash/password/token. Mailjet tạm hoãn, source OTP và SMTP local giữ nguyên.

## Đã thực hiện trên SQL

Local `MaisonDoreeDB` chỉ SELECT; cloud `db_ad1e64_maisondoreedb` kết nối bằng TLS bắt buộc và xác minh chứng chỉ. Hosting không cho đọc DMV `sys.dm_exec_connections` (297); không tăng quyền SQL, xác minh đích/TCP bằng SELECT và TLS handshake do adapter bắt buộc.

Trước transfer, cloud có **0 Users**. Sau transfer có **3 Users ACTIVE: ADMIN/STAFF/CUSTOMER**, cả ba `isDemo=false` giữ đúng dữ liệu nguồn. Đây là các tài khoản chủ dự án đã dùng, không phải seed xác minh giả. Kiểm tra bằng chứng REGISTER/LINK_CONTACT đã nhập OTP và outbox accepted khớp thời điểm xác minh, hoặc tạo tài khoản Google đã xác minh; không chỉ dựa vào cờ verified. Hash bcrypt tương thích giữ nguyên, không giải mã/đặt lại mật khẩu. Phone/timestamp xác minh chỉ giữ nếu có bằng chứng tương ứng.

FK dùng **Roles.code → Users.roleCode**, không có RoleId số để chép. Cloud cấp UUID mới; không chép FK local. Trước ghi có backup AES-256-GCM trong `artifacts/staging-demo/before-*.json.enc`, khóa riêng `.env.demo-backup` ignored. Import chỉ tạo Users và **3 audit** trong một Serializable transaction có application lock. Nếu email/phone đã thuộc bản ghi khác hoặc hash/role/timestamp không khớp, dừng và không ghi đè. Chạy lại an toàn sẽ giữ nguyên tài khoản tương ứng, không tạo trùng.

Verify sau import: **OTP=0, RefreshTokens=0, OAuthAccounts=0, Orders=0, Payments=0**; đây là thời điểm trước kiểm tra login. Login thật sẽ tự tạo AuthAttempts/session/audit cloud mới và thu hồi phiên ở cuối; không phải chép từ local. Hai migrations giữ nguyên. Không khôi phục/xóa hàng tự động; backup là bằng chứng trước ghi, cần duyệt riêng mọi thao tác phục hồi nếu đã phát sinh đơn hoặc FK mới.

Lệnh bảo trì (PowerShell tại root):

```powershell
npm run demo:accounts:check
npm run demo:accounts:verify
npm run demo:prepare-render
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-StagingDemoLogin.ps1
```

Lệnh cuối hỏi 3 mật khẩu ẩn, truyền UTF-8 qua stdin vào process riêng; không ghi mật khẩu vào file/env/argv/log. Chỉ kiểm API compiled và SQL cloud, backup mã hóa trước login, kiểm password/RBAC/refresh/logout và revoke các phiên test. Không gửi mật khẩu qua chat. **Đã PASS 33/33** khi chủ dự án chạy lúc 11:47 ngày 09/12: cả ba đăng nhập bằng mật khẩu cũ, đúng quyền, refresh rotation và logout/revocation. SQL đối chiếu đúng 3 LOGIN thành công, 3 audit LOGIN/3 LOGOUT, 6 token đều thu hồi; Orders/Payments/OTP vẫn 0. [Login](../artifacts/staging-demo/login-report.json), [SQL evidence](../artifacts/staging-demo/login-sql-evidence.json). Không cần chạy lại nếu không thay đổi Auth/cấu hình; không dùng hash hoặc JWT được tạo sẵn để thay bằng chứng login.

`demo:prepare-render` chỉ đọc cloud rồi cập nhật `.env.render` private bằng credential cloud, 3 ID và flags. Nó không sửa `.env`/`.env.cloud`; key JWT riêng staging đã được thay vì xuất hiện trong ngữ cảnh IDE, không thay key local hoặc các khóa OTP/outbox/refresh. Chỉ chuẩn bị trước deployment, không dùng nó để tự ý xoay key đang chạy production.

## Cấu hình STAGING bị giới hạn

Các giá trị private đã chuẩn bị trong `.env.render`; nhập vào Render Dashboard, không upload/commit file:

```dotenv
NODE_ENV=production
APP_STAGE=staging
STAGING_DEMO_ENABLED=true
STAGING_DEMO_USER_IDS=<3 UUID cloud từ file private, cách nhau bằng dấu phẩy>
AUTH_REGISTRATION_ENABLED=false
AUTH_EMAIL_ACTIONS_ENABLED=false
AUTH_OUTBOX_WORKER_ENABLED=false
MAIL_ENABLED=false
SMS_ENABLED=false
GOOGLE_ENABLED=false
VNPAY_ENABLED=false
MOMO_ENABLED=false
```

Đặt `NODE_ENV=production` để giữ TLS, cookies Secure, JWT, CSRF, rate limit, RBAC và logging an toàn. Không dùng NODE_ENV=development trên hosting. App từ chối khởi động nếu bật demo ngoài STAGING, sai database cloud, không đủ 3 ID khác nhau hoặc còn bật kênh gửi/online payment. Ngoài 3 ID không thể dùng phiên dù biết mật khẩu; ngay cả ID được chọn vẫn phải `isDemo=false`, ACTIVE, không bị xóa và xác minh thật. Tài khoản seed xác minh giả không được import hoặc đăng nhập staging.

Backend khóa đăng ký mới (kể cả Google tạo user), resend OTP, gửi email, password reset/request/verify, mời/nhận lời mời STAFF; login/refresh/logout và quyền hiện có vẫn hoạt động. Google không được copy liên kết OAuth; tạm dùng mật khẩu cũ. Provider SMTP/Mailjet không bị xóa. Realtime/polling giữ nguyên; AUTH outbox worker tắt để không gửi thư, realtime worker độc lập vẫn hoạt động.

Final review: khóa cả `/auth/verify-otp`, toàn bộ `/auth/google/*`, các route invitation bất kể case/trailing slash và upload mới. STAGING thiếu demo flag hoặc production thiếu HTTPS origin sẽ không khởi động; không tự fallback localhost. Bootstrap ADMIN không được mount HTTP, script bootstrap cũ chỉ chạy local với Gmail proof.

**Không sửa 20 policy rows `isDemo=true` trong cloud.** Chỉ demo có đủ cấu hình và allowlist trên được dùng giá trị đã có; toàn bộ validation giờ/sức chứa/transaction/concurrency vẫn chạy. Production bình thường vẫn chặn DEMO policies. Bản demo có nhãn rõ rằng đơn/CASH không phải thu tiền thật; không dùng cho khách thật. Upload file mới tạm khóa trong demo vì chưa có kho ảnh bền vững; ảnh seed/các thao tác CRUD khác vẫn sử dụng source có sẵn.

## Render và Vercel chưa triển khai

| Nền tảng | Cấu hình |
| --- | --- |
| Render | Root trống; build `npm ci --include=dev && npm run build:render`; start `npm run start:render`; health `/api/v1/health/ready`; Auto-Deploy Off |
| Render env còn thiếu | `WEB_ORIGIN` = HTTPS origin Vercel thực tế, không path/trailing slash/wildcard. DB và keys đã ở file private; không gửi qua chat |
| Vercel | Root trống; Framework Vite; build `npm run build --workspace @maison-doree/client`; output `client/dist`; install `npm ci --include=dev` |
| Vercel env | `VITE_API_URL=https://<Render-host-thực>/api/v1`, `VITE_STAGING_DEMO=true`; không có DB/JWT/Mailjet secrets trên frontend |

Biến Render cần nhập theo `.env.render.example`; giá trị riêng đã nằm trong `.env.render` ignored. Không upload file hoặc copy dấu nháy bao quanh vào Dashboard:

| Nhóm | Biến/giá trị |
| --- | --- |
| Runtime | `NODE_ENV=production`, `NODE_VERSION=26.6.0`, `APP_STAGE=staging`, `STAGING_DEMO_ENABLED=true`, `API_HOST=0.0.0.0`, `TRUST_PROXY_HOPS=1`, `TZ=UTC`; `PORT` do Render cấp |
| Target/demo | `WEB_ORIGIN` HTTPS Vercel thật; `STAGING_DEMO_USER_IDS` đúng 3 UUID private đã chuẩn bị |
| SQL cloud | `DB_SERVER`, `DB_PORT=1433`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`; `DB_ENCRYPT=true`, `DB_TRUST_SERVER_CERTIFICATE=false` |
| 5 khóa riêng | `JWT_ACCESS_SECRET`, `REFRESH_TOKEN_HMAC_SECRET`, `AUTH_OTP_HMAC_KEY`, `AUTH_VERIFICATION_TOKEN_KEY`, `OUTBOX_ENCRYPTION_KEY`; `OUTBOX_KEY_ID=production-v1` |
| Phiên | `SESSION_COOKIE_SECURE=true`, `SESSION_COOKIE_SAME_SITE=none`, `JWT_ACCESS_TTL_SECONDS=900`, `REFRESH_TOKEN_TTL_DAYS=30`, `SESSION_ABSOLUTE_TTL_DAYS=30` |
| Tắt | `AUTH_REGISTRATION_ENABLED`, `AUTH_EMAIL_ACTIONS_ENABLED`, `AUTH_OUTBOX_WORKER_ENABLED`, `MAIL_ENABLED`, `GOOGLE_ENABLED`, `SMS_ENABLED`, `VNPAY_ENABLED`, `MOMO_ENABLED` đều `false` |
| Giữ realtime | `REALTIME_ENABLED=true`; `MAIL_PROVIDER=mailjet` nhưng mail vẫn tắt; không cần SMTP/Mailjet/Google credentials cho demo |

Blueprint `render.yaml` đã có constants; các biến `sync:false` cần nhập thủ công từ file private và origin thật. Vercel chỉ có 2 biến public trong bảng; Socket.IO tự lấy host/path từ `VITE_API_URL`, không cần DB/JWT hoặc `VITE_SOCKET_URL` riêng.

`vercel.json` đã có SPA fallback cho URL trực tiếp `/dang-nhap`, `/khach-hang`, `/quan-tri/...` và header noindex cho demo. Build demo từ chối API localhost/HTTP hoặc sai `/api/v1`. Cấu hình fallback theo [Vercel Vite SPA](https://vercel.com/docs/frameworks/frontend/vite#using-vite-to-make-spas). Không tạo host giả để coi deploy đã PASS; không chạy migration/seed ở build/start.

Chưa có URL hosting nên browser cross-site cookies/refresh/logout, TLS SQL từ Render và Socket.IO hai phiên trên Internet **NOT_RUN**. Cần test bằng các host thật và các trình duyệt dùng demo; không nới CORS/CSRF/cookies để chữa lỗi. Render Free sleep/OTP expiry và upload storage là giới hạn đã ghi nhận. Source bàn giao qua PRIVATE GitHub `tondon17112006-star/maison-doree`, branch `main`, sau final tests/secrets scan; SHA được xác nhận trong báo cáo cuối/git log. Không tạo dịch vụ hoặc tự deploy. Mailjet, Google staging, SMS, VNPay/MoMo không thuộc bằng chứng demo này.
