# Maison Dorée — Đặc tả API

## Bổ sung quản lý nhân sự — 30/11/2026

- `GET /api/v1/admin/staff`: ADMIN, query q/roleCode(STAFF hoặc CUSTOMER)/status/page/pageSize; DTO không chứa hash/token, có trạng thái outbox lời mời.
- `POST /api/v1/admin/staff/invitations`: ADMIN + CSRF + adminPassword, fullName/email; chỉ tạo STAFF chưa xác minh/chưa có password; 202 QUEUED, 409 khi trùng email, không tự đổi quyền tài khoản hiện có.
- `POST /api/v1/admin/staff/:id/invitation`: ADMIN + CSRF + adminPassword/version; gửi lại tối đa 3 lần/giờ, cooldown 60 giây, mã cũ bị thu hồi.
- `PATCH /api/v1/admin/staff/:id`: ADMIN + CSRF + adminPassword/version/reason; fullName/status/roleCode(CUSTOMER hoặc STAFF). Không chạm ADMIN; cấp STAFF cần email đã xác minh và password. Thu hồi phiên/grant/invite, tăng version, audit.
- `POST /api/v1/auth/staff-invitation/accept`: CSRF + challengeId/verificationToken/code/password/confirmPassword, không nhận userId/role. OTP 15 phút, 5 attempts; capability gắn challenge/role, consume + verify email + hash password + audit atomic. Không cấp ADMIN qua lời mời.
- Bootstrap ADMIN **chỉ CLI thủ công**, không có HTTP endpoint; cần bằng chứng Gmail OTP thật + SMTP acceptance trước khi cấp ADMIN thật đầu tiên. [Quy trình và giới hạn](STAFF_MANAGEMENT.md).

Phần dưới giữ lịch sử đặc tả các giai đoạn; trạng thái nghiệm thu hiện hành xem PROGRESS/TEST_REPORT.

Ngày lập: 11/11/2026; cập nhật final acceptance PROMPT 03 ngày **27/11/2026**. Hai health endpoint ở mục 12, năm Catalog API chỉ đọc ở mục 1.1 và bốn endpoint đăng ký/xác thực CUSTOMER ở mục 2.1 đã có mã nguồn. Login/session/Google và các endpoint nghiệp vụ khác vẫn là hợp đồng cho các giai đoạn sau. Code/logic và SMTP/email end-to-end đã đạt kiểm thử; SMS còn BLOCKED_EXTERNAL_CREDENTIALS và visual QA đầy đủ còn BLOCKED_ENVIRONMENT nên chưa PASS toàn PROMPT 03. Bằng chứng chi tiết ở [TEST_REPORT.md](TEST_REPORT.md). Không dùng fake API cho luồng nghiệp vụ.

## 1. Quy ước chung

- Prefix `/api/v1`; JSON UTF-8, HTTPS khi triển khai. Frontend Axios gọi API, TanStack Query quản lý server state. REST là nguồn dữ liệu chuẩn; Socket.IO chỉ thông báo thay đổi đã commit.
- ID UUID; tiền là chuỗi chữ số nguyên VND (`"450000"`), không số float. Ngày giờ trả RFC3339 UTC `...Z`; đầu vào thời điểm phải có offset rõ ràng. Giao diện nhập theo `Asia/Ho_Chi_Minh`, không theo timezone máy chủ.
- Response thành công: `{ "data": ..., "meta": { "requestId": "..." } }`; list bổ sung `page`, `pageSize`, `total`, `totalPages`. Page mặc định 1, size 20, tối đa 100; sort/filter allowlist. Với `204` không trả body. Không lộ passwordHash, tokenHash, OTP hay PII của người khác.
- Lỗi: `{ "error": { "code": "VALIDATION_ERROR", "message": "Dữ liệu chưa hợp lệ.", "fields": { "partySize": ["Số khách phải lớn hơn 0."] } }, "meta": { "requestId": "..." } }`. Validation qua Zod trên params/query/body, reject mass assignment và role/status/amount không cho phép.
- HTTP: 400 input sai; 401 chưa đăng nhập/phiên hết hạn; 403 thiếu role hoặc chưa xác minh; 404 không tồn tại hoặc không được xem đối tượng của người khác; 409 xung đột trạng thái/hết bàn/quota/idempotency payload khác; 413 file quá lớn; 415 định dạng sai; 422 quy tắc nghiệp vụ; 429 rate limit; 503 DB/dịch vụ chưa cấu hình hoặc tạm không dùng được. Error code ổn định, message tiếng Việt.
- Quyền `PUBLIC`, `AUTH`, `CUSTOMER`, `STAFF`, `ADMIN`; CUSTOMER transactional routes yêu cầu identity email hoặc phone đã xác minh. STAFF/ADMIN phải có tài khoản được cấp nội bộ, không cho public đăng ký role. ADMIN có quyền nhân viên nhưng vẫn đi qua validation và audit. Tất cả `:id` private kiểm tra ownership/role ở service, không dựa UI.
- `Authorization: Bearer <accessJWT>` ngắn hạn; refresh token ngẫu nhiên lưu cookie HttpOnly+Secure, SameSite theo mô hình triển khai. Refresh cookie path phải bao trùm refresh/logout, ví dụ `/api/v1/auth`; không lưu refresh token localStorage. Access token giữ memory. CORS allowlist exact origin, credentials; refresh/logout kiểm tra Origin + CSRF token. Không đặt accessJWT trên URL.
- `Idempotency-Key` UUID bắt buộc với tạo booking/order/payment/refund và manual confirm; scoped theo actor+route, request hash. Replay cùng payload trả kết quả đã ghi; khác payload 409. Transaction ghi state và result cùng nhau; request đang xử lý trả conflict/retry hint; retention cấu hình và mô tả client retry.
- Update trạng thái sử dụng `version` số nguyên và `expectedStatus`; stale trả 409 `STALE_VERSION`. Chỉ cho phép transition của máy trạng thái trong [DATABASE_DESIGN.md](DATABASE_DESIGN.md).
- Log có requestId, status, latency, actorId sau auth; redact Authorization/cookie/password/code/contact và payload thanh toán. Lỗi server không trả stack/SQL.

### 1.1. Catalog API đã triển khai trong PROMPT 02

Các route dưới đây là public, chỉ đọc dữ liệu SQL Server bằng Prisma singleton và `@prisma/adapter-mssql` thật. Prefix trong bảng là đầy đủ. Không có POST/PATCH/DELETE catalog ở giai đoạn này; các route `/menu/*` ở mục 3 vẫn là thiết kế tương lai, không phải alias đã triển khai.

Nghiệm thu ngày 26/11/2026: cả năm route trả HTTP 200 với dữ liệu đã seed trong SQL Server (6 danh mục, 30 món, 3 khu vực, 20 bàn); readiness HTTP 200. Integration checks còn kiểm tra phân trang/filter, 400/404 và toàn bộ route trả 503 an toàn khi adapter mất kết nối. Chi tiết 30 integration checks PASS và 60 unit tests PASS nằm trong TEST_REPORT; không suy ra các API nghiệp vụ thiết kế bên dưới đã được triển khai.

Final acceptance đã chạy lại các kiểm tra trên và giữ nguyên contract/DTO. Review source không thấy input được nối vào SQL hoặc dữ liệu nhạy cảm trong DTO; trước khi public Internet cần bổ sung giới hạn tải/rate limit Catalog. Đây là phần việc vận hành tiếp theo, không mở rộng API trong PROMPT 02.

| Method / route | Query hợp lệ | Dữ liệu trả về |
| --- | --- | --- |
| GET `/api/v1/categories` | `page,pageSize,q` | `id,slug,name,description,sortOrder,isDemo`; chỉ danh mục active, chưa archive. |
| GET `/api/v1/menu-items` | `page,pageSize,q,categoryId,categorySlug,cuisineType,minPrice,maxPrice,isAvailable,sort` | `id,categoryId,slug,name,description,ingredients,cuisineType,price,imageUrl,isAvailable,isFeatured,isDemo,category:{id,slug,name}`; món chưa archive thuộc danh mục active, chưa archive. |
| GET `/api/v1/menu-items/:slug` | Không có query switch bổ sung | DTO món phía trên và tối đa 20 `images:{id,url,altText,sortOrder,isPrimary}`, sắp primary trước rồi sortOrder/id. Không có món hợp lệ trả 404 `MENU_ITEM_NOT_FOUND`. |
| GET `/api/v1/dining-areas` | `page,pageSize,q` | `id,code,name,description,sortOrder,isDemo`; chỉ khu vực active, chưa archive. |
| GET `/api/v1/restaurant-tables` | `page,pageSize,q,areaId,minCapacity` | `id,code,capacity,minPartySize,status,isDemo,area:{id,code,name}`; bàn status ACTIVE, chưa archive, thuộc khu vực active. Không trả reservation, người đặt hoặc thông tin thanh toán. |

Danh sách dùng `{data:[...],meta:{requestId,page,pageSize,total,totalPages}}`. `page` mặc định 1, trong 1–1.000.000; `pageSize` mặc định 20, tối đa 100. Trang không có kết quả trả mảng rỗng cùng tổng đếm thật; danh sách rỗng hoàn toàn có `totalPages=0`. Các query không trong allowlist, lặp trường thành mảng, UUID sai hoặc giá trị sai bị Zod từ chối HTTP 400 trước truy vấn SQL.

`q` được trim, dài 1–100 ký tự khi có. `minPrice/maxPrice` là chuỗi chữ số VND nguyên không âm, tối đa 18 chữ số, min không vượt max; repository dùng Prisma Decimal, response `price` luôn là chuỗi. `cuisineType`: ASIAN/EUROPEAN/FUSION/OTHER; `isAvailable`: chuỗi `true` hoặc `false`; `sort`: featured (mặc định), name_asc, price_asc, price_desc. Sort luôn có id làm tie-breaker; categories/areas còn dùng sortOrder, bàn theo code. Món tạm hết vẫn xuất hiện nếu không lọc `isAvailable`; API không giả là món đó đặt được.

`minCapacity` trong 1–100, lọc bàn có capacity lớn hơn hoặc bằng giá trị. `areaId/categoryId` phải là UUID. Slug request chỉ có chữ thường ASCII/số, phân tách bằng dấu gạch ngang, tối đa 160 ký tự; slug lưu trong schema có giới hạn cụ thể riêng. Trạng thái ACTIVE của bàn là khả năng vận hành, **không** phải kết quả availability theo ngày/giờ; booking còn cần transaction/locking ở giai đoạn đặt bàn.

Các bản ghi seed đồ án có `isDemo=true`, ảnh `/images/demo-dish.svg` và mô tả minh họa; API đọc chúng từ SQL Server, không hardcode mảng seed làm response. Không trả email, SĐT khách, passwordHash, token/OTP hash hoặc provider secrets. Lỗi kết nối/query trả HTTP 503 `DATABASE_UNAVAILABLE`; thiếu credential trả `DATABASE_NOT_CONFIGURED` với tên biến cần bổ sung. Chỉ mã driver allowlist/số lỗi SQL an toàn được đưa vào diagnostics, không raw error message hoặc connection string.

Ví dụ hợp đồng truy vấn (không phải bằng chứng đã tạo dữ liệu): `GET /api/v1/menu-items?categorySlug=mon-au&minPrice=100000&maxPrice=400000&sort=price_asc&page=1&pageSize=10`.

## 2. Xác thực và tài khoản — F01/F02

### 2.1. CUSTOMER registration và OTP đã triển khai trong PROMPT 03

Prefix đầy đủ là `/api/v1/auth`. Các endpoint công khai dưới đây chưa cấp phiên đăng nhập; verify/status/resend cần capability của chính challenge, không nhận userId, role hoặc destination mới để chọn tài khoản.

| Method / route | Input hợp lệ | HTTP và dữ liệu |
| --- | --- | --- |
| POST `/api/v1/auth/register` | Body strict `{fullName,email?,phone?,password,confirmPassword,acceptTerms:true}`; đúng một email hoặc phone. | 202 ngay sau commit với deliveryStatus QUEUED và receipt/capability; không chờ network provider. Trước khi ghi SQL, kênh gửi phải được cấu hình; thiếu cấu hình trả 503. |
| POST `/api/v1/auth/verify-otp` | Body strict `{challengeId,verificationToken,code}`; code đúng 6 chữ số. | 200 khi OTP đúng, chưa dùng/hết hạn và gắn với CUSTOMER hợp lệ. Trả trạng thái verified; không trả access/refresh token. |
| POST `/api/v1/auth/resend-otp` | Body strict `{challengeId,verificationToken}`. | 202 QUEUED ngay sau commit với challengeId/capability mới; challenge cũ bị vô hiệu. Worker gửi sau, client đọc kết quả qua verification-status. |
| GET `/api/v1/auth/verification-status` | Query strict `challengeId` UUID; header `X-Verification-Token` bắt buộc. Không truyền token trong URL. | 200 với trạng thái của challenge được cấp quyền; không trả token mới hoặc dữ liệu tài khoản. |

Response vẫn dùng `{data:{...},meta:{requestId}}`. DTO chung: `challengeId`, `channel` (EMAIL/SMS), `maskedDestination`, `expiresAt`, `resendAfter` (UTC ISO), `deliveryStatus` (QUEUED/SENT/FAILED/EXPIRED), `verified` và `message` tiếng Việt. Chỉ register/resend trả thêm `verificationToken`. Token này là bearer capability HMAC giới hạn trong một challenge, sống tối đa một giờ; nó không phải OTP, JWT đăng nhập hoặc quyền thao tác booking/order. Frontend lưu receipt trong sessionStorage, không lưu mật khẩu/OTP, không đưa capability vào query string và chỉ hiển thị thành công theo response API.

`fullName` được trim, dài 2–150 và từ chối markup/control characters. Email được trim/lowercase, tối đa 320 ký tự. SĐT di động Việt Nam được bỏ dấu phân cách thông thường, đổi đầu 0 thành +84 và kiểm tra định dạng `+84[35789]` cùng 8 chữ số tiếp theo. Mật khẩu dài ít nhất 12 ký tự, tối đa 72 ký tự và 72 byte UTF-8, có chữ thường/hoa/số; xác nhận phải khớp, không tự trim mật khẩu. Server luôn dùng bcrypt cost 12 và role CUSTOMER; trường ADMIN/STAFF/status/verifiedAt/userId từ client bị strict validation từ chối. Đồng ý điều khoản phiên bản 26/11/2026 được ghi vào AuditLogs cho tài khoản mới.

Email/SĐT đã tồn tại vẫn có receipt cùng dạng phản hồi. Trường hợp khôi phục khi mất capability: CUSTOMER ACTIVE, chưa archive và chưa xác minh **kênh đang đăng ký** được cấp challenge mới gắn cùng tài khoản chỉ khi password hash có sẵn và mật khẩu khớp. Kênh khác có thể đã được xác minh; không đổi password hash, tên hoặc profile. Các challenge REGISTER cũ cùng user/destination bị vô hiệu. Sai mật khẩu, ADMIN/STAFF, tài khoản không hợp lệ hoặc kênh đó đã xác minh đi qua challenge mồi `userId=null`; mồi không sửa/xác minh account và không làm lộ role. Một yêu cầu không chứng minh được mật khẩu không vô hiệu challenge hợp lệ của chủ tài khoản. Không dùng status để tra cứu contact công khai. Tài khoản mới có trạng thái vận hành ACTIVE theo schema nhưng verifiedAt còn NULL; `assertVerifiedCustomer` yêu cầu CUSTOMER ACTIVE và ít nhất một kênh xác minh thật. PROMPT 03 chưa cấp phiên login hoặc tự kích hoạt giao dịch.

OTP được tạo bằng CSPRNG, 6 chữ số, TTL 300 giây; SQL chỉ giữ HMAC-SHA256 gắn challengeId. Có tối đa 5 lần thử; đếm sai được commit ngay cả khi API trả lỗi. Gửi lại chờ tối thiểu 60 giây; challenge mới thay OTP cũ. Transaction SERIALIZABLE lấy các applock theo thứ tự cố định, kiểm tra lại challenge và dùng conditional update khi consume, tránh hai request cùng dùng OTP. Unique filtered email/phone ở SQL là lớp bảo vệ đăng ký trùng bổ sung; deadlock/serialization conflict được retry hữu hạn.

Thời hạn OTP/capability được kiểm tra bằng timestamp mới sau khi chờ khóa và các truy vấn budget. Conditional update còn yêu cầu expiresAt lớn hơn thời điểm chấp nhận, attempts chưa vượt ngưỡng và consumedAt NULL; không xác minh mã đã hết hạn trong lúc request phải chờ. Các regression cases cho hai điểm chờ đã PASS.

Giới hạn HTTP rẻ trước hash/SQL: tối đa 30 requests/phút/IP cho nhóm auth, không tin X-Forwarded-For tùy ý. AuthAttempts lưu hash định danh/IP với các budget bền vững:

| Action | Một IP trong 15 phút | Một định danh trong 1 giờ |
| --- | ---: | ---: |
| REGISTER | 10 | 3 |
| OTP_REQUEST | 20 | 5 |
| OTP_CONFIRM | 50 | 20 |

User/challenge/outbox/audit được ghi cùng transaction; provider được gọi sau commit. Nội dung OTP và destination chỉ có trong envelope AES-256-GCM; metadata công khai của outbox chứa challenge/channel. Worker claim lease 120 giây có fencing bằng attempts/leasedUntil, tối đa 5 lần gửi với backoff 5–60 giây; purge ciphertext sau gửi, consume, hết hạn hoặc vô hiệu. SQL outbox tránh mất yêu cầu sau commit, nhưng crash sau provider chấp nhận trước khi đánh dấu SQL vẫn có cửa sổ gửi lại. Đây là at-least-once với stable SMTP Message-ID và retry hữu hạn, không cam kết exactly-once delivery.

`QUEUED` là đang chờ; `SENT` chỉ có nghĩa SMTP/provider đã chấp nhận, chưa chứng minh inbox/điện thoại nhận được; `FAILED` là lần gửi lỗi được lưu để retry; `EXPIRED` là không tiếp tục dùng/gửi mã cũ. Không trả OTP, password hash, HMAC, raw provider response hoặc secrets. Auth response có Cache-Control no-store, Referrer-Policy no-referrer; log không chứa body/header/query.

| Lỗi | HTTP | Ý nghĩa |
| --- | ---: | --- |
| VALIDATION_ERROR | 400 | Body/query hoặc trường strict chưa hợp lệ. |
| OTP_INVALID / OTP_UNAVAILABLE / OTP_EXPIRED | 400 | Mã sai, bị dùng/vô hiệu/hết lượt hoặc hết hạn; không xác minh account. |
| VERIFICATION_NOT_FOUND | 404 | Capability sai/hết hạn, challenge không có hoặc không được phép. |
| OTP_RESEND_COOLDOWN / AUTH_RATE_LIMITED | 429 | Chờ cooldown hoặc budget; HTTP limiter có Retry-After. |
| AUTH_NOT_CONFIGURED / INTEGRATION_NOT_CONFIGURED | 503 | Thiếu key hoặc cấu hình kênh; chỉ tên biến thiếu được phép trả. |
| AUTH_BUSY / DATABASE_UNAVAILABLE | 503 | Lock/DB tạm không sẵn sàng; không lộ SQL/connection string. |

Register/resend luôn trả receipt QUEUED sau commit, giữ capability trước khi worker gọi SMTP/provider; không để timeout network làm mất receipt trong khi SQL đã tạo tài khoản. Worker cập nhật SENT/FAILED/EXPIRED và client poll verification-status; lỗi gửi không được báo thành SENT. SMTP/SMS thật chỉ nghiệm thu khi có credential/địa chỉ nhận kiểm soát và bằng chứng tương ứng. Ngày 27/11, SMTP/email đã PASS luồng thực tế: outbox được SMTP chấp nhận, người dùng xác nhận nhận thư và nhập OTP trên React; SQL emailVerifiedAt được đối chiếu. SMS vẫn `BLOCKED_EXTERNAL_CREDENTIALS`; xem [AUTH_SETUP_WINDOWS](AUTH_SETUP_WINDOWS.md) và TEST_REPORT mới nhất. Provider fixture chỉ dùng automated tests, không được bật bằng config production.

Bằng chứng lần đăng ký email thật: outbox gửi một attempt, lastErrorCode NULL, dispatchedAt trước thời điểm consume; ciphertext/nonce/authTag được purge. Challenge REGISTER/EMAIL consumed một lần và CUSTOMER có version 2, emailVerifiedAt tương ứng; audit có AUTH.REGISTER và AUTH.VERIFY_CONTACT. Đây là bằng chứng cho flow đã quan sát, không mở rộng thành bảo đảm exactly-once khi process chết hoặc nghiệm thu visual desktop/mobile.

CLI `npm run auth:delivery:check` chẩn đoán cấu hình và SMTP connectivity khi đủ credential, không phải endpoint đăng ký. Cờ `-- --send-email` gửi email kiểm tra không có OTP tới AUTH_TEST_EMAIL do người vận hành kiểm soát; acceptance của email này không thay bằng chứng inbox hoặc xác minh OTP trên React. Script không gửi SMS thật.

Final acceptance 27/11: 171 unit/contract tests, 24 auth SQL integration checks và 30 regression checks PASS, 0 FAIL. SQL probes dùng database thật và rollback, provider được kiểm soát trong automated tests; không tính chúng là delivery thật. Sáu DOM/axe tests PASS trong phạm vi ARIA/keyboard/labels; chưa chứng minh responsive layout hoặc contrast. Các route auth đã được nối vào Axios thực; kiểm tra live cho role injection/capability nhận lỗi backend đúng, không tạo user hay gửi email. Chi tiết các cổng BLOCKED/NOT_RUN ở TEST_REPORT.

### 2.2. Login, phiên và xác minh bổ sung — thiết kế PROMPT 04 trở đi

Các route dưới đây chưa được triển khai trong PROMPT 03; hai route verification tổng quát là thiết kế cho reset/link contact, không phải alias của verify-otp/resend-otp.

| Method / route | Quyền | Request/response chính |
| --- | --- | --- |
| POST `/auth/verification/request` | PUBLIC/AUTH | `{destination,channel,purpose}`; chống dò account, rate limit theo IP+destination, cooldown. REGISTER/RESET_PASSWORD/LINK_CONTACT phải có ngữ cảnh phù hợp. |
| POST `/auth/verification/confirm` | PUBLIC/AUTH | `{challengeId,code}`; verify hash, expiry, attempts và consume một lần; REGISTER đánh dấu contact verified; RESET_PASSWORD trả reset grant ngắn hạn một lần, không cấp full session. |
| POST `/auth/login` | PUBLIC | `{identifier,password}` email/phone; generic 401 khi sai; rate limit + backoff/lockout; trả `{accessToken,expiresIn,user}` và refresh cookie. Chưa verified trả lỗi có cách gửi lại challenge, không mở giao dịch. |
| GET `/auth/google/start` | PUBLIC | Khởi tạo OAuth authorization code, state/nonce/PKCE theo provider; redirect cố định đã allowlist. Thiếu config 503 `INTEGRATION_NOT_CONFIGURED`. |
| GET `/auth/google/callback` | PUBLIC/provider | Validate state, code, issuer/audience/nonce, verified email; đổi code server-side; tạo/link account theo quy tắc an toàn; không tự merge email tùy ý. Redirect frontend route cố định, không mang token trong URL; session lấy qua refresh. |
| GET `/auth/csrf` | PUBLIC | Cấp CSRF token ràng buộc cookie/session cho endpoints sử dụng refresh cookie. |
| POST `/auth/refresh` | Cookie+CSRF | Rotation một lần, trả access token mới/cookie mới; reuse revoke family. |
| POST `/auth/logout` | Cookie+CSRF | Revoke session/family hiện tại, xóa cookie đúng options; 204 idempotent. |
| POST `/auth/logout-all` | AUTH | Revoke mọi refresh session của user, 204; kiểm soát access token còn hạn bằng token version/session check theo kiến trúc. |
| POST `/auth/password/reset` | Reset grant | `{resetToken,newPassword}`; grant đã xác minh, một lần; hash password, revoke sessions atomically; không nhận userId để chọn tài khoản. |
| POST `/auth/password/change` | AUTH | `{currentPassword,newPassword}`; xác minh mật khẩu hiện tại hoặc quy trình reauthentication tương đương cho OAuth; hash mới, revoke phiên cũ; không cho chỉ cung cấp userId. |
| GET `/me` | AUTH | Profile của phiên hiện tại, verification flags, role; không secrets. |
| PATCH `/me` | AUTH | `{fullName}` và fields allowlist; đổi email/phone phải qua challenge liên kết riêng, không đánh dấu verified từ body. |

Các luồng reset/link contact, login/refresh/Google tương lai phải giữ nguyên nguyên tắc hash/HMAC, rate limit, transaction và kiểm tra ownership; không suy ra đã có chỉ từ schema hoặc bốn route ở mục 2.1. Socket outbox chỉ chứa metadata tối thiểu không secret. Tài khoản bị suspend không login hoặc refresh được khi module đó được triển khai.

## 3. Thực đơn công khai — F03/F04

| Method / route | Quyền | Query/response chính |
| --- | --- | --- |
| GET `/menu/categories` | PUBLIC | Danh mục active theo sortOrder, id/name/slug/description. |
| GET `/menu/items` | PUBLIC | `q,categoryId,cuisineType,minPrice,maxPrice,page,pageSize,sort`; min/max là chuỗi VND nguyên, min <= max; q trim giới hạn độ dài; sort name_asc/price_asc/price_desc/popular. Chỉ món active không archived, `isAvailable` trả để UI hiển thị hết món. |
| GET `/menu/items/:slug` | PUBLIC | Chi tiết món/ảnh/allergens/price/availability/category/rating summary; 404 archived. |
| GET `/menu-items/:slug/reviews` | PUBLIC | Đã triển khai PROMPT 11: chỉ PUBLISHED, phân trang, tổng số/điểm trung bình, không contact/PII. |
| GET `/restaurant` | PUBLIC | Tên/logo/địa chỉ/contact/giờ mở cửa công khai, khu vực active, booking policy và phương thức thanh toán đã được bật. Không secrets/config nội bộ. |

Ví dụ `GET /api/v1/menu/items?q=cá&cuisineType=ASIAN&minPrice=100000&maxPrice=500000&sort=price_asc&page=1&pageSize=20`. Empty trả `data: []`, total 0; không trả lỗi hay tự chèn dữ liệu mẫu.

## 4. Đặt bàn và lễ tân — F05/F10

| Method / route | Quyền | Request/response chính |
| --- | --- | --- |
| GET `/reservations/availability` | PUBLIC | `startsAt,partySize,areaId?`; thời điểm có offset, duration server cấu hình; trả slot/area available, endsAt, booking policy; không tiết lộ khách/bàn người khác. Availability không giữ chỗ, chỉ giải phóng PENDING hết hạn sau hủy nguyên tử dưới khóa đã commit. |
| POST `/reservations` | CUSTOMER | `{startsAt,partySize,areaId,contactName,contactPhone,note?}` + idempotency; server chọn bàn khả dụng trong SQL transaction; 201 reservation với code/status/version và `holdExpiresAt` khi PENDING. TTL hữu hạn từ cấu hình, không nhận TTL do client tự chọn. |
| GET `/me/reservations` | CUSTOMER | `status,from,to,page,pageSize`; chỉ của mình. |
| GET `/reservations/:id` | Owner/STAFF/ADMIN | Booking và status history được phép xem; customer không thấy PII khách khác. |
| PATCH `/reservations/:id` | Owner/STAFF/ADMIN | `{startsAt?,partySize?,areaId?,note?,version}`; trước cutoff và trạng thái cho phép; khóa cả interval/area cũ+mới; server phân bàn lại; không cho khách tự gửi tableId. |
| POST `/reservations/:id/cancel` | Owner/STAFF/ADMIN | `{reason,version}`; cutoff/customer state áp dụng, staff override cần reason+audit; không tự hủy order đã paid. |
| GET `/staff/reservations` | STAFF/ADMIN | Ngày VN `date=YYYY-MM-DD`, `areaId,status,q,page,pageSize`; xử lý server chuyển ngày VN thành khoảng UTC. |
| POST `/staff/reservations` | STAFF/ADMIN | `{customerId?,source,startsAt,partySize,areaId,contactName,contactPhone,note?}`; account customer được chọn hợp lệ hoặc walk-in/phone với customerId NULL và contact snapshot; cùng kiểm tra capacity/overlap, audit actor; không tạo user giả hoặc gắn verified giả. |
| PATCH `/staff/reservations/:id/status` | STAFF/ADMIN | `{status,expectedStatus,version,reason?}`; confirm/seat/complete/no-show theo transition; confirm PENDING kiểm tra holdExpiresAt dưới cùng khóa, expired trả 409 `RESERVATION_HOLD_EXPIRED` sau hủy nguyên tử có history. |
| PATCH `/staff/reservations/:id/table` | STAFF/ADMIN | `{tableId,version,reason}`; đúng capacity/khu vực, khóa cũ+mới và overlap; trả areaId mới nếu đổi khu vực. |
| GET `/staff/table-board` | STAFF/ADMIN | `startsAt,endsAt,areaId?`; occupancy theo bàn, chỉ dữ liệu cần cho tác nghiệp. |

Ví dụ payload tạo đặt bàn (thời điểm minh họa cho hợp đồng, không phải dữ liệu đã tạo):

```json
{
  "startsAt": "2026-12-01T19:00:00+07:00",
  "partySize": 4,
  "areaId": "11111111-1111-4111-8111-111111111111",
  "contactName": "Nguyễn An",
  "contactPhone": "+84901234567",
  "note": "Ưu tiên chỗ yên tĩnh."
}
```

Nếu duration cấu hình 120 phút, API trả `startsAt: "2026-12-01T12:00:00.000Z"`, `endsAt: "2026-12-01T14:00:00.000Z"`. Backend kiểm tra tương lai, giờ hoạt động, closure, khoảng đặt tối đa và buffer snapshot (đề xuất 0 phút ban đầu); khoảng chiếm chỗ có buffer dùng cho overlap/khóa. PENDING có `holdExpiresAt` UTC từ TTL cấu hình; expiry worker hoặc bước tạo mới dưới cùng applock chuyển CANCELLED reason `HOLD_EXPIRED`, giữ history và chỉ sau commit mới nhả bàn. Hai request cùng bàn chỉ một được cấp nếu không còn bàn khác; bên còn lại 409 `RESERVATION_UNAVAILABLE`, không trả 201 rồi mới phát hiện trùng. Khách walk-in không đăng nhập chỉ do staff xử lý; không tự cấp customer history/review dựa trên số điện thoại khai báo.

## 5. Đơn hàng ba hình thức — F06

| Method / route | Quyền | Request/response chính |
| --- | --- | --- |
| POST `/orders/quote` | CUSTOMER | `{type,items:[{menuItemId,quantity,note?}],promotionCode?,deliveryAddress?,reservationId?,tableId?}`; tính tiền/availability từ DB, trả breakdown và điều kiện; chưa tạo đơn/giữ mã. |
| POST `/orders` | CUSTOMER | Quote input + contact + idempotency; server tính lại giá/discount/phí, kiểm tra delivery zone hoặc table ownership, transaction tạo order/items/promo reservation; 201. |
| GET `/me/orders` | CUSTOMER | Phân trang/filter status/type/from/to của mình. |
| GET `/orders/:id` | Owner/STAFF/ADMIN | Snapshot items/totals, fulfillment/payment summaries, status history; không provider secrets. |
| POST `/orders/:id/cancel` | Owner/STAFF/ADMIN | `{reason,version}`; theo cutoff/trạng thái; thanh toán thành công đòi nghĩa vụ refund được xử lý, không đánh dấu đã hoàn khi chưa đảo tiền. |
| GET `/staff/orders` | STAFF/ADMIN | `status,type,from,to,page,pageSize`, lọc bảng bếp/lễ tân. |
| POST `/staff/orders` | STAFF/ADMIN | Tạo đơn tiếp nhận tại quầy/bàn cho customerId hợp lệ hoặc khách vãng lai customerId NULL; input món/type/contact/source, giá server tính; cùng transaction/idempotency; không cho tự đặt giá/trạng thái đã thu. |
| PATCH `/staff/orders/:id/status` | STAFF/ADMIN | `{status,expectedStatus,version,reason?}`; validate transition theo loại đơn; commit history+outbox. |

`OrderSummary`: `{id,code,type,status,paymentStatus,items,subtotal,discountAmount,taxAmount,serviceFeeAmount,deliveryFeeAmount,totalAmount,currency,version,createdAt}`. Amount mọi cấp đều chuỗi. Client không được chọn unitPrice, discountAmount, taxRate, customerId hay paymentStatus. Thay đổi món sau khi xác nhận cần thao tác nghiệp vụ riêng, không cho PATCH total tùy ý. DINE_IN qua bàn đang được phân hợp lệ; QR table id đơn thuần không chứng minh quyền đặt vào hóa đơn của bàn.

## 6. Khuyến mãi — F13

| Method / route | Quyền | Request/response chính |
| --- | --- | --- |
| POST `/promotions/validate` | CUSTOMER | `{code,items,type}` hoặc `orderId` thuộc mình; trả eligibility/discount/breakdown, không trừ lượt. Không tiết lộ quota cá nhân khác. |
| GET `/admin/promotions` | ADMIN | `q,isActive,page,pageSize`; quota reserved/redeemed cho quản trị. |
| POST `/admin/promotions` | ADMIN | `{code,name,discountType,discountValue,maxDiscountAmount?,minimumOrderAmount,startsAt,endsAt,totalUsageLimit?,perCustomerLimit?,categoryIds?}`; thời gian có offset, validate percent/quota; 201 và audit. |
| GET `/admin/promotions/:id` | ADMIN | Chi tiết cấu hình và thống kê tổng, không xuất PII không cần thiết. |
| PATCH `/admin/promotions/:id` | ADMIN | Fields allowlist+version; không đổi công thức của redemption đã snapshot; không hạ quota thấp hơn đã giữ/dùng. |
| POST `/admin/promotions/:id/archive` | ADMIN | `{version,reason}`; ngừng áp mới, không xóa lịch sử. |

PERCENT `discountValue` là integer basis point, ví dụ 1000 = 10%; FIXED là chuỗi VND nguyên. Zod discriminated union theo discountType. Điều kiện phạm vi món ban đầu chỉ theo `categoryIds`; không thêm điều kiện theo item riêng hoặc loại đơn trong PROMPT 00. Một đơn một mã trong phạm vi ban đầu; chỉ create order mới giữ quota transactionally, trạng thái redemption và release theo [DATABASE_DESIGN.md](DATABASE_DESIGN.md).

## 7. Thanh toán và đối soát — F07

| Method / route | Quyền | Request/response chính |
| --- | --- | --- |
| POST `/orders/:id/payments` | Owner CUSTOMER/STAFF/ADMIN | `{method}` + idempotency; đọc total chưa thu từ DB, không nhận amount client; tạo attempt PENDING/PROCESSING. Online trả provider redirectUrl hợp lệ hoặc pending; manual trả hướng dẫn thật đã cấu hình. |
| GET `/payments/:id` | Owner/STAFF/ADMIN | `{id,orderId,method,status,amount,currency,merchantReference,paidAt?}`; customer chỉ xem của mình. |
| POST `/staff/payments/:id/confirm` | STAFF/ADMIN | `{version,bankReference?,terminalReference?,evidenceAssetId?,note}` + idempotency; chỉ CASH/POS/BANK_TRANSFER; kiểm tra bằng chứng theo phương thức và audit actor; transaction chống double collection. |
| POST `/payments/webhooks/vnpay` | Provider | Canonical signed callback theo tài liệu provider tại giai đoạn integration; xác minh signature/merchant/reference/amount/currency, dedup, trả ACK đúng giao thức. Nếu provider yêu cầu GET IPN, expose GET handler tương ứng với cùng verification; chốt trong PROMPT 11. |
| POST `/payments/webhooks/momo` | Provider | Raw/body canonical signature đúng giao thức, merchant/ref/amount/currency verified; event idempotent; không bearer user. |
| GET `/payments/return/:provider` | PUBLIC | Chỉ route nhận redirect, validate safe navigation, hiển thị trạng thái đã đọc từ DB; không tự đánh dấu SUCCEEDED. |
| POST `/admin/payments/:id/reconcile` | ADMIN | `{reason}`; truy vấn provider bằng server credential rồi áp kết quả xác minh; audit; không cho admin nhập status SUCCEEDED cho online. |
| POST `/admin/payments/:id/refunds` | ADMIN | `{reason}` + idempotency; toàn phần, kiểm tra số đã thu/chưa hoàn; gọi adapter provider hoặc tạo nghĩa vụ hoàn thủ công; trả 202 nếu chưa xác minh. |
| POST `/admin/refunds/:id/confirm` | ADMIN | `{evidenceAssetId,reference,note,version}`; chỉ hoàn manual đã thực hiện; online cần kết quả provider, không cho confirm từ ảnh tùy ý. |

Ví dụ initiation body `{ "method": "MOMO" }`. Nếu thiếu merchant credential hoặc public callback HTTPS: trả 503 `INTEGRATION_NOT_CONFIGURED`, giữ nghĩa vụ/order nhất quán; **không** tạo callback mẫu thành công. API không cung cấp endpoint công khai `mark-paid`. Cấu trúc webhook chi tiết phải lấy từ tài liệu VNPay/MoMo chính thức và khóa trong PROMPT 11; ví dụ ở tài liệu này không phải giao thức ký chữ ký của provider.

Một lần online request timeout không có nghĩa chưa thu; giữ PROCESSING/chờ xác minh và đối soát reference trước retry attempt. PROCESSING → CANCELLED chỉ dựa trên kết quả hủy đã được provider xác minh; không chuyển hủy vì timeout cục bộ hay browser đóng tab. Callback khoản thu đến muộn sau FAILED/CANCELLED phải lưu bằng chứng và được reconcile có kiểm tra chữ ký/query, số tiền, reference và audit; không bỏ khoản thu hoặc tự xác nhận từ trình duyệt. Webhook amount VNPAY có đơn vị provider riêng phải chuyển đổi exact theo hợp đồng, không mặc định mọi provider dùng VND nguyên. Paid state và tổng thu do backend quyết định, không do query string `success=true`.

## 8. Theo dõi trực tiếp — F08

- Socket.IO handshake truyền access token trong auth payload; xác minh JWT/session/account. Server tự join `user:<id>` và rooms staff/ADMIN theo role, không cho client tùy chọn room người khác. Khi token hết hạn/revoke phải reauth hoặc disconnect; đổi role không giữ room cũ.
- Events server: `reservation.updated`, `order.updated`, `payment.updated`; payload `{eventId,aggregateId,status,version,occurredAt}` tối thiểu, không full contact/address. Event từ outbox sau commit; consumer dedup theo eventId và bỏ version cũ.
- Client invalidate TanStack Query rồi GET endpoint có authorization; reconnect/mất event dùng refetch/polling có backoff. Socket chỉ là tăng độ mới, không thay REST persistence hay xác nhận thanh toán.
- Khách chỉ xem history của mình qua routes ở trên. STAFF nhận booking/order board, ADMIN có thêm thông báo quản trị. Không broadcast payment/địa chỉ khách toàn bộ phòng công khai.

## 9. Đánh giá — F11

Đã triển khai/kiểm thử SQL Server + React trong PROMPT 11 ngày 01/12/2026. Các route bên dưới có prefix `/api/v1`. UI CUSTOMER tại `/tai-khoan/don-hang/:id` và `/tai-khoan/danh-gia`, ADMIN `/quan-tri/danh-gia`.

| Method / route | Quyền | Request/response chính |
| --- | --- | --- |
| GET `/orders/:id/reviews` | Owner CUSTOMER | Eligibility COMPLETED, thời hạn sửa và các mục món/dịch vụ được đánh giá, kèm review hiện tại. |
| POST `/orders/:id/reviews` | Owner CUSTOMER | `{reviewType,rating,comment,orderItemId?}`; order COMPLETED của mình; DISH phải item thuộc order, SERVICE không item; 1–5, comment 5–2000 ký tự/plain text; unique theo khách/đối tượng; 201, mặc định PENDING. |
| PATCH `/reviews/:id` | Owner CUSTOMER | `{rating,comment,version}` trong 168 giờ mặc định (`REVIEW_EDIT_WINDOW_HOURS`, 1–720); không đổi customer/order/item; quay lại PENDING, tăng version và audit. |
| GET `/me/reviews` | CUSTOMER | Đánh giá của mình gồm trạng thái moderation. |
| GET `/menu-items/:slug/reviews` | PUBLIC | PUBLISHED của món, `{data,total,averageRating,page,pageSize}`; điểm null khi chưa có đánh giá; người viết có nhãn chung, không PII. |
| GET `/reviews/service` | PUBLIC | PUBLISHED dịch vụ; cùng response/summary như review món. |
| GET `/admin/reviews` | ADMIN | `moderationStatus=PENDING/PUBLISHED/REJECTED/HIDDEN`, `reviewType=DISH/SERVICE`, `rating=1..5`; có thông tin khách chỉ cho ADMIN. |
| PATCH `/admin/reviews/:id/moderation` | ADMIN | `{moderationStatus,reason?,version}` PUBLISHED/REJECTED/HIDDEN; REJECTED/HIDDEN yêu cầu lý do 5–500 ký tự; không sửa rating/nội dung khách; audit before/after/actor/reason. |

Danh sách hỗ trợ `page` (1–100000), `pageSize` (1–50, mặc định 10); public chỉ nhận pagination. Strict body/query, CSRF trên writes, tài khoản đang hoạt động/đã xác minh, RBAC và kiểm owner từ SQL. Lỗi 400 validation, 401 chưa xác thực, 403 sai quyền/CSRF, 404 không có quyền sở hữu/không tồn tại, 409 trùng/stale/chưa COMPLETED/hết thời hạn sửa, 429 rate limit. SQL Serializable + application locks và unique indexes/version bảo vệ cạnh tranh; create/edit có budget bền vững 20 lần/giờ/tài khoản cho từng loại thao tác. Render text an toàn, không HTML tùy ý. Rating summary chỉ tính PUBLISHED, mỗi bản ghi đúng một lần; sửa/ẩn/từ chối loại ngay khỏi summary.

## 10. Quản lý thực đơn, ảnh, khu vực và người dùng — F09

| Method / route | Quyền | Request/response chính |
| --- | --- | --- |
| GET/POST `/admin/menu/categories` | ADMIN | List gồm archived; create `{name,slug,description?,sortOrder}`. |
| PATCH `/admin/menu/categories/:id` | ADMIN | Fields allowlist+version; archive phải xử lý món còn active rõ ràng. |
| GET/POST `/admin/menu/items` | ADMIN | List/filter; create `{name,slug,categoryId,description,cuisineType,price,imageAssetId?,allergens?,isAvailable}`; price chuỗi VND. |
| PATCH `/admin/menu/items/:id` | ADMIN | Fields allowlist+version, audit; giá mới chỉ ảnh hưởng order sau, giữ snapshot cũ. |
| POST `/admin/menu/items/:id/archive` | ADMIN | `{reason,version}`; ngừng bán, không xóa orderItem. |
| POST `/admin/uploads/images` | ADMIN | multipart `file`; allowlist JPEG/PNG/WebP, magic-byte check+decode/re-encode, giới hạn byte/kích thước, tên random, storage ngoài executable path; 201 asset id/public URL an toàn. |
| GET/POST `/admin/areas` | ADMIN | Khu vực hoạt động/archive. |
| PATCH `/admin/areas/:id` | ADMIN | `{name?,description?,isActive?,version}`; không phá booking tương lai. |
| GET/POST `/admin/tables` | ADMIN | `{areaId,code,capacity,minPartySize}`; capacity > 0. |
| PATCH `/admin/tables/:id` | ADMIN | Có version; thay capacity/area/isActive tuân booking lock và kiểm tra booking bị ảnh hưởng. |
| GET/PATCH `/admin/settings` | ADMIN | Allowlist giờ mở cửa, closure, booking policies, fees; không trả/ghi secrets provider qua API; thay đổi audit. |
| GET `/admin/users` | ADMIN | Phân trang lọc role/status/search, PII cần thiết. |
| PATCH `/admin/users/:id/role` | ADMIN | `{role,version,reason}`; ngăn tự loại ADMIN cuối cùng; revoke sessions khi đổi quyền. |
| PATCH `/admin/users/:id/status` | ADMIN | `{status,version,reason}`; suspend revoke sessions; không xóa dữ liệu giao dịch. |

Uploads evidence thanh toán phải private: `POST /staff/uploads/payment-evidence` STAFF/ADMIN với cùng kiểm tra file; URL tải có authorization hoặc signed URL ngắn hạn. Không dùng ảnh menu công khai cho chứng từ có PII. Link asset chỉ hợp lệ khi READY và actor có quyền sử dụng. Rate limit/upload quota; Multer limits không thay thế kiểm tra nội dung.

## 11. Doanh thu và Excel — F12

| Method / route | Quyền | Query/response chính |
| --- | --- | --- |
| GET `/admin/reports/revenue` | ADMIN | `fromDate,toDate,groupBy=day|month`; ngày VN bao gồm hai đầu theo ngày, convert thành UTC [from00:00,nextDayAfterTo00:00); trả grossCollected,refunded,netRevenue,paidOrderCount cùng định nghĩa. |
| GET `/admin/reports/top-items` | ADMIN | Cùng range, `limit` bounded; quantitySold,quantityRefunded,netQuantity,itemRevenue từ snapshot, không giá menu hiện tại. |
| GET `/admin/reports/export.xlsx` | ADMIN | Cùng filters, response đúng MIME xlsx+Content-Disposition, ExcelJS; khoảng tối đa cấu hình/chunk phù hợp; không dùng CSV trá hình. |

Revenue theo payment/refund đã xác minh, không tính PENDING/FAILED và không cộng nhiều lần theo PaymentEvent. Hoàn tiền ngày khác phản ánh kỳ hoàn, kèm liên kết order để đối soát. Bộ lọc cùng nghĩa giữa dashboard/Excel; ghi múi giờ, thời gian xuất, filter và tổng ở workbook. Ô text từ khách được ghi kiểu string, không formula; xử lý formula injection. Tránh join items×payments nhân doanh thu.

## 12. Health, cấu hình ngoài và quan sát

Hai endpoint hiện tại dùng đầy đủ prefix `/api/v1` dưới đây. Đây là API nền tảng thật; kết quả lần chạy thực tế xem TEST_REPORT/PROGRESS. Các ví dụ mô tả hợp đồng, không phải kết quả kết nối database đã được chứng minh.

| Method / route | Quyền | Hành vi |
| --- | --- | --- |
| GET `/api/v1/health` | PUBLIC | HTTP 200 khi process phục vụ request: `{data:{status:"ok",service:"maison-doree-api",timestamp,uptimeSeconds},meta:{requestId}}`. Không kiểm tra DB/provider; không suy ra toàn hệ thống đã sẵn sàng. |
| GET `/api/v1/health/ready` | PUBLIC, dữ liệu tối thiểu | Query chỉ đọc `SELECT CAST(1 AS int) AS value` qua Prisma Client singleton + adapter MSSQL với DB_NAME `MaisonDoreeDB`. Chỉ HTTP 200 `{data:{status:"ready",database:"connected"},meta:{requestId}}` sau query thành công; HTTP 503 khi thiếu cấu hình hoặc không kết nối/query được. |

Các lỗi readiness có cùng envelope `{error:{code,message},meta:{requestId}}`. `DATABASE_NOT_CONFIGURED` báo thiếu tài khoản kết nối, `DATABASE_UNAVAILABLE` báo không kết nối/query được; message tiếng Việt có hướng xử lý chung và không lộ server, SQL, password hoặc URL. Readiness PROMPT 01 chỉ kiểm tra **kết nối database**, chưa kiểm tra migration, bảng RestaurantSetting hoặc schema nghiệp vụ. Khi bổ sung migration readiness ở PROMPT 02 phải cập nhật hợp đồng và test tương ứng.

Client dùng `VITE_API_URL=http://localhost:3000/api/v1`, không dùng URL giả hay hardcode kết quả health. Trang `/he-thong` gọi cả hai endpoint bằng Axios/TanStack Query, có trạng thái tải, lỗi và retry; HTTP 503 của DB phải hiển thị chưa sẵn sàng. Liveness vẫn HTTP 200 khi DB thiếu cấu hình để phân biệt process đang chạy với database chưa sẵn sàng.

SQL Server, SMTP, Google OAuth, SMS, VNPay, MoMo đều cấu hình env server; frontend chỉ biến `VITE_*` công khai. Integration chưa cấu hình trả capability disabled/lỗi rõ; UI giải thích và không tạo nút gây hiểu lầm. Secret không được đưa vào `/restaurant`, settings, bundle hoặc log.

## 13. Checklist kiểm thử hợp đồng dự kiến

1. Vitest kiểm tra Zod, normalize identity, tiền/rounding, VN↔UTC, transition, canonical signature adapter bằng vector chính thức.
2. Supertest trên Express app dùng SQL Server test DB: CRUD persisted, pagination/empty/error, 401/403/404 owner isolation, mass assignment, CSRF/CORS/rate limit, upload invalid, token rotation/replay.
3. Test concurrency booking/promotion/payment trực tiếp SQL Server thật với nhiều requests; không thay DB bằng mock để tuyên bố đạt điều kiện này.
4. Online sandbox: webhook hợp lệ/sai chữ ký/sai amount/ref/duplicate/out-of-order, initiation timeout/reconcile, refund được provider xác nhận. Thiếu credential → ghi BLOCKED.
5. Browser nghiệm thu responsive desktop/tablet/mobile: mỗi CTA có route/action thật, loading/empty/error rõ; live event và reconnect không rò dữ liệu; Excel tải được, mở đúng và khớp số liệu.

Đây là tiêu chí nghiệp vụ dự kiến. PROMPT 01 chỉ kiểm thử foundation/health theo phạm vi được giao; unit test có readiness probe giả để kiểm tra nhánh lỗi không thay cho kết nối SQL Server thật. Bằng chứng lệnh và giới hạn nghiệm thu hiện tại nằm trong [TEST_REPORT.md](TEST_REPORT.md) và [PROGRESS.md](PROGRESS.md).
