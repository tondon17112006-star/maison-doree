# Maison Dorée — Kiến trúc hệ thống

Khởi tạo thiết kế ở PROMPT 00, cập nhật CUSTOMER registration/OTP PROMPT 03 ngày 26/11/2026; múi giờ nghiệp vụ `Asia/Ho_Chi_Minh`.

PROMPT 01 triển khai workspace React/Express, cấu hình Prisma và health. PROMPT 02 thêm schema 36 model, một migration trên SQL Server thật, seed development và 5 Catalog API. PROMPT 03 đã có mã nguồn đăng ký CUSTOMER, OTP và worker outbox gửi SMTP/Twilio, cùng UI đăng ký/xác thực; external delivery được nghiệm thu riêng, thiếu credential vẫn BLOCKED. Login/Google/session, Socket.IO, booking/order/payment và upload chưa được triển khai. Kết quả thực tế ở [TEST_REPORT.md](TEST_REPORT.md), không suy ra PASS từ sơ đồ hoặc model.

## 1. Quyết định kiến trúc

| Quyết định | Lựa chọn và lý do |
| --- | --- |
| Tổ chức | Root là workspace hiện tại `C:\Users\MyPC\Documents\nhahangMaisonDoree`, không tạo thêm thư mục lồng `maison-doree`. npm workspaces `client` và `server`; `database`, `docs`, `scripts` cùng root, một lockfile để tái lập dependency. |
| Backend | Modular monolith Express; controller mỏng, service giữ luật nghiệp vụ và transaction, repository truy cập SQL Server. Phù hợp một nhà hàng và phạm vi đồ án, vẫn tách module rõ ràng. |
| Frontend | React + Vite + TypeScript; React Router, TanStack Query, React Hook Form + Zod, Axios, Tailwind CSS, Lucide React. |
| Database | Microsoft SQL Server, database đích `MaisonDoreeDB`; Prisma ORM **7.10.1**, `@prisma/adapter-mssql` cùng phiên bản. Schema có 36 model; migration `202611260001_initial_restaurant_core` đã áp dụng, gồm CHECK, filtered unique indexes và trigger bảo vệ lịch sử. |
| Giao tiếp | REST `/api/v1` là nguồn dữ liệu chính; Socket.IO thông báo thay đổi sau commit, client lấy lại dữ liệu REST khi kết nối lại. |
| Tác vụ nền | SQL outbox và worker Node trong cùng tiến trình API ở bản đầu, dùng chung Socket.IO server và có lease/retry trong SQL. Chỉ tách tiến trình khi bổ sung transport nội bộ có xác thực và ACK/dedup rõ ràng; chưa yêu cầu Redis. |
| Lưu trữ ảnh | Adapter storage: thư mục ngoài webroot trong Windows dev, có thể thay object storage khi triển khai. |
| Tiền | SQL `Decimal(18,0)`; tính bằng Decimal/BigInt ở server; API dùng chuỗi số nguyên VND. |
| Thời gian | Lưu instant UTC bằng `datetime2`; nhập/xuất giờ nhà hàng bằng `Asia/Ho_Chi_Minh`. |
| Module | ESM, TypeScript strict; cấu hình runtime được Zod kiểm tra trước khi server nhận request. |

Prisma công bố connector SQL Server và cách truyền `PrismaMssql` vào Prisma Client; cấu hình runtime adapter tách khỏi URL dùng bởi CLI/migrations. Trên máy hiện tại, SELECT 1, migration, metadata và API đọc SQL đã được kiểm chứng riêng trong TEST_REPORT. [Prisma SQL Server v7](https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/sql-server).

## 2. Sơ đồ kiến trúc đích

Đây là sơ đồ toàn hệ thống đích. Đường React → Express → Prisma → SQL Server đã có cho health/catalog; PROMPT 03 thêm registration/OTP và worker SMTP/SMS trong source. SMTP/SMS thật cần credential và bằng chứng gửi riêng. Payment, Google và Socket.IO trong sơ đồ còn thuộc giai đoạn sau.

```mermaid
flowchart LR
    Browser[React: khách / lễ tân / quản trị] -->|HTTPS REST| API[Express API]
    Browser <-->|Socket.IO có xác thực| API
    API --> Services[Service và RBAC]
    Services --> Prisma[Prisma 7 + adapter-mssql]
    Prisma --> SQL[(Microsoft SQL Server)]
    Services --> Upload[Storage ảnh đã kiểm tra]
    SQL --> Worker[Worker đọc outbox và retry]
    Worker --> SMTP[SMTP / SMS]
    Worker --> API
    API --> Google[Google OAuth]
    API --> Gateways[VNPay / MoMo]
    Gateways -->|IPN chữ ký hợp lệ| API
```

Local dùng web `http://localhost:5173`, API cổng 3000, prefix `/api/v1`. Production dự kiến reverse proxy HTTPS; SQL Server không phơi ra Internet. Worker OTP hiện dùng pool Prisma của API và có CLI chạy một batch; nó chưa phát Socket.IO. Nếu tách worker/socket về sau cần quyền riêng và transport nội bộ được xác thực. Chưa quyết định hosting.

## 3. Cấu trúc nền tảng hiện tại

```text
nhahangMaisonDoree/
  client/
    src/
      components/         # Header, Footer, error boundary và UI nền tảng
      layouts/            # Layout responsive
      pages/              # Trang chủ, giới thiệu, hệ thống, đăng ký, xác thực, 404
      services/           # Axios, health, registration validation và auth DTO
      hooks/              # TanStack Query health/readiness
      contexts/           # Provider ứng dụng
      App.tsx             # React Router
    package.json
  server/
    src/
      config/             # dotenv, Zod env, Prisma singleton
      controllers/        # Health handlers
      services/           # Query kiểm tra database và vòng lặp OTP outbox
      routes/             # /api/v1/health và /health/ready
      modules/catalog/    # Routes, validation, repository và DTO catalog SQL thật
      modules/auth/       # Controller/service/repository/validation/crypto OTP
      modules/messaging/  # SMTP/Twilio, template và AEAD outbox/lease/retry
      middlewares/        # Request context, validation, xử lý lỗi
      validators/         # Schema cấu hình
      generated/prisma/   # Generate từ schema, không commit
      app.ts              # Express app tách khỏi listen để Supertest sử dụng
      server.ts           # HTTP và graceful shutdown
    package.json
  database/
    schema.prisma         # 36 model, connector SQL Server
    constraints.sql       # Nguồn SQL bổ sung đã đưa vào initial migration
    migrations/           # Một initial migration đã áp dụng và provider lock
    seed.ts               # Seed development transaction, không reset dữ liệu
    seed-data.ts          # Dữ liệu demo có nhãn
    connection-url.ts     # URL CLI trong bộ nhớ từ cấu hình riêng
    ERD.md
    README.md
  scripts/                # Kiểm tra kết nối và smoke test
  docs/                   # Đặc tả, kiến trúc, tiến độ và báo cáo
  prisma.config.ts        # Prisma CLI 7, đường dẫn schema/migrations
  .env.example
  package.json
  package-lock.json
```

Catalog, registration/OTP và messaging có module riêng dưới `server/src/modules`; login/session/Google và booking/order/payment còn là kế hoạch. Chưa có workspace `packages/contracts`. Không chia sẻ Prisma Client, DB credentials hoặc provider secrets sang frontend. DTO đầu ra dùng allowlist, không serialize toàn bộ User/Payment.

### 3.1. Luồng health đã có mã nguồn

Client dùng `VITE_API_URL=http://localhost:3000/api/v1`, Axios và TanStack Query gọi API thật trên trang `/he-thong`. `GET /api/v1/health` chỉ kiểm tra process, không phụ thuộc SQL Server. `GET /api/v1/health/ready` gọi Prisma singleton và query chỉ đọc `SELECT CAST(1 AS int) AS value` qua `PrismaMssql`; chỉ trả `ready/connected` sau khi query thành công.

Credential `DB_USER`/`DB_PASSWORD` chưa có → HTTP 503 `DATABASE_NOT_CONFIGURED`; lỗi kết nối/query → HTTP 503 `DATABASE_UNAVAILABLE`. Response không lộ connection string, SQL hoặc credential. Đây là connection readiness, chưa kiểm tra migration hay bảng nghiệp vụ. Backend vẫn có thể phục vụ liveness và frontend khi DB chưa cấu hình, nhưng không được báo tích hợp SQL Server PASS.

### 3.2. Database và catalog đã triển khai ở PROMPT 02

36 model bao phủ 25 bảng cốt lõi và các bảng hỗ trợ theo [DATABASE_DESIGN](DATABASE_DESIGN.md). Database thực có 36 bảng ứng dụng và `_prisma_migrations`, 50 FK NoAction, 88 CHECK, 9 filtered unique indexes và 9 trigger chống xóa lịch sử/tài chính. Money dùng Decimal(18,0), OrderItems giữ snapshot tên/giá, thời điểm tạo mặc định UTC `SYSUTCDATETIME()`. Không có Prisma enum/Json hoặc cascade paths.

5 API `categories`, `menu-items`, `menu-items/:slug`, `dining-areas`, `restaurant-tables` dưới `/api/v1` dùng repository Prisma thật, Zod validation, pagination/filter/sort có allowlist, DTO money là chuỗi và lỗi an toàn. Danh sách bàn chỉ là catalog bàn ACTIVE, chưa phải kiểm tra bàn trống theo thời gian. PROMPT 02 không có endpoint ghi; PROMPT 03 bổ sung đăng ký/xác minh như mục 3.3.

Seed insert-only chạy trong SERIALIZABLE transaction với `sp_getapplock`, dùng UUID ổn định, giữ bản ghi đã tồn tại và từ chối khóa demo bị dữ liệu ngoài seed chiếm. Hai lần seed đạt cùng 113 bản ghi: 3 roles, 3 users, 6 categories, 30 món, 30 ảnh placeholder, 3 khu, 20 bàn, 7 giờ và 11 settings. Bcrypt cost 12 dùng ba password riêng trong `.env`; chưa có email/phone verification giả hoặc giao dịch giả. Xem [SEED_DATA_GUIDE](SEED_DATA_GUIDE.md).

### 3.3. CUSTOMER registration/OTP đã có mã nguồn ở PROMPT 03

`POST /auth/register`, `/verify-otp`, `/resend-otp` và `GET /auth/verification-status` dưới `/api/v1` đi qua HTTP rate limiter, strict Zod và controller/service/repository. Client `/dang-ky` dùng React Hook Form/Zod, Axios thật; `/xac-thuc` đọc trạng thái API, gửi mã/gửi lại và countdown. Capability chỉ có trong sessionStorage, được gửi bằng body hoặc header X-Verification-Token, không trong URL. UI chưa coi dữ liệu lưu phía trình duyệt là bằng chứng đã xác minh.

Đăng ký chỉ nhận một email hoặc SĐT, normalize, bcrypt cost 12, luôn CUSTOMER; role/status/userId tự khai bị từ chối. User, challenge, outbox và consent audit được ghi cùng transaction SERIALIZABLE. SQL applock theo identity/IP/challenge được sort để serialize, unique filtered identity giữ lớp bảo vệ cuối; conflict/deadlock có retry hữu hạn. Re-register chỉ khôi phục capability cho CUSTOMER ACTIVE, chưa archive, có hash và chưa xác minh kênh đang đăng ký khi mật khẩu đã lưu khớp; không đổi tên/hash/profile, vô hiệu challenge REGISTER cũ cùng user/destination. Kênh khác có thể đã verified. Sai password, ADMIN/STAFF, account không hợp lệ hoặc kênh đó đã verified nhận challenge mồi không có user FK; mồi không sửa/xác minh account hoặc vô hiệu challenge của chủ tài khoản. Phản hồi cùng dạng để giảm account enumeration.

OTP 6 chữ số từ CSPRNG, 5 phút, tối đa 5 lần thử, cooldown 60 giây; SQL chỉ lưu HMAC-SHA256 có domain và challengeId. Xác minh đọc lại trong transaction và conditional update attempts/consumedAt. Phản hồi mã sai được trả sau transaction để đếm sai không rollback. Resend vô hiệu challenge cũ, tạo challenge/capability mới; cap sống tối đa một giờ. AuthAttempts giữ budget IP/định danh bền vững; HTTP limiter rẻ bảo vệ trước bcrypt/SQL. `ACTIVE` trong Users là trạng thái vận hành hiện hữu; verifiedAt còn NULL không đủ quyền giao dịch. Helper `assertVerifiedCustomer` kiểm role/status và verifiedAt; chưa cấp JWT/session ở PROMPT 03.

Outbox dùng bảng hiện có, không migration mới. OTP/destination được mã hóa AES-256-GCM với nonce ngẫu nhiên và associated data gắn event/challenge/expiry; payload không mã hóa chỉ giữ metadata challenge/channel. Register/resend trả 202 QUEUED cùng capability ngay sau commit, không chờ SMTP/provider; worker gửi bất đồng bộ và client poll status để đọc kết quả. Cách này tránh mất receipt khi SMTP timeout dài hơn timeout Axios. Worker claim SQL lease 120 giây, dùng attempts/leasedUntil làm fencing, retry tối đa 5 lần với backoff 5–60 giây, purge ciphertext sau success/expiry/consume/vô hiệu. Worker interval chống overlap trong process, xử lý một event mỗi lượt; CLI `npm run auth:outbox` chạy batch explicit. App startup không tự migrate/seed.

Outbox là at-least-once: process có thể chết sau khi provider chấp nhận nhưng trước SQL completion, dẫn đến retry trùng; stable SMTP Message-ID và lease giảm rủi ro, không bảo đảm exactly-once. `SENT` là SMTP/provider acceptance, không chứng minh user nhận OTP. Provider fixture chỉ được inject trong automated tests với NODE_ENV=test; không có env switch bật fake sender ở production. Mật mã dùng ba key độc lập ngoài DB; không đổi key khi còn envelope pending. Hướng dẫn và điều kiện external ở [AUTH_SETUP_WINDOWS](AUTH_SETUP_WINDOWS.md).

## 4. Ma trận module

Catalog đọc và Auth registration/OTP đã có mã nguồn; phần login/Google/session trong Auth, ghi/quản trị Menu và các module khác trong bảng là thiết kế tiếp theo.

| Module | Trách nhiệm | Phụ thuộc nghiệp vụ |
| --- | --- | --- |
| Auth | Đăng ký, OTP/email, mật khẩu, Google, session/refresh, chống brute-force | User, OAuthAccount, OTPVerification, RefreshToken, AuthAttempt, AuditLog |
| Menu | Danh mục, món, giá, trạng thái bán, tìm kiếm, ảnh | Category, MenuItem, MenuItemImage, UploadAsset |
| Booking | Khung giờ, sức chứa, giữ/phân bàn, chuyển trạng thái | DiningArea, RestaurantTable, Reservation, ReservationTable, User |
| Order | Tại bàn/mang về/giao hàng, snapshot giá, phí, chuyển trạng thái | Menu, Booking, Promotion |
| Promotion | Hiệu lực, điều kiện, hạn mức tổng và theo người | Order và redemption/hold |
| Payment | Tạo payment attempt, đối soát, IPN, xác nhận thủ công, hoàn tiền có chứng từ | Order, Promotion, PaymentEvent, Audit |
| Tracking | Lịch sử và sự kiện Socket.IO theo chủ sở hữu | Reservation, Order, OutboxEvent |
| Review | Chỉ đánh giá món/dịch vụ đã sử dụng; quản lý nội dung | Order COMPLETED thuộc khách; booking liên kết gián tiếp qua order |
| Reporting | Doanh thu đã thu, hoàn tiền, món bán chạy, Excel | Payment, Refund, OrderItem snapshot |

Service không gọi HTTP nội bộ để truy cập service khác. Controller tích hợp không tự sửa trạng thái qua repository bỏ qua luật nghiệp vụ.

## 5. Ranh giới tin cậy và luồng request

PROMPT 01 có giới hạn body, CORS allowlist, Helmet, request ID/logging, Zod cấu hình và middleware lỗi. Registration/OTP/outbox ở mục 3.3 đã có mã nguồn; JWT/RBAC và các luồng nghiệp vụ bên dưới vẫn cần triển khai/kiểm thử riêng, không được nghiệm thu chỉ bằng health API.

1. Request có request ID đi qua giới hạn body, CORS allowlist, kiểm tra nguồn và bảo vệ header.
2. Zod validate params/query/body; chuẩn hóa email/SĐT; từ chối trường không hợp lệ. Giá, vai trò, trạng thái tài chính không lấy theo giá trị tự khai từ client.
3. Auth xác minh access JWT đúng issuer/audience/expiry; kiểm tra trạng thái tài khoản và session khi cần thu hồi ngay. RBAC và kiểm tra quyền trên từng tài nguyên chạy tại server.
4. Service kiểm tra luật, mở transaction khi cần, gọi repository bằng **cùng transaction client**.
5. Transaction ghi bản ghi chính, history/audit, idempotency và outbox rồi commit. Lỗi rollback toàn bộ; không gửi SMTP hoặc gọi gateway khi đang giữ khóa SQL lâu.
6. API trả DTO chuẩn. Worker gửi thông báo sau commit; retry có backoff và khóa lease, hết lượt đưa vào trạng thái cần xử lý. Client hiển thị loading, rỗng, lỗi và cho phép thử lại phù hợp.

### Auth và phiên đăng nhập

- Seed và registration đều dùng bcrypt cost 12, không lưu mật khẩu rõ. Registration chặn quá 72 byte UTF-8 để tránh truncation. Nếu đổi sang Argon2id ở giai đoạn sau cần hỗ trợ hash hiện hữu hoặc nâng cấp rõ ràng.
- Access JWT thời hạn ngắn nằm trong bộ nhớ client. Refresh token opaque ngẫu nhiên đặt trong cookie `HttpOnly`, `Secure` ở production, `SameSite` phù hợp topology và đường dẫn auth. Chỉ lưu HMAC/hash của refresh token trong SQL.
- Refresh rotation trong transaction, phát hiện reuse thu hồi cả token family. Không lưu refresh token trong localStorage; logout và đổi/reset mật khẩu thu hồi session theo đặc tả.
- Endpoint dùng cookie có kiểm tra `Origin` và CSRF token; CORS credential chỉ cho origin được cấu hình. Dev HTTP mới cho phép cookie không Secure.
- OTP/link xác thực một lần, lưu HMAC/hash, giới hạn thử/gửi lại theo tài khoản và IP, hết hạn; log không ghi OTP, token, Authorization hay secrets.
- Challenge chỉ giữ HMAC nên worker không thể lấy lại OTP từ hash. Token/OTP cần gửi được lưu trong payload outbox mã hóa AEAD với khóa độc lập `OUTBOX_ENCRYPTION_KEY` (32 byte ngẫu nhiên dạng base64), nonce riêng và TTL không vượt challenge; không trả payload này qua API. Worker giải mã ngay trước gửi và xóa ciphertext khi gửi xong/hết hạn; retry không gia hạn challenge. Payload Socket.IO chỉ gồm trường công khai tối thiểu, không chứa secret.
- Brute-force giới hạn bền vững bằng dữ liệu SQL khi cần nhiều instance, không chỉ dựa vào bộ nhớ một tiến trình. Thông báo đăng nhập/reset tránh tiết lộ tài khoản tồn tại.
- Google authorization code với state, nonce khi dùng OIDC, PKCE và callback chính xác; xác minh issuer/audience/email_verified. Không tự liên kết tài khoản hiện hữu chỉ dựa vào email chưa xác minh.

### Booking và cạnh tranh

Khoảng đặt bàn là `[startsAt, endsAt)`; khoảng chiếm chỗ thực dùng `[occupiedFrom, occupiedUntil)` có cả buffer cấu hình. Chỉ trạng thái chiếm chỗ theo [DATABASE_DESIGN.md](DATABASE_DESIGN.md) được tính xung đột. Kiểm tra availability chỉ mang tính tham khảo, luôn kiểm tra lại khi ghi.

Transaction `SERIALIZABLE` lấy `sp_getapplock` với `LockOwner=Transaction` cho các khóa khu vực/ngày Việt Nam liên quan, theo thứ tự cố định; gồm cả ngày giao cắt khi qua nửa đêm. Trên cùng connection, đọc phân bổ bàn/sức chứa, kiểm tra overlap, ghi booking và allocation. Reschedule/reassign/cancel/expiry cũng theo cùng quy tắc khóa. Deadlock/timeout retry hữu hạn rồi trả lỗi có thể thử lại. Không coi unique `(tableId,startAt)` là đủ ngăn khoảng giờ chồng nhau.

### Order, khuyến mãi và thanh toán

- Server tính lại giá/khả dụng từ SQL, snapshot tên, giá, phí và mức giảm vào đơn. Đổi giá sau này không đổi đơn đã chốt.
- Hạn mức promotion có hold/consume/release trong transaction. Khóa thứ tự ổn định, kiểm tra cap sau khi khóa; retry cùng idempotency key không trừ lượt lần hai. Job hết hạn hold và IPN muộn tuân theo cùng luật đối soát.
- Tạo payment attempt/idempotency trong SQL trước, gọi provider sau commit, lưu phản hồi bằng transaction tiếp theo; request lỗi mạng giữ trạng thái cần query, không kết luận thất bại hoặc tạo thu tiền lần hai.
- IPN được xác minh chữ ký trên đúng chuẩn provider, merchant, currency, amount, transaction reference; khóa attempt/order, deduplicate event và cập nhật payment/order/history/outbox nguyên tử. Redirect browser chỉ hiển thị kết quả đọc từ server.
- Tiền mặt/POS/chuyển khoản: STAFF/ADMIN xác nhận có số tiền, mã/chứng từ và audit. Upload chứng từ hoặc khách bấm “đã chuyển” chỉ tạo yêu cầu kiểm tra. Không lưu PAN/CVV thẻ; POS là xác nhận giao dịch máy POS thực tế.
- Không đổi `SUCCEEDED` sang `FAILED` do callback cũ; hoàn tiền là quy trình riêng có bằng chứng hoặc phản hồi provider xác minh. Không ghi hoàn tiền chỉ để điều chỉnh báo cáo.

## 6. Dữ liệu và cấu hình

- Giá, tổng tiền và giảm giá dùng `Decimal(18,0)`; phần trăm dùng basis points hoặc Decimal có quy tắc làm tròn VND được đặc tả. API money là chuỗi chữ số; chỉ chuyển `Number` khi đã kiểm tra giới hạn nguyên an toàn và provider bắt buộc, không nhân/chia số thực tùy tiện.
- `datetime2` không chứa timezone nên convention UTC phải được áp dụng tại mọi đường ghi. Input có offset hoặc được server kết hợp ngày/giờ với timezone nhà hàng; client không tự suy ra múi giờ theo máy người dùng.
- Trạng thái và role là String + Zod + SQL CHECK khi phù hợp. Không khai báo Prisma enum cho SQL Server; dữ liệu JSON linh hoạt nếu cần lưu bằng NVARCHAR và validate vì connector không có kiểu Prisma Json tương đương.
- `.env.example` chỉ là mẫu không secrets; root `.env` được nạp có chủ đích ở API và `prisma.config.ts`, Vite dùng `envDir` trỏ root. Frontend chỉ được đọc `VITE_*` công khai; URL API hiện dùng biến `VITE_API_URL`, không đưa DB credential vào bundle.
- Runtime SQL Server dùng `DB_SERVER`, `DB_PORT`, `DB_NAME=MaisonDoreeDB`, `DB_USER`, `DB_PASSWORD`, `DB_ENCRYPT`, `DB_TRUST_SERVER_CERTIFICATE`. `DATABASE_URL` phục vụ CLI phải trỏ cùng server/port/database; không mặc định URL CLI tự thay thế các biến cấu hình adapter.
- Chính sách giờ mở cửa, thời lượng giữ bàn, thời hạn hủy, phí giao hàng và phục vụ cần chủ nhà hàng xác nhận. `BOOKING_DURATION_MINUTES=120` là giá trị đề xuất cấu hình, không phải dữ kiện đã được chấp thuận.

## 7. Prisma 7 và migrations

Manifest khóa exact **7.10.1** cho `prisma`, `@prisma/client`, `@prisma/adapter-mssql`; không dùng `@latest`. Metadata chính package 7.10.1 khai báo engine Node `^20.19 || ^22.12 || >=24.0`, nên Node **26.6.0** hiện có nằm trong dải package cho phép; đánh giá build/runtime vẫn dựa kết quả chạy thực tế. Kết luận này thay nhận định thận trọng ở PROMPT 00 dựa trên bảng system requirements chưa liệt kê rõ Node 26. [Metadata Prisma 7.10.1 trên npm registry](https://registry.npmjs.org/prisma/7.10.1).

Root dùng `prisma.config.ts` theo yêu cầu hiện tại. CLI Prisma 7.10 hỗ trợ tên này dù quickstart mới ưu tiên `prisma7.config.ts`. Schema ở `database/schema.prisma`, generator `prisma-client` ESM output `server/src/generated/prisma` với import `.js` cho build Node ESM. Config nạp dotenv theo root, ưu tiên `DATABASE_URL`, nếu trống thì dựng URL trong bộ nhớ từ `DB_*`; không cần ghi lại secret vào file. Khi chưa có credential, generate/validate vẫn thực hiện được. Runtime dùng `new PrismaMssql(config)` và Prisma singleton lazy, không tạo fallback database. [Quickstart SQL Server v7](https://www.prisma.io/docs/v7/prisma-orm/quickstart/sql-server).

Initial migration `202611260001_initial_restaurant_core` được sinh/review khi kiểm kê SQL mới xác nhận database trống, rồi áp dụng bằng `migrate deploy`. `database/migrations/migration_lock.toml` dùng tên provider nội bộ `mssql` mà CLI 7.10.1 đang cài yêu cầu; schema datasource giữ `sqlserver`. Lỗi P3019 lần đầu xảy ra trước DDL; đã kiểm tra database vẫn trống trước khi sửa lock và deploy thành công. Không sửa nội dung/checksum của migration đã áp dụng, không reset hoặc seed phá dữ liệu.

Deploy không dùng shadow database. PROMPT 02 kiểm tra SQL trên MaisonDoreeDB development đã được xác nhận, cô lập các probe bằng transaction rollback; không tự tạo DB khác. Nếu về sau dùng `SHADOW_DATABASE_URL` hoặc `TEST_DATABASE_URL`, chúng phải trỏ database chuyên dụng **khác hẳn** database ứng dụng. Bộ kiểm thử cạnh tranh lớn và diễn tập restore cần môi trường riêng. Production chỉ apply migration đã review và có quy trình backup, không dùng `migrate dev`. Chi tiết trong [DATABASE_MIGRATION_GUIDE](DATABASE_MIGRATION_GUIDE.md).

## 8. Giao diện và khả năng sử dụng

Design tokens: nâu gỗ `#38261F`, vàng đồng `#C6A667`, kem `#F7F1E8`, burgundy `#722F37`; kiểu chữ tiêu đề thanh lịch hỗ trợ tiếng Việt, font nội dung dễ đọc. Vàng đồng dùng làm điểm nhấn, kiểm tra contrast trước khi dùng cho chữ nhỏ. Logo riêng dạng asset thay được; ảnh có tỷ lệ nhất quán, kích thước responsive, alt và nguồn/quyền sử dụng được ghi nhận.

Desktop/tablet/mobile có navigation phù hợp, bàn phím và focus rõ, label/error gắn trường, không chỉ dùng màu để thể hiện trạng thái. Mọi CTA có hành vi thực hoặc trạng thái disabled kèm lý do; không hiển thị thanh toán thành công khi provider chưa xác minh. Trang nhân viên và admin dùng cùng design tokens, tối ưu bảng và thao tác nhanh nhưng vẫn kiểm tra quyền tại backend.

## 9. Upload, vận hành và quan sát

- STAFF không được upload tùy ý; quyền upload theo mục đích admin menu hoặc chủ đơn/chứng từ. Giới hạn số lượng/kích thước, kiểm tra magic bytes và MIME, chỉ cho định dạng ảnh đã duyệt, decode/re-encode để loại metadata, không nhận SVG tùy ý. Tên file UUID, không dùng đường dẫn client; chống path traversal và không execute file.
- Chứng từ riêng tư trả qua route có quyền; ảnh menu chỉ public sau duyệt. Có quy trình dọn orphan sau commit, không xóa file còn được tham chiếu.
- Log HTTP hiện chỉ có request ID, method, status và latency, không URL/query/header/body hoặc raw exception. Audit đăng ký/xác minh có metadata allowlist, không password/OTP/token; audit nghiệp vụ khác bổ sung theo module.
- Health liveness tách readiness SQL; timeout, giới hạn pool và graceful shutdown ở nền tảng. OTP worker có stop/drain khi server dừng; Socket sẽ được bổ sung theo vòng đời khi triển khai. Startup không tự seed/reset/migrate.
- SQL backup/restore, retention log/media và cơ chế restore kiểm thử tại PROMPT 17; không coi có file backup là đã kiểm tra phục hồi.

## 10. Chiến lược kiểm thử và cổng nghiệm thu

Vitest kiểm tra validation và hợp đồng HTTP hiện tại. PROMPT 02 có 60 tests thường và 30 kiểm tra SQL/API tích hợp: probes SQL rollback trên database development đã xác nhận, các route thật đối chiếu dữ liệu seed và nhánh adapter mất kết nối trả 503. Không dùng injected repository để thay bằng chứng SQL thật. Các kiểm thử luật giá/làm tròn, state machine/timezone, cạnh tranh booking, promotion cap, refresh rotation và IPN lặp/out-of-order sẽ bổ sung theo module; cần môi trường SQL test riêng cho các bộ kiểm thử lớn. Provider fixture không thay cho nghiệm thu sandbox thật.

UI/E2E kiểm tra 3 vai trò, ownership/IDOR, lỗi API, loading/rỗng, mobile/tablet/desktop, bàn phím và reconnect Socket.IO. Excel đối soát với payment/refund SQL và tránh công thức từ nội dung người dùng. Cổng môi trường ngoài thiếu credentials được ghi BLOCKED, không gộp vào PASS bằng mock.

PROMPT 00 chỉ nghiệm thu tài liệu; PROMPT 01 nghiệm thu nền tảng workspace/health, PROMPT 02 nghiệm thu schema/migration/seed/catalog trong phạm vi đã kiểm tra. PROMPT 03 đang được nghiệm thu logic/SQL/UI và external SMTP/SMS riêng; thiếu credential không được chuyển external sang PASS bằng fixture. Không suy ra toàn bộ 13 chức năng đã hoàn thành. PROMPT 04 chưa bắt đầu. Trạng thái và bằng chứng hiện tại nằm ở [PROGRESS.md](PROGRESS.md), [TEST_REPORT.md](TEST_REPORT.md) và [ROADMAP.md](ROADMAP.md).
