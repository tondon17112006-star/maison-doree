# Maison Dorée — Kế hoạch PROMPT 04

Cập nhật **29/11/2026**, múi giờ `Asia/Ho_Chi_Minh`. Trạng thái: **PLANNED ONLY / NOT_STARTED**. Tài liệu này chuẩn bị đăng nhập, quản lý phiên, Google OAuth và phân quyền; chưa tạo route, middleware, key, migration hoặc tài khoản mới. Chỉ triển khai khi người dùng giao PROMPT 04.

## 1. Điểm xuất phát và ranh giới

PROMPT 01–02 đã PASS. PROMPT 03 có đăng ký CUSTOMER, OTP, outbox và luồng Gmail SMTP → React OTP → SQL Server đã được xác minh. SMS còn `BLOCKED_EXTERNAL_CREDENTIALS`; kết quả visual tự động/thủ công phải đọc từ [PROGRESS](PROGRESS.md), [TEST_REPORT](TEST_REPORT.md) và checklist mới nhất, không suy ra PASS từ tài liệu kế hoạch.

Hiện `server/src/modules/auth/auth.routes.ts` chỉ có register, verify-otp, resend-otp và verification-status. `auth-rate-limit.ts` giới hạn HTTP; repository có transaction/applock và AuthAttempts. `assertVerifiedCustomer` là helper điều kiện đã xác minh, chưa phải middleware kiểm tra phiên đăng nhập. Chưa có login/refresh/logout/Google, JWT verification hoặc RBAC middleware được mount trong app.

Capability của PROMPT 03 chỉ cho thao tác với challenge. Không dùng nó làm access token, refresh token hoặc bằng chứng đã đăng nhập. Giữ nguyên các route/DTO, key OTP, SMTP sender, worker và tài khoản email đã xác minh; không chạy lại seed hay thay verifiedAt để kiểm thử login.

## 2. Schema hiện có và quyết định không migration

Đối chiếu source `database/schema.prisma` và `database/constraints.sql`:

| Model/bảng | Khả năng dùng trong PROMPT 04 |
| --- | --- |
| Role / Roles | code CUSTOMER/STAFF/ADMIN; FK từ Users, không nhận role từ client. |
| User / Users | Email/phone nullable với filtered unique indexes, passwordHash nullable, status ACTIVE/SUSPENDED, verifiedAt, failedLoginCount, lockedUntil, deletedAt; đủ cho password login và account gate. |
| RefreshToken / RefreshTokens | UUID id, userId, familyId, unique tokenHash, expiresAt, revokedAt, replacedById, lastUsedAt, userAgentHash/ipHash; đủ cho rotation chain và revoke family. Filtered unique replacedById đã có. |
| OAuthAccount / OAuthAccounts | Unique provider+providerSubject, userId; dùng GOOGLE + subject, không dùng email làm khóa provider. |
| OAuthFlow / OAuthFlows | stateHash, nonceHash, browserBindingHash, AEAD PKCE envelope, expiresAt/consumedAt; đủ cho flow một lần. |
| PasswordResetGrant / PasswordResetGrants | userId, unique tokenHash, expiresAt/consumedAt; đủ cho reset grant đã qua xác minh. |
| OTPVerification / OTPVerifications | Có purpose RESET_PASSWORD/LINK_CONTACT; tái sử dụng primitive crypto/locking có kiểm soát, không đổi nghĩa REGISTER. |
| AuthAttempt / AuthAttempts | Action LOGIN/OAUTH/RESET_PASSWORD đã hợp lệ trong SQL CHECK; budget và nhật ký xác thực không chứa định danh thô. |
| AuditLog / AuditLogs và OutboxEvent / OutboxEvents | Audit an toàn, envelope mã hóa và gửi thông báo sau commit; không lưu raw token trong JSON/audit. |

**Schema hiện có đủ cho thiết kế cơ bản dưới đây; chưa có lý do bắt buộc tạo migration.** Đây là kết luận từ source, không thay kiểm kê SQL trước khi triển khai. Giữ migration đã áp dụng bất biến; không reset, `db push` hoặc tạo initial migration khác.

Không có `tokenVersion`, bảng Session riêng hoặc csrfToken column. Không tái sử dụng `Users.version` làm auth epoch: trường này đang tăng khi xác minh/cập nhật và có ý nghĩa optimistic concurrency. Thiết kế kiểm tra family trong SQL và CSRF có ký không cần các cột mới. Nếu sau này cần session device metadata chi tiết, multi-key history hoặc cơ chế rotation idempotency khác, phải đề xuất migration bổ sung riêng, review và chờ quyền thực hiện.

## 3. Password login và quyền dùng tính năng

- Chuẩn hóa identifier bằng hàm email/SĐT hiện tại; input strict `{identifier,password}`, không nhận userId/role/status/verified flags. Hash bcrypt cost 12 hiện có được giữ; không tạo password cho account OAuth-only bằng đường đăng ký lại.
- Dùng dummy bcrypt hash cho identifier không tồn tại để giảm khác biệt thời gian. Sai credential trả thông báo 401 chung; không tiết lộ CUSTOMER/STAFF/ADMIN, email hoặc phone tồn tại. Giới hạn IP rẻ trước bcrypt và budget định danh/IP bền vững trong AuthAttempts.
- Sau khi credential đúng, kiểm tra deletedAt, SUSPENDED và lockedUntil. `ACTIVE` không đồng nghĩa đã xác minh. CUSTOMER cần ít nhất một verifiedAt hợp lệ trước khi nhận phiên dùng tính năng yêu cầu xác minh; tài khoản chưa xác minh chỉ được hướng dẫn về flow xác minh, không cấp giao dịch hoặc quyền staff.
- Cập nhật counters/lockout và ghi AuthAttempts trong transaction với khóa identity/IP theo thứ tự ổn định. Thất bại phải commit counter rồi mới trả lỗi. Ngưỡng, khoảng khóa và TTL là cấu hình được validate; không ghi password, token/hash hoặc raw contact vào log.
- STAFF/ADMIN chỉ dùng tài khoản do nội bộ cấp; login không thay role. Chính sách xác minh của tài khoản nhân viên cần quyết định rõ trước khi bật, không mặc định seed/demo đã đủ điều kiện production.

## 4. JWT access token và middleware

Đề xuất access token ngắn hạn theo biến `JWT_ACCESS_TTL_SECONDS` đã có trong mẫu; giá trị mẫu 900 giây vẫn cần được validate khi triển khai. Backend chọn một thuật toán ký cố định có allowlist, key ngẫu nhiên độc lập, kiểm tra issuer/audience/subject/expiry và loại token; không lấy thuật toán từ header để quyết định tùy ý, không chấp nhận `none` hoặc token sai mục đích. Các yêu cầu này phù hợp [JWT Best Current Practices, RFC 8725](https://www.rfc-editor.org/rfc/rfc8725.html).

Claims tối thiểu dự kiến: sub=userId, sid=familyId, jti ngẫu nhiên, iss/aud/iat/exp. Role trong token nếu có chỉ là hint; middleware lấy role/status/verifiedAt hiện tại từ SQL. Mỗi protected request kiểm tra chữ ký rồi xác nhận user còn hợp lệ và family của user có refresh leaf chưa revoke/hết hạn. Nhờ đó logout, suspend, đổi role hoặc password có thể thu hồi quyền mà không cần tokenVersion mới. Nếu DB không đọc được, fail closed 503, không tin JWT như fallback authorization.

Middleware tách rõ `requireAuth` → `requireRoles(...)` → điều kiện verified CUSTOMER/ownership ở service. Thiếu/sai phiên trả 401; phiên hợp lệ nhưng thiếu quyền trả 403. Dữ liệu actor lấy từ middleware, không từ body/query. Frontend giữ access token trong memory; không lưu refresh/access token trong URL hoặc localStorage. Sau reload chỉ dùng refresh flow có CSRF, không biến receipt OTP trong sessionStorage thành phiên login.

## 5. Refresh rotation, logout và thu hồi

Refresh token là opaque random token đủ entropy, chỉ gửi cookie HttpOnly. SQL giữ HMAC tokenHash bằng `REFRESH_TOKEN_HMAC_SECRET` độc lập với OTP/JWT keys. Cookie production dùng Secure, SameSite phù hợp origin và path `/api/v1/auth` bao trùm refresh/logout. CORS exact WEB_ORIGIN+credentials; kiểm tra Origin và CSRF cho các thao tác dùng cookie. Development localhost có cấu hình riêng, không làm yếu policy production.

Rotation dự kiến:

1. Hash cookie và tìm token để xác định family; client không được chọn familyId.
2. Mở SERIALIZABLE transaction, lấy applock theo family, đọc lại token/user và thời gian mới sau khi chờ.
3. Token hiện hành còn hợp lệ: tạo generation mới cùng family, revoke generation cũ, đặt replacedById/lastUsedAt và audit trong cùng commit. Chỉ gửi cookie/token response sau commit.
4. Token cũ đã revoke/được thay thế mà được dùng lại: thu hồi toàn family, từ chối request. Rotation và phát hiện replay dựa quan hệ token được lưu, theo hướng bảo vệ refresh token trong [OAuth Security BCP, RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html).
5. Logout revoke family hiện tại và xóa cookie bằng đúng thuộc tính/path. Logout-all/password reset/change revoke mọi family của user; middleware SQL chặn cả access token còn hạn của family đã revoke.

Chọn trước policy strict replay: hai refresh cùng cookie có thể khiến family bị revoke sau khi request thứ hai dùng token cũ. Frontend cần single-flight refresh, phối hợp nhiều tab và không retry refresh vô hạn. Mất response sau rotation có thể buộc login lại; không thêm grace window tùy tiện hoặc lưu raw refresh token để trả lại. Nếu muốn idempotent rotation/grace, phải thiết kế và review riêng.

TTL trượt của generation mới bị chặn bởi absolute family lifetime tính từ generation đầu; giữ root/chain đến hết replay retention, không xóa predecessor ngay sau rotation. Batch cleanup chỉ xử lý dữ liệu hết retention theo policy, không xóa audit hoặc revoke history còn cần. Không ràng buộc cứng phiên theo IP/UA vì mạng có thể đổi; hash các giá trị này chỉ hỗ trợ quan sát/risk policy đã chọn.

CSRF dự kiến dùng signed double-submit hoặc token có HMAC gắn pre-login browser binding/session family, kèm Origin allowlist và content type strict. GET csrf trả no-store; refresh/logout yêu cầu header CSRF phù hợp cookie. Cookie domain/path, WEB_ORIGIN và HTTPS triển khai phải được kiểm tra trên browser thật, không chỉ qua Supertest.

## 6. Google OAuth/OIDC và password recovery

Google dùng Authorization Code với PKCE S256, state, nonce và browser-binding cookie. Chỉ callback URL được đăng ký/allowlist; không redirect tới URL do client tùy chọn. OAuthFlow đã có chỗ lưu hash và AEAD PKCE verifier; không đưa verifier/client secret lên frontend. Claim/consume flow một lần trong transaction trước network exchange, purge envelope sau dùng/hết hạn; lỗi hoặc mất response cần bắt đầu flow mới, không dùng lại code.

Backend dùng thư viện xác minh OIDC/JWKS được duy trì và khóa phiên bản khi thực hiện; kiểm tra issuer, audience, chữ ký, exp, nonce và verified email. Google subject `sub` là định danh provider bền vững; email có thể thay đổi, không dùng làm khóa liên kết. Đây là các đặc tính được mô tả trong [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect).

OAuthAccount đã có thì dùng đúng user được liên kết và account gates. Tài khoản Google mới chỉ tạo CUSTOMER. Nếu email trùng account hiện hữu, không tự merge: cần login/reauth account đó rồi thực hiện link có CSRF/state riêng. Public OAuth không cấp STAFF/ADMIN. Không lưu Google tokens nếu chỉ cần đăng nhập; không trả chúng qua browser URL/log. Thiếu Google app/client secret/redirect thật thì integration Google giữ BLOCKED.

Password recovery dùng challenge RESET_PASSWORD và PasswordResetGrant một lần, có expiry/attempt budget, cùng nguyên tắc chống enumeration. Chỉ sau proof mới cấp grant; chỉ grant hợp lệ cho phép hash mật khẩu mới, consume grant và revoke sessions trong cùng transaction. SMTP đã PASS registration không tự chứng minh reset template/delivery hoặc reset UI đã PASS. Không dùng registration capability để đổi password; account OAuth-only phải qua quy trình đã được xác minh và chấp thuận.

## 7. API/UI dự kiến và thứ tự triển khai khi được giao

Các route dưới đây là kế hoạch tương ứng [API_SPEC mục 2.2](API_SPEC.md), **chưa có trong server hiện tại**:

| Nhóm | Route dự kiến / UI |
| --- | --- |
| Login/session | POST auth/login, GET auth/csrf, POST auth/refresh, auth/logout, auth/logout-all; GET /me; trang /dang-nhap và trạng thái phiên. |
| Google | GET auth/google/start/callback; link account chỉ sau authenticated reauthentication, không implicit merge. |
| Password | Flow request/confirm RESET_PASSWORD, POST auth/password/reset/change; trang quên/đặt lại mật khẩu. |
| Authorization | Middleware JWT+SQL session, role/verified/owner guards; frontend route guards chỉ hỗ trợ UX. |

Triển khai tăng dần trong module/session/repository riêng hoặc tách file mới bên cạnh auth hiện có: config/crypto validation → password login → refresh/logout/CSRF → guards/profile → reset → Google → UI/browser integration. Thêm route từng nhóm, giữ bốn route PROMPT 03 và DTO nguyên nghĩa. Không tự đổi schema/API công khai hoặc tái cấu trúc SMTP worker để tiện cho login.

## 8. Cổng kiểm thử và rủi ro triển khai

| Nhóm | Bằng chứng phải có trước PASS |
| --- | --- |
| Login | Email/SĐT đúng/sai, nullable hash, normalization, enumeration timing/response, lockout budget qua restart, unverified/suspended/deleted, không nâng role. |
| JWT/RBAC | Chữ ký sai, hết hạn, iss/aud/type/alg sai, role cũ sau đổi role, family đã revoke, owner/IDOR, 401/403 và DB unavailable fail closed. |
| Refresh | Hai connections thật: one-time rotation, replay revoke family, response mất, hai tab, expiry trong lúc chờ lock, rollback/deadlock/retry; không tăng số leaf không hợp lệ. |
| Cookies/CSRF | Browser localhost và HTTPS: cookie flags/path, Origin/CSRF sai bị chặn, CORS không wildcard, logout xóa đúng cookie, reload không lộ token. |
| Google | State/nonce/PKCE/browser binding sai, flow hết hạn/replay, code exchange lỗi, issuer/audience/email_verified, trùng email không merge, account suspend, flow Google thật khi có credential. |
| Reset | Generic response, OTP/grant sai/hết hạn/replay/concurrent consume, SMTP gửi thất bại không báo đã gửi, reset atomic và revoke mọi family. |
| Regression | Giữ 171 unit/contract + 30 regression SQL + 24 auth SQL ở mốc PROMPT 03; lấy số mới nhất từ TEST_REPORT nếu visual tests bổ sung. Giữ luồng Gmail OTP thật và dữ liệu người dùng đã xác minh. |

Các SQL mutation/concurrency tests cần môi trường test riêng hoặc harness rollback đã review; không chạy cleanup/reset trên dữ liệu thật để đạt test xanh. Browser fixture chỉ kiểm UI, provider giả chỉ kiểm logic. Không suy ra Google/SMS/reset delivery PASS từ unit tests. Log chỉ requestId/action/status và metadata đã lọc, không cookie/Authorization/password/OTP/token/hash hoặc raw provider response.

Trước khi bật các nhánh mới cần chốt TTL/lockout/retention, entropy và rotation key, HTTPS/cookie origin, Google app/consent/redirect, SMTP reset template và quy trình revoke. Không đổi key OTP/outbox đã có khi còn pending envelopes. Tài khoản runtime ít quyền, certificate hợp lệ, backup/restore và kiểm thử tải vẫn là cổng vận hành trước production.

## 9. Điều kiện sẵn sàng và hành động hiện tại

Về cấu trúc, **có thể triển khai PROMPT 04 trong nhánh/module riêng khi được yêu cầu**, không cần tạo lại database hay sửa migration cũ. Đó là khả năng tách phạm vi, không phải bảo đảm không có regression: chỉ merge/bật sau khi các gate ở trên và regression PROMPT 03 đạt. SMS chưa có credential không buộc sửa hoặc vô hiệu luồng email đã PASS; nhánh phone delivery/Google thiếu điều kiện phải ghi BLOCKED riêng.

Hiện tại chỉ bàn giao kế hoạch. **PROMPT 04 vẫn NOT_STARTED; chưa tạo JWT/refresh/login/Google endpoint, chưa cài SDK auth mới hoặc chạy migration.**
