# TEST REPORT — Maison Dorée

## Final staging preparation + GitHub publication — 09/12/2026

- **161 targeted tests PASS/0 FAIL cuối**: server **153** trong 9 files (staging/render/environment/session security/session redirect/Auth service/Auth validators/STAFF security/Mailjet), React **8** trong `config/staging-demo.test.tsx`. Unit/HTTP fixtures không kết nối SQL/providers. Lượt đầu STAFF security phát hiện guard dùng NODE_ENV không nhất quán; đã sửa dùng env đã xác thực, focused 44 PASS rồi final server 153 PASS. Kiểm reset/verify/resend OTP, Google callback/start/link, invite route variants, upload503, unknown role401/403, strict role injection và no-verification bypass.
- `npm run lint`, `npm run typecheck`, `npm run build` **PASS**; không migration/seed hoặc SQL mutations trong hooks, chỉ Prisma generate + frontend/backend compile. Source portability **82 files/352 imports, 0 case/Windows-runtime issues**. Linux thực NOT_RUN_ENVIRONMENT; frontend bundle ~1077 kB vẫn technical debt. [Logs](../artifacts/staging-demo/final-server-tests.log), [build](../artifacts/staging-demo/final-build.log).
- Giữ bằng chứng **33/33 password login/RBAC/rotation/logout + SQL audit PASS** đã có; không chạy lại các kiểm thử ghi SQL hoặc gửi email. Production yêu cầu origin HTTPS không loopback, malformed origin không lộ giá trị, STAGING không được chạy thiếu demo flag. Không HTTP cấp ADMIN; bootstrap là CLI local-only có proof Gmail, không đổi source nghiệp vụ đã PASS.
- Git fetch xác nhận main đồng bộ trước commit, repo **PRIVATE**, 0 repository push hooks/0 recorded deployments. Full Git history scanner có **4 false positives đã đối chiếu**: `.env.cloud.example`, `.env.render.example`, `SETUP_WINDOWS.md` là password trống; `auth.validators.test.ts` là literal test policy mật khẩu. Không sửa history để che cảnh báo. Index được kiểm lại trước commit; không private env/hash/token/backup. Commit/push main và remote SHA được xác nhận trong báo cáo bàn giao, không force push hoặc hosting deployment.

## STAGING 3 tài khoản — 09/12/2026

- **TRANSFER/SQL PASS**: `demo:accounts:check` → `demo:accounts:apply -- --apply --confirm <đích cloud>:THREE_OWNED_DEMO_ACCOUNTS` → `demo:accounts:verify`. Cloud từ 0 thành 3 Users ACTIVE/verified thật/`isDemo=false`, một mỗi role, hash bcrypt/timestamps khớp local; UUID cloud mới và FK `roleCode → Roles.code`. Backup AES-256-GCM trước ghi, 3 import audits, không overwrite identity khác, không chép quan hệ/khách khác. OTP=0, RefreshTokens=0, OAuth=0, Orders=0, Payments=0 sau import (trước login). Hai migrations, `.env`, `.env.cloud`, schema và selected local Users giữ nguyên. [Apply](../artifacts/staging-demo/apply-report.json), [Verify](../artifacts/staging-demo/verify-report.json).
- **98 PASS/0 FAIL cuối**: server 90 (`deployment/staging.test.ts`, Auth service, session security và Mailjet regression liên quan), React 8 (`config/staging-demo.test.tsx`). Kiểm exact 3-ID/target allowlist, fail closed khi production/demo config sai, chặn seed/unverified/deleted/suspended/non-selected users, service/backend flags chặn gửi/reg/reset, hash/role export allowlist, chống overwrite, HTTPS frontend config và UI tạm ngừng. Provider/DB fixture tests được ghi rõ; không lấy fixtures thay SQL evidence. Không chạy suite cũ/Playwright.
- `demo:check`: **23/23 PASS**, compiled production app dùng SQL cloud thật, không workers/providers/write, `.env` local không load; readiness 200, 3 usable accounts, allowlist chặn người khác, API register/resend/reset/invite503, anonymous role401, cookie Secure/HttpOnly/None. Booking/Order policies DEMO hiện có hợp lệ trong STAGING; production bình thường vẫn chặn; settings/migration checksums trước/sau không đổi. [Report](../artifacts/staging-demo/readonly-report.json).
- `lint`, `typecheck`, `build` **PASS**; frontend build riêng với `VITE_STAGING_DEMO=true` và URL HTTPS synthetic cũng PASS, output chỉ trong artifacts, không thay build local/khẳng định có host thật. Bundle lớn vẫn technical debt. PowerShell 5.1 secure-input helper đã kiểm parser và UTF-8 stdin, không lưu/echo mật khẩu.
- **CLOUD PASSWORD AUTH = PASS, 33/33 checks**: user chạy `Test-StagingDemoLogin.ps1` và nhập mật khẩu thật cho cả ba vai trò (11:46–11:47, 09/12/2026 Asia/Ho_Chi_Minh). Compiled production API trên máy local kết nối SQL cloud: password login/me đúng role, CUSTOMER/STAFF/ADMIN nhận 200/403 theo quyền, refresh rotation, logout và token bị thu hồi401. Backup mã hóa trước login; không đọc SQL local và protected files không đổi. [Report](../artifacts/staging-demo/login-report.json).
- Đối chiếu SQL cloud độc lập bằng SELECT **PASS**: mỗi role có đúng 1 LOGIN AuthAttempt thành công, 1 audit `AUTH.LOGIN`, 1 audit `AUTH.LOGOUT`, 2 RefreshTokens tạo trong lượt test và **0 active tokens**; tổng 6 token đã thu hồi. Orders/Payments/OTP vẫn 0, không sao chép lịch sử local. [SQL evidence](../artifacts/staging-demo/login-sql-evidence.json). Không nhập/đoán mật khẩu từ hash, không chạy lại 98 targeted/23 read-only checks đã PASS. Đây chưa phải browser login trên Render/Vercel.
- `.env.render` đã chuẩn bị cloud credentials/3 ID, JWT riêng staging thay mới do xuất hiện trong IDE context; `.env` local không đổi. Mailjet **DEFERRED trong demo**, flags khóa thao tác cần mail và upload mới, giữ code OTP và các kênh đã có. Render/Vercel **NOT_DEPLOYED**; cần origins thật và kiểm browser cross-site cookies/refresh/realtime sau cấu hình, không tự deploy khi còn blocker. [Hướng dẫn](STAGING_DEMO.md).
- Secret audit trên diff và file mới **PASS**: không có secret private hoặc email đầy đủ của 3 tài khoản; Gitleaks **0 findings**. `.env.demo-accounts`, `.env.demo-backup`, `.env.render`, `.env.cloud`, backups/artifacts đều ignored; không schema/migration diff. `git diff --check` PASS; không commit/push.

## Mailjet HTTPS OTP — 09/12/2026

- **55 PASS / 0 FAIL**: `npm run test --workspace @maison-doree/server -- src/modules/messaging/mailjet.test.ts src/modules/messaging/otp-outbox.test.ts src/modules/auth/auth.service.test.ts`. 25 Mailjet tests kiểm config, Basic auth/HTTPS, template đăng ký/reset/mời STAFF, receipt đúng người nhận, response lỗi/thiếu ID/Sandbox, timeout/redaction, không SMTP fallback; outbox integration dùng HTTP + in-memory DB fixtures kiểm retry/cooldown/claim đồng thời/expiry/5 lần thử và không SENT khi bị từ chối. Không phải SQL integration mới, không gửi email thật từ tests. 21 outbox + 9 Auth service regression giữ PASS.
- `npm run lint`, `npm run typecheck`, `npm run build:render` **PASS**; generate/tsc backend, không DDL/DML. [Logs tests/lint/typecheck/build](../artifacts/mailjet/). Không chạy suite cũ/Playwright.
- `npm run mailjet:check` **PASS**: credentials HTTPS và sender chính xác Active, chỉ GET. `npm run mailjet:probe -- --allow-send --to-sender` chạy **đúng 1 lần sau khi user cho phép**, bị Mailjet từ chối `MAILJET_AUTH_FAILED`; không receipt, không claim SENT/delivery, không chạy lại. `npm run mailjet:sandbox` không phát thư xác nhận **HTTP 401 / mj-0001**, tài khoản tạm khóa, cần Mailjet Support hỗ trợ. **REAL_SEND=BLOCKED_PROVIDER_ACCOUNT; Inbox/React verification=NOT_RUN**. [Check](../artifacts/mailjet/check-report.json), [Probe](../artifacts/mailjet/probe-report.json), [Sandbox](../artifacts/mailjet/sandbox-report.json).
- `npm run check:render` **PASS checks / BLOCKED deploy**, compiled production API + SQL SmarterASP chỉ đọc qua TLS, readiness **200**, PORT/0.0.0.0/CORS/401/cookie checks giữ PASS; 37 bảng counts/settings/migration history và protected files trước/sau giữ nguyên, workers không chạy. [Evidence](../artifacts/render/readonly-report.json). Không sửa SQL local/cloud hoặc migrations; SMTP local giữ nguyên.
- Còn thiếu `.env.render`: `WEB_ORIGIN`, `DB_USER`, `DB_PASSWORD`; Mailjet vars có đủ, không in secret. 20 policies DEMO, upload durability, cloud account onboarding/Google/browser thực và Linux runtime vẫn chưa đạt production. Không deploy hoặc commit/push; thao tác tiếp theo ở [Mailjet setup](MAILJET_SETUP.md) và [Render guide](RENDER_DEPLOYMENT.md).
- Rà soát 15 file thay đổi: không có giá trị secret từ các file env private, các file private/artifacts được ignored, schema/migrations không diff. Gitleaks có 1 cảnh báo đã kiểm tra là false positive: `DB_PASSWORD` trống trong `.env.render.example` nối sang dòng `DB_ENCRYPT`; không có credential thật. `git diff --check` PASS.

## Render Free backend preparation — PASS checks / BLOCKED deploy, 07/12/2026

Ghi nhận lịch sử; kết quả email mới nhất là mục Mailjet 09/12 ở trên.

- **47/47 targeted tests PASS** (`deployment/render.test.ts`, `validators/environment.test.ts`, `modules/session/session.security.test.ts`): PORT priority, production bind/default development, invalid ports/proxy bounds, Secure+None requirements, OAuth cookie stays Lax, refresh scope, exact-origin CORS/CSRF, unauthorized role, trusted hop chống spoof leftmost IP; regression JWT expiry/type/alg/issuer/audience và Google token crypto fixtures. Không chạy SQL/Playwright suites cũ, không login Google thật trên Render.
- `npm run lint`, `npm run typecheck`, `npm run build:render` **PASS**; Prisma 7.10.1 generate + tsc server, không DDL/DML. `check:server-portability`: **79 files/332 relative imports, 0 case/Windows subprocess issues**. Linux thực **NOT_RUN_ENVIRONMENT**, WSL/Docker không có; không giả báo Linux deploy PASS.
- `npm run check:render`: compiled **production** app + runtime Prisma singleton đọc SmarterASP qua TLS, health/ready **200**, bind 0.0.0.0/PORT preference, local dotenv không load, CORS exact/credentials + hostile Origin403, public admin API401, Secure/HttpOnly/None CSRF. Không import server entry/start workers (tránh write DB), không gọi mail/SMS. So sánh 37 bảng counts, settings và migration history trước/sau **giữ nguyên**, hash `.env`/`.env.cloud`/schema/migrations không đổi. [JSON](../artifacts/render/readonly-report.json), lint/typecheck logs cùng thư mục ignored.
- **BLOCKED thực:** user xác nhận chưa có email HTTPS credentials/domain/provider; adapter SMTP giữ nguyên, API email transport mới NOT_IMPLEMENTED. SQL read-only thấy **20 DEMO policy keys**, Booking/Orders production còn bị chặn. Uploads đang lưu disk, Free không persistent disk. Origin/callback/browser cross-site session/Google, cloud ADMIN onboarding và Socket.IO từ Render thực NOT_RUN. Đã chuẩn bị 5 khóa production độc lập trong `.env.render` ignored, không sao chép password/tài khoản local. [Hướng dẫn](RENDER_DEPLOYMENT.md). Không tạo Render service hoặc deploy; chỉ source/config an toàn được chuẩn bị để push.

## SQL Server Cloud — CLOUD_DATABASE_DEPLOYMENT PASS, 05/12/2026

- `cloud-config.test.ts`: **14 PASS/0 FAIL**, không kết nối DB; kiểm target/override local, TLS/certificate flags, tên biến thiếu, credential format/quote `#`, redaction, SQL error codes và 27 settings demo không credential. `tsc -p scripts/tsconfig.json --noEmit` và ESLint trên các file cloud mới PASS; không chạy suite cũ.
- `npm run cloud:preflight`: sau khi người dùng sửa quoting, **PASS**; đúng `db_ad1e64_maisondoreedb`, server `sql8010`, version `16.0.4145.4`, TCP/SQL authentication, TLS encrypt=true/trustServerCertificate=false, quyền DDL/schema/metadata/DML đủ và 0 bảng thực trước migrate. ELOGIN cũ đã giải quyết, không bypass TLS.
- `cloud:migrate -- --apply --confirm <đích>` dùng Prisma validate/migrate deploy/status **PASS**: 2 migration/checksum đúng, 37 bảng, không pending/failed; không SQL rời hoặc CREATE DATABASE. [Migration report](../artifacts/cloud-sql/migrate-report.json), [preflight](../artifacts/cloud-sql/preflight-report.json).
- `cloud:seed -- --apply --confirm <đích>` **PASS**: lần 1/lần 2 cùng **126 rows** = 3 Roles, 6 Categories, 30 MenuItems, 30 Images, 3 Areas, 20 Tables, 7 Hours, 27 Settings; snapshot toàn bộ rows/timestamps sau lần 2 giống hệt. Cùng lệnh đã chạy verifier SQL thật: đủ 36 model tables + history; **50 FK NoAction, 88 CHECK trusted/enabled, 9 filtered unique indexes, 9 enabled history triggers**; Reviews default PENDING; 2 migration hashes khớp source. Tất cả 28 bảng ngoài seed đều **0 rows**, không tài khoản/password/OTP/token/giao dịch local được import. [Seed/verification report](../artifacts/cloud-sql/seed-report.json).
- Readiness **HTTP 200** qua health router hiện có + SELECT 1 SQL cloud thật trong harness local tách biệt; không phải URL Render đã host. `.env`, schema, constraints, migrations và root Prisma config giữ nguyên; `localDatabaseContacted=false`. Không chạy lại suite cũ hoặc seed/verification đã PASS; seed command đã bao gồm verifier đầy đủ. Policies DEMO được verifier xác nhận còn **BLOCKED_CONFIGURATION cho Booking/Orders production**, không tự phê duyệt. Chưa Render/Vercel/Git push lượt cloud. Xem [cloud guide](CLOUD_SQLSERVER_DEPLOYMENT.md).

## PROMPT 15 — Restaurant Settings Admin, FULL_PASS local, 05/12/2026

- Targeted **15 server + 9 React tests PASS/0 FAIL**: strict fields/confirmation/revision, mã/sức chứa/status SQL, 7 thứ không trùng, giờ qua đêm/biên đóng cửa/ngày nghỉ, giới hạn/cross-field chính sách; loading/error/retry, không tự ghi defaults, version/reason/confirmation, double-submit, mã lịch sử read-only, quyền CUSTOMER và datetime Việt Nam. Lệnh: `npm run test --workspace @maison-doree/server -- src/modules/restaurant-config/config.test.ts`; `npm run test --workspace @maison-doree/client -- src/pages/RestaurantConfigPage.test.tsx`.
- `npm run test:config:browser`: **26 PASS/0 FAIL = 15 SQL/API + 11 browser checks**, [JSON](../artifacts/prompt15/config-report.json). SQL thực kiểm tạo/sửa khu vực/bàn, unique code, stale revision/version, CONFIRMED không bị vô hiệu hóa/move/đổi capacity/ẩn khu vực, giờ/ngày nghỉ/buffer/cutoff/maxPartySize bảo vệ booking, giữ snapshot và metadata development. Chính sách duration và giờ mới thay đổi kết quả Availability; khôi phục giờ loại lại slot ngoài khung. Ngày nghỉ create/edit/remove ảnh hưởng Availability, audit giữ thao tác gỡ; table order và scheduled takeaway bảo vệ cấu hình. Hai kết nối SQL/SPID độc lập chứng minh coordinator không bị vượt; mô phỏng audit failure rollback cấu hình/version/revision. JWT HTTP thật: 401/403, STAFF chỉ đọc, recheck SQL chống giả role, CSRF và malformed body/giờ sai trả lỗi đúng.
- Browser Chrome local dùng React/Axios → Express → Prisma/SQL thật, không mock config response: truy cập từ menu, validation/xác nhận, CRUD khu vực/bàn/ngày nghỉ, giờ và chính sách lưu đúng SQL, duplicate 409 và reload, CUSTOMER bị chặn. Mỗi tab ở **375/768/1440px**, không overflow/axe/contrast/runtime lỗi vùng cấu hình, keyboard focus PASS; 3 screenshots, đã xem [mobile](../artifacts/prompt15/375-config.png). [Browser evidence](../artifacts/prompt15/browser-evidence.json). Harness không gắn Socket.IO hub nên notice polling fallback trong ảnh là trạng thái môi trường kiểm thử, không phải kết quả kiểm thử lại realtime.
- Mọi fixture users/audit/bookings/orders/config và thay đổi policy/hours đều rollback; originals cấu hình, Reservations/ReservationTables, Orders và 2 migration/checksum được so sánh giữ nguyên. SQL thật hiện **3 khu vực/20 bàn/7 khung tuần/0 ngày nghỉ**, 9 booking policies development giữ nguyên (120; 0/15; 15; 60; 30; 120; 20; 48). Không tạo migration/reset, không xóa dữ liệu thật. `npm run test:config:db` là targeted SQL độc lập, kết quả cuối 15/15 PASS; không cộng lặp vào tổng **50 checks/tests mới**.
- Lỗi phát hiện đã sửa: SQL `ISJSON` không nhận chuỗi `"null"` ở audit tạo mới → dùng SQL NULL; validation Zod chuyển trước transaction để trả 400; accessible names select/textarea ổn định khi sửa giá trị. `npm run lint`, `npm run typecheck`, `npm run build` **PASS/exit 0**, [build](../artifacts/prompt15/build.log); JS **1076.91 kB/gzip 303.04 kB** warning non-blocking. Không chạy suite cũ. Manual người dùng/thiết bị thật **NOT_RUN**, FULL_PASS giới hạn local; cấu hình production cần vận hành phê duyệt riêng, không suy ra từ development. Dừng sau PROMPT 15.
- Smoke dev thực sau build: API `127.0.0.1:3000` khởi động; readiness **200**, frontend `/quan-tri/cau-hinh` **200**, config API không đăng nhập **401**. Frontend 5173/API 3000 đang chạy; đây là smoke ngoài 50 tests/checks mới ở trên.

## PROMPT 14 — Realtime Socket.IO, FULL_PASS local, 03/12/2026

- **15 server contract + 15 client event + 8 React tests PASS/0 FAIL**: strict minimal envelopes/OTP/PII rejection, typed room target, duplicate IDs/old/equal versions/gaps/independent payment stream, invalidation read-only, route mapping, memory-only handshake token, connect/reconnect/fallback/refresh/listener cleanup. Không chạy suites cũ.
- `npm run test:realtime:browser`: **21 PASS/0 FAIL = 10 SQL/socket + 11 browser checks** ([report](../artifacts/prompt14/realtime-report.json)). JWT thật/SQL session: missing/forged/expired/wrong Origin từ chối; server rooms/current role/owner ngăn CUSTOMER khác nghe; STAFF/ADMIN đúng scope. COMMIT Orders/Reservations phát version khớp SQL, rollback không phát; writer/consumer SPID độc lập kiểm READPAST không nhận hàng chưa COMMIT. Hai consumer tranh lease chỉ một claim, lỗi publisher retry giữ row, lease crash hồi phục, attempt 10 dead-letter, AUTH_OTP không bị nhận; JWT live expiry và SQL revoke disconnect PASS.
- Hai Chrome contexts CUSTOMER/STAFF độc lập, Express/SQL/JWT/Socket.IO thực; endpoint network routing tới harness, không mock data/event. Browser thấy **5 CUSTOMER + 7 STAFF native WebSocket event frames**, new order/booking xuất hiện trên boards, STAFF cập nhật CONFIRMED tới CUSTOMER dưới 5 giây, không navigation/reload, so version/status SQL. Mất socket vẫn HTTP polling 15 giây nhận PREPARING; reconnect đọc SQL READY version bỏ lỡ. [Evidence](../artifacts/prompt14/browser-evidence.json). Notice ở **375/768/1440px**, 3 PNG, 0 page runtime/overflow và 0 axe/contrast lỗi vùng realtime; đã xem [mobile](../artifacts/prompt14/375-customer.png).
- Business writers nguyên trạng, chỉ DI test đặt availableAt QA ra tương lai để API development đang chạy không nhận fixture; test consumer dùng clock/scope riêng và đọc SQL COMMIT độc lập. QA COMMIT giữ lại CANCELLED orders/bookings và unpaid/CANCELLED cash intents, không Payment SUCCEEDED giả; users khóa mềm/thu hồi phiên, lịch sử bất biến giữ QA14. Đã dọn residue harness gián đoạn; envelopes thử dead-letter/OTP được archive có code `QA14_TEST_ARCHIVED` (cleanup, không delivery), **0 pending QA**. Original Orders/Reservations/Payments và 2 migration/checksum giữ nguyên; không reset/delete hoặc sửa migration.
- `npm run lint`, `npm run typecheck`, `npm run build` **PASS/exit 0**; script cleanup mới được targeted typecheck và đối chiếu pending QA. Dependency audit **0 vulnerabilities** với Socket.IO/client 4.8.4, ws 8.23.1 override; [build](../artifacts/prompt14/build.log) JS 1047.17 kB/gzip 296.23 kB warning non-blocking. Consumer riêng không gọi SMTP/SMS/payment mutation, không đổi Auth/Orders/Reservations/CASH/Reviews/Revenue logic.
- FULL_PASS **local/một API process**. At-least-once hint + client dedupe/refetch, không khẳng định exactly-once packet delivery hoặc multi-instance fanout. Manual người dùng thật/native device **NOT_RUN**: mở CUSTOMER và STAFF ở hai trình duyệt riêng, cùng chi tiết đơn/đặt bàn; STAFF xác nhận, CUSTOMER thấy đổi trạng thái và thông báo. Mất mạng socket rồi kết nối lại kiểm polling/sync. Không tự thu CASH trong thử nghiệm. Dừng sau PROMPT 14.

## PROMPT 13 — Advanced Menu Filters, FULL_PASS local, 03/12/2026

- Targeted mới: **18 server + 21 frontend tests PASS/0 FAIL** (`catalog/menu-filters.test.ts`, `MenuFilters.test.tsx`). Kiểm combined URL/restoration, exact 18-digit/zero/bounds, invalid/double params, atomic min/max, reset page/all/draft, Back, unavailable actions, loading/empty/error/retry. Promise cũ cố tình bỏ qua abort vẫn không thay món của filter mới; URL sai không gọi API unfiltered. Server guard Zod trả lỗi validation thay vì BigInt exception.
- `npm run test:menu-filters:browser`: **36 PASS/0 FAIL = 24 SQL/API + 12 browser checks**, [JSON](../artifacts/prompt13/filters-report.json). SQL API hiện có kiểm riêng min/max/4 cuisines/availability/category/search, combined, giá 0/18-digit, inclusive bounds, sorts/ties, 12+3 rows pagination/out-of-range/empty/count; inactive/deleted rows không lộ, tham số độc hại/sai/lặp trả 400. Đối chiếu độc lập SQL thực: 30 món visible, filter giá=199000/EUROPEAN/mon-au/true khớp đúng 1 ID. Mọi fixture category/menu có trạng thái khác nhau chỉ tồn tại trong rollback transaction; originals/images/migration history so sánh giữ nguyên.
- Browser React/Axios → Express → SQL thật, không mock product response: share link/reload, chọn giá/cuisine/status cùng search/category, draft validation, pagination/Back/reset/empty/retry, trì hoãn SQL response cũ rồi đổi cuisine. Chỉ mô phỏng lỗi/trễ transport, không dựng dữ liệu API. **375/768/1440px**, 3 PNG, 0 overflow/axe/contrast/runtime errors trong vùng kiểm tra; đã xem [mobile](../artifacts/prompt13/375-filters.png). Sold-out fixture có nút giỏ disabled; không thay nghiệp vụ đặt món.
- Lint/typecheck/build **PASS/exit 0**, [build log](../artifacts/prompt13/build.log), bundle 995.03 kB/gzip 280.08 kB còn technical debt. Không chạy suite cũ, không reset/migration mới/đổi các module đã PASS. Manual thật/thiết bị thật NOT_RUN; thử `/thuc-don?minPrice=100000&maxPrice=300000&cuisineType=ASIAN&isAvailable=true&sort=price_asc`, reload, đổi lọc và xóa toàn bộ. Dừng sau PROMPT 13.

## PROMPT 12 — Revenue Dashboard & Excel, FULL_PASS local, 03/12/2026

- **16 server/XLSX + 12 React tests PASS/0 FAIL**: date bounds UTC+7, leap/invalid/injected dates, 366-day limit, exact Decimal subtraction/negative net, spreadsheet formula injection, two-sheet round-trip/number/date formats/18-digit precision; loading/retry/empty/filter/export double-submit/403. Chỉ tests mới.
- `npm run test:revenue:browser`: **24 PASS/0 FAIL = 13 SQL/HTTP + 11 browser checks** ([report](../artifacts/prompt12/revenue-report.json)). SQL kiểm paidAt/verifiedAt ở hai biên nửa đêm VN, SUCCEEDED/REFUNDED và pending/failed exclusions, hoàn khác kỳ/âm thuần, nhiều Payment/OrderItem/Event không nhân tổng, pagination/summary/TOP unique orders, tiền 18 chữ số chính xác, role SQL chống giả ADMIN, 401/403, strict query, audit và XLSX xuất đủ mọi trang. Dữ liệu hoàn tiền mâu thuẫn trả 409 cần đối soát.
- Browser Chrome local dùng React/Axios → Express → Prisma/SQL thật, không mock business response; ADMIN vào từ link, lọc ngày/kỳ, validation, download XLSX đọc lại khớp tổng và 5 dòng fixture, empty và CUSTOMER bị chặn. **375/768/1440px**, 3 PNG, 0 overflow/axe/contrast/runtime issues trong vùng kiểm tra; đã xem ảnh mobile và tăng cỡ nhãn biểu đồ mobile, browser/build kiểm lại PASS. [Mobile](../artifacts/prompt12/375-revenue.png). Lỗi SQL GROUP BY với parameter trùng và accessible name SVG/select đã sửa; harness chờ dữ liệu áp dụng thay vì bắt buộc request khi cache còn mới. Lượt cuối tất cả PASS.
- Đối chiếu độc lập SQL thực toàn năm 2026: collected/net **776000**, refunded **0**, orderCount/transactionCount **1**, refundCount **0**; reference order `MD-O-20261130-EE224E18FE` COMPLETED có đúng 1 khoản thu 776000. Refunds thực có **0 hàng**, không suy ra đã hoàn tiền thật. [XLSX thực](../artifacts/prompt12/revenue-2026.xlsx) hai sheet khớp tổng SQL/chi tiết; typed VND/date, freeze/filter và không formulas. Số tiền >15 digits xuất text chính xác, không double rounding. Fixture users/orders/payments/refunds/events/audit/session đều rollback; originals và migration history/checksum so sánh giữ nguyên. Chỉ audit báo cáo thật được lưu.
- `npm run lint`, `npm run typecheck`, `npm run build` **PASS/exit 0**, db SELECT 1/readiness HTTP 200; [build](../artifacts/prompt12/build.log), JS 989.29 kB/gzip 278.77 kB là technical debt. Dependency audit **0 vulnerabilities** sau scoped overrides minimatch/uuid/cross-spawn; Node hiện tại tương thích, Prisma giữ 7.10.1. Không chạy suite cũ, không migration/reset/gateway/SMS.
- `@oai/artifact-tool`/Excel/LibreOffice không có trong môi trường: dùng ExcelJS cho runtime; đã mở lại XLSX, kiểm ZIP/XML PASS (2 sheets, 0 formulas/errors/macros/external links) và xem [HTML preview tổng hợp](../artifacts/prompt12/xlsx-Tong-hop.png)/[chi tiết](../artifacts/prompt12/xlsx-Chi-tiet.png) từ saved cells/styles. Không gọi HTML preview là native Excel render. Native Excel và manual bằng tài khoản thật **NOT_RUN**, không chặn tiêu chí local Dashboard/XLSX khớp SQL đã kiểm. Cách thử: ADMIN → `/quan-tri/doanh-thu` → chọn **tháng 11/2026** (mặc định là tháng hiện tại) → đối chiếu đơn 776.000đ → Xuất Excel. Dừng sau PROMPT 12.

## CUSTOMER navigation — 01/12/2026

- Targeted frontend: `CustomerNavigation.test.tsx` **16 PASS**, `Reviews.test.tsx` **12 PASS**, `Header.test.tsx` **2 PASS**. Kiểm bốn href có sẵn, account/Google-linked UI, menu mobile đóng sau điều hướng, Escape trả focus, guest/STAFF/ADMIN không có menu CUSTOMER; entry COMPLETED viết/sửa theo PENDING/PUBLISHED/REJECTED/HIDDEN, hết hạn chỉ xem, chưa hoàn tất/STAFF/owner-denied không có entry. Query review dùng chung cache, không gọi trùng lúc mount. Fixture frontend không phải bằng chứng SQL mới.
- `npm run typecheck --workspace @maison-doree/client` và `npm run build --workspace @maison-doree/client` **PASS/exit 0**, JS 970.27 kB/gzip 274.94 kB còn warning bundle. Lượt đầu test mới có lỗi JSX/type trong fixture đã sửa; kết quả cuối 0 FAIL. Không chạy lại backend/SQL suites, không đổi migration hoặc Auth/Orders/Reviews nghiệp vụ. Browser visual mới **NOT_RUN**; CSS hỗ trợ mobile/tablet và focus bàn phím, chưa suy ra nghiệm thu thiết bị thật.

## PROMPT 11 — Reviews, FULL_PASS local, 01/12/2026

- Targeted Vitest: **20 server + 12 React = 32 PASS/0 FAIL**. Validation rating/comment/strict payload, cửa sổ sửa, loading/error/retry/empty, tạo/sửa/version, lỗi từng trường, bộ lọc/kiểm duyệt, text XSS và điểm công khai. Không chạy suite cũ.
- `npm run test:reviews:browser`: **36 PASS/0 FAIL = 19 SQL/HTTP + 17 browser checks**. [JSON](../artifacts/prompt11/reviews-report.json). SQL thật kiểm COMPLETED/owner/purchased item, unique/DUPLICATE, chưa xác minh/RBAC/CSRF, PENDING không công khai, sửa phải duyệt lại, deadline, stale version, duyệt/từ chối/ẩn và audit giữ nguyên điểm/nội dung, average chỉ published và không lộ PII. Hai thao tác cùng version qua transaction fixture chỉ một thắng; một SPID SQL độc lập bị transaction-owned review lock chặn. Không tuyên bố đã kiểm hai giao dịch commit độc lập.
- Browser Chrome local dùng React/Axios và Express đọc/ghi **SQL thật**, không mock business response: CUSTOMER đăng nhập/gửi double-submit/sửa, ADMIN lọc/duyệt/từ chối/ẩn, trang món/dịch vụ đối chiếu SQL aggregate. **375/768/1440px**, 9 PNG; 0 overflow/axe/contrast/runtime errors trong vùng kiểm tra; đã xem ảnh đại diện [CUSTOMER mobile](../artifacts/prompt11/375-customer-reviews.png), [ADMIN tablet](../artifacts/prompt11/768-admin-reviews.png), [public desktop](../artifacts/prompt11/1440-published-reviews.png). Keyboard rating/form và field errors PASS. Sửa accessible name ổn định cho textarea/filter và reset trang review khi đổi món.
- Migration `202612010001_review_moderation` deploy/status/validate/generate PASS; chỉ CHECK/default, 0 review trước/sau, migration cũ/checksum giữ nguyên. [Migration evidence](../artifacts/prompt11/review-migration-result.json). Có 2 migrations thành công, không pending/failed; filtered unique/FK/rating constraints giữ nguyên. QA dùng order eligibility fixtures riêng, không kiểm thử lại nghiệp vụ đặt/thu tiền. Toàn bộ fixture users/orders/reviews/audits/sessions rollback; so sánh Reviews/Orders/Payments gốc PASS, không commit đánh giá hoặc xác nhận thu tiền giả.
- `npm run lint`, `npm run typecheck`, `npm run build`: **PASS/exit 0**. [Build log](../artifacts/prompt11/build.log): JS 964.02 kB/gzip 273.33 kB, warning bundle lớn không chặn local. Kiểm tra cuối `db:check` SELECT 1 PASS, `db:status` up to date; readiness/public service API và frontend HTTP 200 ([runtime](../artifacts/prompt11/runtime-check.json); frontend HTTP 200 chỉ xác nhận app shell, quyền đã kiểm trong SQL/browser). Không reset DB hay sửa migration cũ. Gmail/Auth/Orders/CASH/Promotions đã PASS được giữ nguyên; VNPay/MoMo/Twilio không triển khai trong lượt này.
- **Manual acceptance bằng tài khoản thật = NOT_RUN**, thiết bị thật không được suy ra từ browser desktop. Chủ đơn COMPLETED mở chi tiết đơn → đánh giá món/dịch vụ → ADMIN `/quan-tri/danh-gia` duyệt → xem `/thuc-don/:slug` hoặc `/gioi-thieu`; sửa review sẽ quay lại PENDING. Đây là hướng dẫn bổ sung, không báo người dùng đã thực hiện. Dừng sau PROMPT 11.

## User acceptance TAKEAWAY 776.000đ + CASH — PASS local, 30/11/2026

- Source: người dùng vận hành CUSTOMER/STAFF trên React, đối chiếu trực tiếp MaisonDoreeDB bằng SELECT; **9 reconciliation checks PASS/0 FAIL**. Không gọi create/confirm/status API, không replay thu tiền, không thay đổi DB hay chạy lại test suites. [JSON evidence](../artifacts/acceptance/takeaway-cash-20261130-EE224E18FE.json).
- Order **MD-O-20261130-EE224E18FE** (`7d586b8d-0269-4612-b799-f0b3d65aefba`): TAKEAWAY, COMPLETED/version 5. Bốn snapshot x1: trà sen 49.000 + cá hồi teriyaki 249.000 + bò thăn sốt tiêu 349.000 + cơm chiên hải sản 129.000 = **776.000 VND**. Subtotal/total khớp, discount/tax/service/delivery fee = 0.
- Đúng **1 Payment** (`1f45fb84-18c0-4b9d-9b8f-6b7363173065`) **CASH/SUCCEEDED 776.000 VND/version 2**, receipt reference tồn tại, paidAt **21:31:04.018 giờ Việt Nam**. Không payment khác hoặc refund cho đơn; Order PAID được tính từ tổng tiền thu hợp lệ này. Đúng **1 ManualPaymentEvidence**, collector STAFF thật **2400008459@nttu.edu.vn**, confirmedAt trùng paidAt, có note.
- History: tạo PENDING **21:26:38.093** bởi CUSTOMER thật → CONFIRMED **21:31:13.137** → PREPARING **21:31:15.877** → READY **21:31:16.973** → COMPLETED **21:31:17.928**, bốn chuyển cuối do STAFF trên. **5 ORDER.CHANGE audit** khớp; **1 PAYMENT.CASH_REQUESTED + 1 PAYMENT.CASH_COLLECTED audit**, 2 payment events tương ứng PROCESSED. SQL ghi nhận thu CASH trước CONFIRMED/READY, phù hợp code cho phép thu trước; hoàn tất sau khi đã thu đủ.
- Chống trùng: không có duplicate successful payment/evidence/CASH_COLLECTED event/audit. **1 payment:cash-confirm** record COMPLETED/200 gắn đúng payment và STAFF, hết hạn **02/12/2026 21:31:04** (48h); order:create COMPLETED/201 cũng tồn tại. Live unique indexes IdempotencyRecords(scope,actorKey,key), PaymentEvents(provider,externalEventKey), Payments(method,providerTransactionId filtered) đang enabled. Code vẫn dùng transaction Serializable + applocks order/reservation, kiểm tiền SQL, payment PENDING/version CAS và existing-success guard; retry cùng key trả cùng receipt, key mới/stale không thu lại. [27 CASH checks PASS trước đó](../artifacts/prompt08/cash-report.json) giữ nguyên, **không chạy lại replay/concurrency ở lượt chỉ đọc này**.
- Kết luận: **PASS local cho đơn/luồng người dùng nêu**. Đây là xác nhận khoản thu đã được STAFF ghi nhận trong hệ thống và người dùng báo kiểm thử thành công; không kiểm chứng độc lập giao nhận tiền mặt vật lý hoặc nghiệm thu production. Không nâng VNPay/MoMo hoặc toàn PROMPT 08 lên FULL_PASS.

## STAFF management & real accounts — 30/11/2026

- **40 targeted Vitest PASS/0 FAIL** = 30 server (staff validation/template/production demo guard + outbox regression liên quan) + 10 React. Validation/RBAC role injection, yêu cầu reauth/version/reason, capability/OTP/password, loading/error/success và input secret không persist. Không chạy suite cũ.
- `npm run test:staff:db`: **24 PASS/0 FAIL**. SQL invitation/duplicate/no auto-upgrade, reauth attempt persisted, verification gates, OTP wrong/expired/replay/attempt limit, resend/revoke/encrypted retry, lock/unlock/session revocation, stale version, role grant/revoke/audit, bootstrap evidence/one-time/idempotency; 401/403/CSRF/no ADMIN endpoint, public registration role injection. Hai SQL SPID chứng minh account lock loại trừ kết nối thứ hai; không gọi đây là hai SMTP gửi thật. Tất cả fixture writes rollback; migration history/checksum giữ nguyên. [SQL report](../artifacts/staff-management/sql-report.json).
- `node scripts/test-staff-browser.mjs`: **9 PASS/0 FAIL**, Chrome thật → React/API/SQL list qua demo ADMIN, anonymous guard, mandatory reauthentication trước invite; form mời là UI fixture, không gửi SMTP. 6 PNG **375/768/1440px**, 0 overflow/axe/contrast/runtime errors. Đã sửa lỗi reopen cùng tab: capability xóa khỏi address bar **và router state**, không đi vào login return URL. [Browser report](../artifacts/staff-management/browser-report.json).
- `npm run lint`, `npm run typecheck`, `npm run build` **PASS/exit 0** sau sửa cuối. Bundle **940.28 kB/gzip 267.12 kB** còn technical debt. `accounts:verify-demo` đã cập nhật đúng 2 demo internal chưa xác minh; không đổi password/status và production không đăng nhập demo. Không schema/migration mới.
- **Real account setup PASS** sau khi người dùng làm rõ STAFF dùng **`2400008459@nttu.edu.vn`**. SQL DESKTOP-LA2KHPI/MaisonDoreeDB xác nhận ADMIN `nat2006117@gmail.com` ACTIVE/verified/hasPassword=1, bootstrap audit đúng 1 lần; có login audit thật. STAFF school email ACTIVE/verified/hasPassword=1; STAFF_INVITE do chính ADMIN này lúc **20:53:07**, SMTP accepted **20:53:24** (1 attempt/no error/payload purge), OTP 1 attempt/consume và emailVerifiedAt cùng **20:56:19 ngày 30/11, giờ Việt Nam**, audit INVITATION_ACCEPTED **20:56:19**. Người dùng xác nhận đã tự nhập OTP/đặt mật khẩu. Không đọc/log password hash hoặc OTP. Đăng nhập thật STAFF sau setup **NOT_RUN/chưa có audit login**; các logic login/RBAC đã có bằng chứng SQL tests ở trên.
- Gmail STAFF cũ `nguyenhoangduy06112006@gmail.com` là bản ghi khác: ACTIVE nhưng emailVerifiedAt NULL/hasPassword=0; SMTP gửi lúc 19:37:33, lời mời hết hạn 19:52:14, không được coi đã kích hoạt. Không sửa/xóa hoặc chuyển email của bản ghi này. Chênh lệch lần đối chiếu đầu là do kiểm tra email cũ trước khi người dùng làm rõ địa chỉ trường. [Hướng dẫn](STAFF_MANAGEMENT.md).
- Kiểm tra vận hành **21:00**: không có listener 3000/5173, kết nối API ECONNREFUSED; đã khởi động lại `npm run dev`. Readiness + frontend **HTTP 200**. Probe POST public `/auth/staff-invitation/accept` với CSRF và JSON rỗng: **400 VALIDATION_ERROR**, không 401/404; không mutate SQL. Không sửa code hoặc chạy lại test suite ở lượt đối chiếu này.

## UI polish trước hosting — PASS local, 30/11/2026

- `npm run test --workspace @maison-doree/client -- src/pages/MenuPage.test.tsx src/pages/UiPolish.test.tsx`: **19 PASS/0 FAIL**. Nguồn ảnh SQL/custom upload giữ nguyên, biến thể chỉ cho bundled assets, missing/unsafe/error fallback và phục hồi URL mới, hero eager/ảnh phụ lazy/alt/caption/link thật; giữ kiểm thử controls/loading/empty/error/giá. Selector “Tạm hết món” cũ bị trùng với nút giỏ: đã sửa kiểm tra nút disabled, không đổi nghiệp vụ.
- `node scripts/ui-polish-browser.mjs`: **23 PASS/0 FAIL**, Chrome local → React/Axios → Express/SQL thật. Menu/chi tiết/About **375/768/1440px**, 9 PNG; ảnh decode/crop, keyboard/focus, 0 overflow/axe/contrast/runtime lỗi trong `main`. Kiểm search/category/sort cả hai chiều/phân trang đủ 30 món, chi tiết/thêm giỏ guest và login guard. Chỉ fixture lỗi tải ảnh được abort, không mock API. Đã xem contact sheet 34 ảnh và screenshot đại diện. [Report + paths ảnh](../artifacts/ui-polish/browser-report.json), [contact sheet](../artifacts/ui-polish/image-contact-sheet.png).
- `node scripts/prepare-demo-images.mjs artifacts/ui-polish/image-sources.json`: **34 ảnh/68 WebP, 5,334,320 bytes, tối đa 156,980 bytes/ảnh**; [prompt/hash/size manifest](../client/public/images/demo-images/manifest.json). `npx tsx scripts/polish-demo-images.ts --apply` hai lần: **30 rồi 0** update; giữ nguyên business fields Menu/giá, image count và migration history/checksum. Backup trước commit và result/audit theo correlation `ui-images-ea659640-1b3c-4857-a29b-9d53a7da4fe6`; lần hai `ui-images-03f3f31a-3a00-405c-8ecc-ee0049106525`. Không tạo/xóa image records, không sửa ảnh custom.
- `npm run lint`, `npm run typecheck`, `npm run build`: **PASS/exit 0**. 68 WebP có trong `client/dist/images/demo-images`. Readiness **HTTP 200**. Đã sửa 2 màu tương phản trên About và dùng font serif/line wrapping phù hợp tiếng Việt; kiểm tra browser lại sau sửa PASS. Bundle **921.80 kB/gzip 263.42 kB** còn cảnh báo không chặn UI. Auth/Reservation/Orders server không đổi; không chạy suite cũ, không thực hiện đặt đơn/thu tiền hoặc gửi SMTP. Thiết bị thật/production hosting NOT_RUN; các external integration BLOCKED/DEFERRED cũ giữ nguyên.

## PROMPT 08 CASH-first — CASH & khuyến mãi PASS local; online BLOCKED, 30/11/2026

- **25 targeted Vitest PASS/0 FAIL = 10 server + 15 client**. Cash attestation/version/strict amount/role-state overrides, promo code/percent/VND/quota/category/time validation; UI loading/error/UNPAID/collector evidence, double-submit, checkout CASH, paid-order cancel guidance, ADMIN CRUD/search/filter/archive và percent↔basis-point exact. Đã sửa malformed decimal làm BigInt ném lỗi trước validation: trả validation thay vì 500. Không chạy suite PROMPT 01–07.
- `npm run test:cash:browser`: **27 PASS = 16 SQL + 11 browser checks**. Checkout CASH atomic/PENDING/UNPAID, STAFF/ADMIN→PAID với người thu/time/audit/evidence; amount/context tamper, owner/401/403/CSRF, duplicate key/new-key double submit, paid-order cancel guard, transaction rollback/outbox fault, VND 18 chữ số. Two parallel HTTP confirm trong rollback facade: 1×200 + 1×409 và 1 evidence. Hai SQL SPID độc lập chứng minh applock của transaction confirm chặn collector cạnh tranh; winner rollback, payment vẫn PENDING. **Không gọi đây là 2 receipt thực tế đã commit.** [Report](../artifacts/prompt08/cash-report.json).
- `npm run test:promotion:browser`: **23 PASS = 16 SQL + 7 browser checks**. ADMIN create/update/archive/code unique/exact money/constraints/quotas/snapshots/rollback; CUSTOMER áp code thật, CASH redeem không double-consume, unpaid cancel/hold expiry release một lần và cancel cash intent; paid receipt không được giả hủy/hoàn. Hai SQL sessions tranh quota cuối chỉ một order/CASH PENDING. [Report](../artifacts/prompt08/promotion-report.json).
- Browser CASH pending/collected + ADMIN promotions ở **375/768/1440px**, thêm checkout áp mã; **10 PNG**, 0 axe/contrast/overflow/runtime lỗi, đã xem ảnh đại diện [mobile receipt](../artifacts/prompt08/375-cash-collected.png) / [tablet ADMIN](../artifacts/prompt08/768-promotion-admin.png). Kiểm thử đổi người dùng thật qua login, frontend → API → SQL; không fake response kinh doanh.
- **Lint/typecheck/build PASS/exit 0**, Prisma 7.10.1 generate PASS; live readiness/frontend HTTP 200. Bundle 914.50 kB/gzip 261.51 kB warning là technical debt. Không schema/migration mới; so sánh checksum/history và original payments/promos/settings PASS. Main SQL/browser fixture đều rollback, gồm mọi CASH SUCCEEDED tổng hợp; fixture commit chỉ UNPAID/CANCELLED, user/promo soft archive và history giữ QA8. Không xóa dữ liệu thật hoặc ghi nhận thu tiền vật lý thật.
- **VNPay/MoMo = BLOCKED_EXTERNAL_CREDENTIALS**, cả hai ENABLED=false, thiếu merchant keys/URLs/callback HTTPS; không gửi request giao dịch thật hoặc tạo paid callback mẫu. Adapter chuẩn bị nhưng start/verify/query/IPN sandbox **NOT_RUN**, không FULL_PASS toàn bộ PROMPT 08. Theo yêu cầu CASH-first dừng sau CASH + khuyến mãi. Các file chính: modules/payments, modules/promotions, Orders/App wiring, CashPanel/OrderPages/AdminPromotionsPage, payment/promo client services, scripts cash/promotion và tests; [hướng dẫn/API/cấu hình](CASH_PROMOTIONS.md).

## PROMPT 07 — PASS local, 30/11/2026

- **39 targeted Vitest PASS/0 FAIL = 23 server + 16 client**: exact integer VND/half-up/largest remainder, limits/policy/strict input/state machines, rate budget theo account/action; cart CRUD/isolation/recovery/consume intent, UI loading/error/empty/quote freshness/double submit/UNPAID, CSRF cache/reacquire một lần khi pre-controller CSRF_INVALID. Các mock chỉ chứng minh logic UI/transport, không tính là SQL PASS.
- `npm run test:order:browser`: **38 PASS/0 FAIL = 22 real SQL + 16 browser checks**, [report](../artifacts/prompt07/sql-report.json). SQL: 3 hình thức, own-SEATED/table ownership, thời gian/closure/availability, server totals/snapshot/18-digit VND/changed quote, transaction rollback khi outbox lỗi, promo cap/allocation/reserve/expiry/release once, owner 404/RBAC 401/403/CSRF, state machines/payment guard. Hai SPID/kết nối độc lập: cùng actor/key qua 2 HTTP apps chỉ tạo 1 order/outbox; hai khách tranh promo cuối chỉ 1 đơn giữ quota.
- Browser React/Axios → Express → SQL thật: guest cart→login→recovery, sửa quantity, quote/confirm TAKEAWAY, DELIVERY address/zone/cancel, DINE_IN đúng allocation, history/filter/empty, STAFF search→confirm→prepare→ready→served và chặn hoàn tất khi chưa thu tiền. Cart/checkout/detail ở **375/768/1440px**, 9 screenshots, 0 overflow/axe/contrast/runtime errors. Đã xem/sửa xuống dòng tiền mobile; [mobile checkout](../artifacts/prompt07/375-checkout.png), [tablet cart](../artifacts/prompt07/768-cart.png). Bộ test dùng clock có kiểm soát cho giờ phục vụ/expiry; không gọi đây là giao nhận thật.
- **Lint/typecheck/build PASS**, Prisma 7.10.1 generate thành công; bundle JS 888.56 kB/gzip 256.23 kB warning không chặn logic. Không chạy suite cũ. Phát hiện IP budget dùng chung/CSRF fetch quá dày: orders hiện rate riêng account/action, debounce cart 300ms, cache CSRF chỉ trong orders 5 phút; chỉ retry explicit CSRF_INVALID trước controller, không đổi Auth/OTP. Timeout locator select trong harness đã sửa bằng combobox role; lượt cuối tất cả checks PASS.
- Main fixtures rollback, committed concurrency fixtures QA7 cancel/revoke/archive mềm; immutable order history/audit/outbox giữ lại và chỉ xóa settings namespace test. Original orders/menu/settings và checksum/history migration so sánh không đổi. SQL payment SUCCEEDED là **fixture test riêng**, không thanh toán thật; ứng dụng checkout tạo UNPAID và không tạo payment thành công. Không reset/drop/schema change; Reservation chỉ thêm guard open-order được kiểm ngay trong tests mới.
- **Cổng cấu hình local đã PASS sau xác nhận người dùng:** script lưu 10 keys `order.*` còn thiếu, không ghi đè giá trị hiện có; `npm run check:order-config` PASS đủ 11 keys gồm phí giao hàng 0đ. `npx tsx scripts/verify-order-policy.ts`: **10/10 PASS, 0 FAIL**, [report](../artifacts/prompt07/policy-acceptance.json). Default OrderService và authenticated HTTP đọc các khóa SQL thật, **không override namespace**; kiểm giỏ/giá menu thật, TAKEAWAY/DELIVERY/DINE_IN quote→create→UNPAID đúng thuế/phí 0đ, vùng HCM đã chọn/zone lạ bị chặn, idempotency, history/detail và không tạo Payment. DINE_IN dùng clock có kiểm soát cùng fixture SEATED riêng. Tất cả writes thử nghiệm rollback, counts/settings đã chấp nhận giữ nguyên; readiness/frontend đang chạy HTTP 200, demo policy vẫn bị chặn trong production. Script mới lint/typecheck PASS; các bằng chứng 39 unit + 38 SQL/browser/build trước đó giữ nguyên, không chạy lại. **PROMPT 07=PASS local**, không nghiệm thu production, thu tiền/giao nhận thực tế hoặc notification consumer. VNPay/MoMo/manual payment là giai đoạn sau; không triển khai PROMPT 08. [Hướng dẫn](FOOD_ORDERS.md).

## PROMPT 06 — PASS local, 30/11/2026

- **26 targeted Vitest PASS/0 FAIL**: 14 server rules (VN time/overnight/buffers, policy/production guard, capacity allocation/state/strict fields) + 12 React checks (loading/error/retry/empty/validation, API arguments, stale availability, double submit, retry key, detail/history/cancel version). UI fixtures chỉ chứng minh logic React.
- `npm run test:reservation:browser`: **41 PASS/0 FAIL = 26 real SQL checks + 15 browser checks**. Hai SQL sessions/SPIDs độc lập: 2 HTTP khách tranh bàn cuối chỉ 1 thành công, cùng actor/key chỉ 1 history/outbox, đổi lịch tranh cùng bàn chỉ 1 thành công, cancel/confirm cùng version chỉ 1 thành công. SQL còn kiểm owner 404/RBAC 401/403/CSRF, capacity/multi-table/reassignment, cutoff/closing/closures/overnight/buffer, PENDING expiry không xác nhận lại, idempotency 48h, state machine và rollback thật khi outbox insert lỗi. [JSON report](../artifacts/prompt06/sql-report.json).
- Browser Chrome local dùng React/Axios → Express → SQL thật: login quay lại `/dat-ban`, availability, tạo/xem lịch sử/đổi/hủy, chặn CUSTOMER vào STAFF, STAFF PHONE booking/confirm/early check-in error/cancel. Form/detail/board ở **375/768/1440px**, 9 PNG, 0 overflow/axe/contrast/runtime errors. Đã xem ảnh đại diện [mobile](../artifacts/prompt06/375-booking.png) / [tablet staff](../artifacts/prompt06/768-staff-bookings.png). Đã sửa mất lý do do remount sau reschedule; browser test cuối PASS.
- `npm run lint`, `npm run typecheck`, `npm run build`: **PASS/exit 0**. Build generate Prisma 7.10.1 thành công; JS 852.76 kB/gzip 249.32 kB là technical debt không chặn local. SQL SELECT 1/readiness HTTP 200; migration history không đổi. Không chạy lại suite PROMPT 01–05.
- Dữ liệu: test chính rollback; concurrency fixtures riêng QA6 hủy/thu hồi phiên/archive mềm, giữ lịch sử bất biến. So sánh mọi reservation gốc và active area/table counts sau cleanup PASS; 3 khu vực/20 bàn hoạt động giữ nguyên. Không xóa dữ liệu thật; raw totals có thêm fixture đã archive. Đã dọn fixture bỏ dở từ lượt trước bằng trạng thái SQL hợp lệ SUSPENDED.
- File chính: `server/src/modules/reservations/*`, `server/src/services/reservation-worker.ts`, `server/src/app.ts`, `server/src/server.ts`, `client/src/pages/ReservationPages*`, `client/src/services/reservations.ts`, App/Header, các scripts reservation/browser/configure/cleanup và package.json; [chi tiết vận hành](RESERVATIONS.md). Không đổi schema/migration/Auth/OTP/SMTP. Booking events chỉ lưu outbox, chưa có reservation notification consumer; không báo đã gửi. Production policy/load/thiết bị thật chưa nghiệm thu; SMS vẫn DEFERRED. Dừng sau PROMPT 06.

## PROMPT 05 — PASS local, 29/11/2026

| Gate | Kết quả cuối |
| --- | --- |
| Targeted Vitest Catalog | **37 server + 10 client = 47 PASS/0 FAIL**: contracts, validation, JPEG/PNG hostile inputs/bounds, exact VND, menu controls/states và regression một editor sau đổi version ảnh. Không chạy suite Auth/OTP. |
| SQL + browser | `npm run test:catalog:browser`: **28 PASS/0 FAIL = 18 SQL + 10 browser checks**; `test:catalog:db` chạy riêng phần SQL. [Report](../artifacts/prompt05/sql-report.json). Tất cả truy vấn/CRUD dùng Prisma/SQL thật; ảnh dùng codec/filesystem thật trong thư mục test riêng. |
| Phạm vi SQL/HTTP | CRUD danh mục/món/ảnh, soft delete/history, duplicate/stale version 409, price 18 chữ số và filter/sort/page, active/availability, 401/403 CUSTOMER/STAFF, CSRF, upload MIME giả/SVG/polyglot/CRC/size/IDOR, ảnh chính đồng bộ. Fixture writes rollback; original dishes/counts/history giữ nguyên. |
| Phạm vi browser | ADMIN tạo danh mục/món/upload/sửa giá/còn-hết/lưu trữ; public search/category/sort/page/detail/empty. Thực đơn/detail/admin tại **375/768/1440px**, không tràn ngang, axe/contrast 0 violations, 0 runtime errors; đã xem ảnh đại diện. [Mobile menu](../artifacts/prompt05/375-menu.png), [tablet detail](../artifacts/prompt05/768-detail.png), [mobile admin](../artifacts/prompt05/375-admin.png). Ảnh màu phẳng là fixture kiểm codec đã rollback, không thay dữ liệu runtime. |
| Quality/live | `npm run lint`, `npm run typecheck`, `npm run build` **PASS/exit 0**; frontend/catalog/readiness HTTP 200, catalog gốc 30 món. Dependency install audit 0 vulnerabilities. Bundle JS 822.90 kB/gzip 243.15 kB còn warning, không chặn local acceptance. |

API công khai dùng lại `/api/v1/categories`, `/menu-items`, `/menu-items/:slug`; ADMIN tại `/api/v1/admin/catalog/categories`, `/menu-items`, `/menu-items/:id/images` với POST/PATCH/DELETE, và POST `/uploads`; GET ảnh `/api/v1/media/menu/:id`. UI `/thuc-don`, `/thuc-don/:slug`, `/quan-tri/thuc-don` (ADMIN).

Upload chỉ JPEG/PNG ≤5 MB/8 MP, PNG RGB/RGBA 8-bit không interlace; re-encode/strip metadata, UUID, chống traversal, READY/public mới được phục vụ, nosniff/CORP cho ảnh. Native codec bị Application Control chặn đã thay bằng JavaScript; không bỏ kiểm soát bảo mật. File immutable không tham chiếu còn được giữ (retention là việc vận hành sau). DECIMAL qua driver được đọc varchar/ghi CAST để giữ đủ 18 chữ số. CSRF cookie `/api/v1` dùng cho API quản trị, legacy cookie được xóa; refresh cookie/JWT/OTP và xác thực Google giữ nguyên.

File chính: `server/src/modules/catalog/*`, app mount, phạm vi CSRF cookie; `client/src/services/catalog.ts`, `pages/MenuPage.tsx`, `AdminMenuPage.tsx`, `styles/menu.css`, App/Header/link quản trị; `scripts/test-catalog-database.ts`, manifests/lockfile. Schema/migration cũ không đổi; không reset/seed lại DB. Các failure artifacts là lịch sử trước khi sửa label UTF-8, duplicate key, CSRF và rounding; report cuối 0 FAIL. Dừng sau PROMPT 05; không nghiệm thu production hoặc thiết bị thật từ browser desktop này.

## Final acceptance PROMPT 04 — 29/11/2026

**PROMPT_04=FULL_PASS** cho Authentication & RBAC trên Windows/local. Nguồn: các kết quả đã lưu bên dưới và xác nhận trực tiếp mới của người dùng: đã kiểm thử thành công Google OAuth thật, liên kết Google, đăng nhập và nhận Gmail đặt lại mật khẩu. Lượt này chỉ đối chiếu/cập nhật tài liệu; không sửa code hoặc chạy lại tests.

| Tiêu chí bắt buộc | Kết quả / bằng chứng |
| --- | --- |
| Login email/SĐT, sai mật khẩu, chưa xác minh | PASS — SQL login/normalization/lockout/account gates và thông báo chung đã kiểm; người dùng xác nhận đăng nhập thành công. |
| JWT/refresh/session | PASS — expiry, hash-only refresh, rotation/reuse revoke family, logout/all, reload/auto-refresh và giữ phiên có bằng chứng SQL/browser đã lưu. |
| Quên/đặt lại mật khẩu | PASS — nhận Gmail reset thật theo xác nhận người dùng; TTL/attempts/replay/grant/reset hash/thu hồi phiên theo SQL và browser tests. Không suy ra người dùng đã tự hoàn tất đổi mật khẩu thật khi xác nhận chỉ nói nhận email. |
| Google OAuth và liên kết | PASS — flow thật theo xác nhận người dùng; Code/PKCE/state/nonce/RS256 claims, CUSTOMER mới, email collision không auto-link và reauthentication có bằng chứng automated. |
| RBAC và frontend UX | PASS — 401/403, CUSTOMER bị chặn STAFF/ADMIN; redirect về `/`/đích nội bộ, open redirect bị chặn, Account chỉ mở chủ động, linked state/Header/logout có targeted tests. |
| Quality/regression | PASS — 44 SQL + 24 auth regression + 25 browser checks, 9 SQL UX và 47 targeted checks điều hướng cuối đã lưu; lint/typecheck/build/readiness PASS. Không cộng các bộ trùng hoặc tính xác nhận người dùng thành tests tự động mới. |

**Ngoại lệ:** SMS Twilio và thiết bị thật vẫn **DEFERRED** theo quyết định trước của người dùng, không tính là đã kiểm thử. Warning bundle 782.46 kB/gzip 235.30 kB là technical debt không chặn nghiệm thu này. HTTPS production, tải/HTTP concurrency nhiều process chưa được nghiệm thu; FULL_PASS nghiệp vụ local không thay release production. Không triển khai PROMPT 05.

Các phần sau giữ nguyên lịch sử theo thời điểm chạy; Google/nhận Gmail reset không còn BLOCKED/NOT_RUN ở trạng thái nghiệm thu hiện tại.

## Bằng chứng giữ lại — Sửa điều hướng Google, 29/11/2026

- **42 client + 5 callback HTTP tests PASS/0 FAIL**: `session.test.tsx`, `auth-navigation.test.ts`, `session.redirect.test.ts`. Cả Google login/link đều bỏ đích account cố định; return URL/state account cũ về `/`, nghiệp vụ nội bộ giữ query/hash. Cookie refresh được cấp cho login và giữ nguyên khi link; không mất trạng thái phiên/liên kết. Callback bỏ qua redirect parameters ngoài allowlist frontend.
- Lint file liên quan, typecheck và build workspaces **PASS**. Warning bundle 782.46 kB còn không chặn build. Không chạy toàn bộ suite/Playwright, không đổi schema/OTP/JWT/RBAC và không đăng nhập Google thật lại trong lượt này.

## Bằng chứng giữ lại — FIX AUTH UX PROMPT 04, 29/11/2026

- **PASS:** email/Google login quay về `/` hoặc URL nội bộ dự định (query/hash), chặn redirect ngoài/auth loop; Google return path TTL 10 phút không chứa session token. Account đọc SQL `googleLinked`/`hasPassword`, lấy lại `/me`, chỉ hỏi mật khẩu khi chủ động link và chưa liên kết. Header có logout/loading/error, không tự về trang tài khoản.
- **Targeted tests: 41 client + 23 backend = 64 PASS/0 FAIL.** Chạy Vitest các file `session.test.tsx`, `auth-navigation.test.ts`, `Header.test.tsx`, `App.test.tsx` và backend `session.security.test.ts`.
- **`npm run test:auth-ux:db`: 9 PASS/0 FAIL trên SQL Server thật.** Metadata login/me/refresh, liên kết có mật khẩu gốc, Google mới chỉ CUSTOMER/không password, email trùng không auto-link, logout revoke; mọi writes rollback, Users/OAuthAccounts/tokens/history trước/sau giữ nguyên. Provider fixture chỉ kiểm logic, không phải external Google.
- **Lint/typecheck/build PASS/exit 0**; frontend/readiness live HTTP 200. Warning JS 782.45 kB/gzip 235.30 kB còn là technical debt. Không chạy lại toàn bộ Playwright; script browser cũ đã cập nhật kỳ vọng điều hướng/form cho lượt chạy sau.
- **Google thật:** người dùng xác nhận liên kết thành công trước lượt sửa; không còn ghi thiếu credential cho phần đó. Không thực hiện lại external Google/SMTP trong lượt UX; giữ giới hạn bằng chứng, không tuyên bố FULL_PASS toàn PROMPT 04. OTP/JWT/RBAC/schema/migration không đổi. SMS/thiết bị thật DEFERRED.

## Bằng chứng giữ lại — PROMPT 04 trước lượt sửa UX, 29/11/2026

**Code/logic PASS; Google thật BLOCKED_EXTERNAL_CREDENTIALS; chưa FULL_PASS.** SMS và kiểm thử thiết bị thật của PROMPT 03 được người dùng chuyển sang DEFERRED; giữ nguyên bằng chứng Gmail/OTP đã PASS.

| Gate / lệnh thực tế | Kết quả cuối |
| --- | --- |
| Targeted Vitest server | **98 PASS/0 FAIL**: session security, auth, messaging, rate limit, app. Có JWT alg/type/issuer/audience/expiry, Google RS256 với JWKS cục bộ và rejection claims/azp; không phải Google login thật. |
| Targeted Vitest client | **55 PASS/0 FAIL**: session client/single-flight/retry/logout, Header, registration, ARIA, auth service và App routing. Không lưu token vào Web Storage. |
| `npm run test:session:db` | **44 PASS/0 FAIL**, SQL Server thật: login email/SĐT, lockout, unverified/suspended, hash-only refresh, rotation/reuse, logout/all, live role/401/403, reset OTP/grant/replay/expiry/cooldown/attempts/revoke, OAuth SQL state/PKCE/binding/nonce/link. Ba ca expiry kiểm lại clock sau truy vấn/chờ. Khóa family đã chặn kết nối/SPID độc lập; không coi harness rollback là HTTP stress nhiều process. |
| `npm run test:auth:db` | **24 PASS/0 FAIL**, regression đăng ký/OTP/outbox của PROMPT 03; không gửi lại Gmail thật. |
| `npm run test:session:browser` | **25 PASS/0 FAIL**: React → Axios → HTTP → SQL thật, login, JWT expired auto-refresh, reload, CUSTOMER bị chặn STAFF/ADMIN, reset OTP/grant/password, old password denied, logout. Provider reset kiểm thử được kiểm soát, không phải SMTP thật. [Report/ảnh](../artifacts/prompt04/browser-report.json). |
| UI mới trong browser | 375/768/1440px: login/forgot validation, reset form; thêm loading, account/link validation/error. Axe có contrast, không tràn ngang, 0 runtime errors; đã xem ảnh đại diện. Không chạy lại bộ 236 visual cũ. |
| `npm run lint`, `npm run typecheck`, `npm run build` | **PASS/exit 0**. Backend build/typecheck chạy lại sau hardening Google multi-audience; browser không dùng nhánh Google đó, được kiểm bằng JWT unit tests riêng. Frontend 778.19 kB/gzip 234.22 kB, warning bundle còn là technical debt. |
| DB và API live | `npm run db:check` SELECT 1 PASS; health/readiness/csrf HTTP 200. SQL: Users 4, RefreshTokens 0, history 1/1 thành công sau rollback. Mọi test writes rollback, dữ liệu Users trước/sau khớp; không migration/reset/cleanup DELETE. |
| External integrations | Google **BLOCKED_EXTERNAL_CREDENTIALS**: GOOGLE_ENABLED, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET thiếu/chưa bật; callback đã có. Reset nhận Gmail thật **NOT_RUN** riêng; transport registration đã PASS giữ nguyên. SMS/real-device QA **DEFERRED**. Không dùng fixture làm bằng chứng external PASS. |

API mới dưới `/api/v1/auth`: GET `csrf`, `me`, `customer`, `staff`, `admin`; POST `login`, `refresh`, `logout`, `logout-all`, `password/request`, `password/verify`, `password/reset`, `google/start`, `google/link/start`; GET `google/callback`. Cookie refresh HttpOnly/SameSite=Lax/path `/api/v1/auth`, production bắt buộc Secure; CORS exact origin, POST yêu cầu Origin/CSRF/JSON. Access token chỉ memory và SQL kiểm phiên/quyền mỗi request. Refresh strict reuse có thể buộc login lại nếu mất response; outbox giữ semantics at-least-once.

Lỗi trong lượt đầu đã xử lý: harness chọn sai path cookie; hai SQL harness chạy song song gây tranh khóa (chạy tuần tự); responsive cases và E2E dùng app/limiter test riêng, không giảm rate limit; nút mới dùng đúng `button-dark`, border secondary và lỗi reauth được hiển thị. Không còn FAIL cuối trong phạm vi đã chạy. Ảnh chỉ chứa tài khoản fixture đã rollback, không phải dữ liệu người dùng thật.

Cấu hình Google: tạo OAuth client loại Web trong Google Cloud, đăng ký consent/test users và redirect chính xác `http://localhost:3000/api/v1/auth/google/callback`; điền `.env` GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET/GOOGLE_CALLBACK_URL và GOOGLE_ENABLED=true, restart API. Thử nút Google trên `/dang-nhap`; nếu email đã có tài khoản, đăng nhập mật khẩu rồi liên kết tại `/tai-khoan`. Chỉ đánh Google PASS sau flow thật. Chạy ứng dụng bằng `npm run dev` (nếu chưa có dev servers); không in key/cookie/OTP/password. Không triển khai PROMPT 05.

File chính: module `server/src/modules/session/`, app/messaging, `client/src/services/session*`, `hooks/useSession.ts`, `pages/SessionPages.tsx`, `components/ProtectedRoute.tsx`, Header/App/auth.css; `scripts/test-session-{database,browser}.ts`, manifests/lockfile và `.env.example`. Schema/migration cũ bất biến.

## Bằng chứng giữ lại — PROMPT 03, 29/11/2026 (trước quyết định DEFERRED)

**PROMPT_03=BLOCKED**, chưa ghi `FULL_PASS`. Không lặp lại Gmail OTP/SQL đã có bằng chứng ngày 27/11; không thay đổi backend auth, SMTP, schema hoặc migration.

| Kiểm tra | Kết quả / bằng chứng |
| --- | --- |
| Visual tự động hai trang, 375/768/1440px | **PASS — 236 checks, 0 FAIL, 39 ảnh**, Playwright 1.65.1/Chrome 158.0.8127.37, chiều cao 900px/DPR 1. [Report + hash source](../artifacts/visual-qa/2026-11-29/final/report.json). |
| Phạm vi visual | Layout/overflow/field overlap, axe có contrast, lỗi validation tiếng Việt, loading/error/expired/success, capability rỗng, countdown disabled, keyboard/skip link/dialog/Escape. Không có API/external request. Fixture chỉ chứng minh UI, không phải gửi OTP thật. |
| Lỗi UI đã sửa | Contrast hint/placeholder/border; menu Escape trả focus; accessible name logo; font tiêu đề tiếng Việt tránh fallback tách dấu. Baseline 40 FAIL đã được xử lý; cuối 0 FAIL. Placeholder 4.917:1, border 4.047:1 theo computed CSS. |
| Regression sau thay đổi | Bộ đầy đủ ở lượt tiếp tục đã đạt **173 unit/contract** (52 client + 121 server); sau chỉnh UI chạy targeted **24/24 PASS** (là tập con). Giữ bằng chứng **24 auth SQL + 30 SQL/API regression PASS** trước đó, không chạy lại vì không đổi backend/DB. |
| Quality gates | `npm run lint`, `npm run typecheck`, `npm run build` exit 0; log trong thư mục artifacts/visual-qa/2026-11-29. Build cuối JS 752.12 kB/gzip 228.91 kB; warning bundle là technical debt. |
| SMTP/Gmail → React OTP → SQL | **PASS**, giữ bằng chứng thật ngày 27/11 bên dưới; không gửi lại email để thay bằng chứng đã hợp lệ. |
| SMS/Twilio | **BLOCKED_EXTERNAL_CREDENTIALS**. Probe dùng loader/backend config thật chỉ xuất tên biến: SMS_ENABLED, SMS_PROVIDER, SMS_ACCOUNT_SID, SMS_AUTH_TOKEN, SMS_FROM. Gửi/nhận SMS và phoneVerifiedAt thật **NOT_RUN**. Không có fake provider production. |
| Manual device QA | **NOT_RUN**: thiết bị thật, bàn phím ảo, Safari/cross-browser và zoom 200%; [checklist và chỗ bổ sung bằng chứng](VISUAL_QA_CHECKLIST.md). Không suy ra toàn Visual QA PASS từ Chrome automation. |

Ảnh mẫu cuối: [mobile validation](../artifacts/visual-qa/2026-11-29/final/375-register-validation.png), [tablet OTP](../artifacts/visual-qa/2026-11-29/final/768-verify-queued.png), [desktop verified](../artifacts/visual-qa/2026-11-29/final/1440-verify-success.png). Đã xem ảnh đại diện cả ba kích thước và dialog/error/success; không thấy lỗi bố cục còn lại trong phạm vi đó. Báo cáo có hash khớp source cuối. `final-registration` là lượt targeted trước khi hoàn thiện font của tất cả tiêu đề; báo cáo `final` mới nhất thay thế nó.

Để gỡ SMS: tự điền root `.env` theo [AUTH_SETUP_WINDOWS mục 4](AUTH_SETUP_WINDOWS.md#4-twilio-sms-thật): SMS_ENABLED=true, SMS_PROVIDER=twilio và ba credential/sender còn thiếu. Không gửi secret qua chat. Restart API/worker, đăng ký số di động do bạn kiểm soát trên React, đối chiếu provider acceptance, xác nhận nhận SMS, nhập OTP trực tiếp trên trang rồi kiểm tra phoneVerifiedAt thật. Chỉ sau các bằng chứng này mới xét FULL_PASS. Dừng sau PROMPT 03.

## Bằng chứng giữ lại — 27/11/2026

### SMTP email end-to-end đã xác minh — 27/11/2026

| Kiểm tra mới | Kết quả / giới hạn |
| --- | --- |
| Loader và sender | PASS: backend/CLI nạp đúng root `.env`; sender chuẩn là SMTP_FROM, EMAIL_FROM không được dùng làm fallback. Hai giá trị local hiện giống nhau; không in địa chỉ hoặc secret. |
| Cấu hình kết nối | SMTP_HOST/USER/PASSWORD/FROM đã có giá trị; port 587, secure=false, yêu cầu STARTTLS/TLS≥1.2 và rejectUnauthorized=true. |
| MAIL_ENABLED | Ban đầu false; sau verify thành công đã bật true để thử luồng đăng ký theo yêu cầu người dùng, không đổi credential SQL. |
| Nodemailer verify() thật | **PASS**; mở kết nối, TLS và xác thực SMTP thật thành công. Probe đầu chỉ override feature flag trong bộ nhớ; sau đó script chuẩn chạy lại với root `.env` MAIL_ENABLED=true cũng PASS. |
| Script chuẩn | `npm run auth:delivery:check`: smtpConnectivity.status=PASS, recipientAcceptance=NOT_RUN. Exit tổng nonzero do SMS còn BLOCKED_EXTERNAL_CREDENTIALS, không phải lỗi SMTP connectivity. |
| Gửi OTP/SMTP chấp nhận recipient | **PASS**: outbox liên kết với challenge EMAIL thực tế, attempts=1, dispatchedAt=2026-11-27T06:29:08.239Z, lastErrorCode=NULL. Transport chỉ đánh dấu sau khi SMTP chấp nhận recipient. |
| Người nhận thấy email / nhập OTP React | **PASS theo xác nhận trực tiếp của người dùng**: đã nhận email và nhập OTP thành công. Không yêu cầu gửi OTP/password qua chat và không đọc OTP từ SQL để thay cho bằng chứng nhận thư. |
| SQL verifiedAt | **PASS**: một CUSTOMER mới ngoài 3 seed Users, version=2, emailVerifiedAt=2026-11-27T06:29:29.060Z. OTP consumedAt trùng thời điểm, attempts=1/maxAttempts=5; đúng user/challenge được liên kết. |
| Worker nền | **PASS cho flow này**: baseline 0 AUTH_OTP events; worker 15000 ms/batch 1 đã xử lý event thật và gửi trong 1 attempt. Không gọi CLI drain cho flow này; API trả QUEUED trước I/O gửi. Ciphertext/nonce/authTag đều đã purge. |
| Quality gates chạy lại | Lint/typecheck/build/test PASS; 171 unit/contract tests (50 client, 121 server), 0 FAIL. Strict smoke và Axios health/readiness PASS sau restart; bundle giữ 751.90 kB warning. |

Ứng dụng chạy tại http://localhost:5173/dang-ky và API 127.0.0.1:3000. Người dùng tự đăng ký bằng email kiểm soát và xác nhận đã nhận email/nhập OTP trên `/xac-thuc`. Đối chiếu baseline 3 seed Users và 0 AUTH_OTP events xác định đúng một CUSTOMER mới. Query chỉ chọn metadata cần thiết, không chọn email, password hash, codeHmac, OTP plaintext hoặc capability. Các ID được đối chiếu trong bộ nhớ, không đưa địa chỉ/email/token vào báo cáo.

Chuỗi bằng chứng SQL: User mới có role CUSTOMER/status ACTIVE/version 2; OTP REGISTER EMAIL gắn đúng user có consumedAt; Outbox AUTH_OTP gắn đúng challenge đã dispatched không lỗi. Audit cùng user có AUTH.REGISTER và AUTH.VERIFY_CONTACT. SMTP accepted lúc **13:29:08** và emailVerifiedAt lúc **13:29:29 ngày 27/11/2026** theo Asia/Ho_Chi_Minh (các timestamp trong bảng là UTC). Không thực thi UPDATE để tự đặt verifiedAt. Tài khoản thật được giữ nguyên, không cleanup hoặc reset database.

Kết luận nhánh email SMTP end-to-end: **PASS**. Đây là một flow thật, ghi riêng ngoài 171 tests tự động; không biến thành số lượng tests unit mới. Readiness và frontend `/xac-thuc` HTTP 200 sau thao tác; migration status vẫn một migration/up to date. Không sửa source nên không lặp lại các gate đã đạt ở lượt kiểm SMTP liền trước: lint/typecheck/build và 171 tests PASS, 0 FAIL. Không thay đổi schema/migration.

Các bảng dưới đây giữ kết quả final acceptance **trước khi cấu hình SMTP**; đối với email, bằng chứng end-to-end mới ở trên thay thế trạng thái thiếu credential/NOT_RUN cũ. Toàn PROMPT 03 vẫn BLOCKED vì SMS còn BLOCKED_EXTERNAL_CREDENTIALS và visual responsive QA còn BLOCKED_ENVIRONMENT. Không tự chuyển PROMPT 04.

Tiếp tục trực tiếp trên repository hiện có. Đã đọc lại PROGRESS, TEST_REPORT, API_SPEC và ROADMAP; kiểm tra source thực tế, scripts, Git status/diff. Git chưa có commit/tracked baseline, source còn untracked nên diff rỗng không chứng minh không có thay đổi. Giữ các phần đã hoạt động; không tạo lại project, thêm/sửa migration hoặc reset database.

### Kết luận theo từng cổng

| Cổng | Trạng thái | Bằng chứng |
| --- | --- | --- |
| Backend/frontend code và logic | PASS | Bốn API auth, hai route React, validation, capability, recovery, OTP và outbox đã lưu và kiểm thử. |
| Unit/contract tests | PASS | **171 PASS, 0 FAIL**: client 50 + server 121, tổng 17 test files. Tăng 6 DOM/axe cases từ mốc 165; 60 tests nền tảng cũ vẫn nằm trong bộ này. |
| Auth integration SQL Server | PASS | **24 PASS, 0 FAIL**; SQL thật, AEAD/lease thật, provider kiểm thử được ghi nhãn; writes rollback. |
| Regression SQL/API PROMPT 01–02 | PASS | **30 PASS, 0 FAIL**; 24 SQL/API + 6 lỗi mạng adapter thật. Không regression 90 checks nền tảng (60 unit đã tính trong 171, cộng 30 integration). |
| DOM/accessibility tự động | PASS trong phạm vi cấu trúc | 6 cases trong 171 ở trên, axe 0 violations; labels/ARIA, keyboard/focus/dialog, QUEUED/error/retry. Không đếm thêm lần nữa vào tổng. |
| SMTP gửi OTP thật | BLOCKED_EXTERNAL_CREDENTIALS | MAIL_ENABLED chưa bật; thiếu SMTP_HOST, SMTP_USER, SMTP_PASSWORD, SMTP_FROM. Không có provider acceptance thật. |
| SMS thật | BLOCKED_EXTERNAL_CREDENTIALS | SMS_ENABLED chưa bật; thiếu SMS_PROVIDER, SMS_ACCOUNT_SID, SMS_AUTH_TOKEN, SMS_FROM. Twilio adapter giữ trong source, không bật fake provider. |
| Người nhận thấy OTP / nhập OTP thật trên React | NOT_RUN | Chưa có gửi thật/credential và bằng chứng người nhận. Không thay bằng fixture hoặc email connectivity probe. |
| Visual responsive desktop/mobile đầy đủ | BLOCKED_ENVIRONMENT | Browser host unavailable. Có một quan sát Chrome đơn lẻ trang đăng ký ở lượt trước; chưa đủ bộ kiểm tra OTP/mobile/desktop. jsdom/HTTP không chứng minh layout/contrast. |
| Toàn PROMPT 03 | BLOCKED | Code/logic đạt nhưng các yêu cầu external/visual bắt buộc còn thiếu. PROMPT 04 NOT_STARTED. |

Tổng các bộ kiểm thử tự động đã thực thi: **171 + 24 + 30 = 225 PASS, 0 FAIL**. Provider fixture chỉ xác minh logic, không được cộng thành kết quả SMTP/SMS thật.

### Lệnh đã chạy và kết quả cuối

| Lệnh | Kết quả thực tế |
| --- | --- |
| `npm run db:check` | PASS, exit 0; SELECT 1 thật qua PrismaMssql tới MaisonDoreeDB, root .env được nạp. |
| `npm run db:validate` / `npm run db:generate` | PASS, exit 0; Prisma 7.10.1 được giữ nguyên. Generate cũng chạy trong build. |
| `npm run db:status` | PASS, exit 0; đúng một migration, schema up to date, không pending/failed. Wrapper kiểm tra checksum migration đã áp dụng. |
| `npm run db:verify` | PASS, exit 0; 36 bảng ứng dụng + history, 50 FK, 88 CHECK, counts seed giữ nguyên. |
| `npm run lint` | PASS, exit 0; max-warnings 0. |
| `npm run typecheck` | PASS, exit 0; cả client/server và scripts/config strict. |
| `npm run build` | PASS, exit 0; Vite/Express compile thành công. JS 751.90 kB, gzip 228.85 kB, CSS 27.47 kB. Vite warning trên 500 kB được giữ làm technical debt. |
| `npm run test` | PASS, exit 0; 171 tests trong 17 files, chi tiết ở trên. |
| `npm run test:db` | PASS, exit 0; 30 regression checks, SQL và adapter thật. |
| `npm run test:auth:db` | PASS, exit 0; 24 auth integration checks, toàn bộ test writes rollback. |
| `npm run dev` | PASS; Vite localhost:5173 và Express 127.0.0.1:3000 khởi động từ source hiện tại. |
| `npm run check:smoke -- --require-db` | PASS, exit 0; React entry/CORS/health và SQL readiness thật. |
| `npm run check:client-api -- --require-db` | PASS, exit 0; Axios service thật nhận health/readiness thật. |
| `npm run auth:outbox` | PASS, exit 0; processed=0, sent=0, failed=0, expired=0. Queue trống không phải bằng chứng email đã gửi. |
| `npm run auth:delivery:check` | BLOCKED_EXTERNAL_CREDENTIALS, JSON chỉ tên biến thiếu, exit nonzero (npm runner trả 1 ở lượt chạy này). Không coi đây là FAIL của unit/SQL hoặc PASS của delivery. |
| `npm audit --json` | PASS, exit 0; 0 vulnerabilities, gồm 0 high/critical. Không phải kiểm toán bảo mật toàn hệ thống. |

Kiểm tra HTTP/service bổ sung nạp **mã frontend auth thật qua Vite**, gọi backend đang chạy bằng Axios: role injection nhận VALIDATION_ERROR; capability không hợp lệ nhận VERIFICATION_NOT_FOUND. Không tạo user, không gửi email hoặc hardcode response cho phép thử này. Readiness thật HTTP 200. Các ca auth thành công với SQL được kiểm tra bằng HTTP/service trong harness dưới đây, không giả thành external end-to-end.

### API, frontend và dữ liệu đã kiểm tra

| API đã có | Hành vi được kiểm tra |
| --- | --- |
| POST `/api/v1/auth/register` | Strict CUSTOMER-only; email/SĐT chuẩn hóa; bcrypt cost 12; terms audit; role/weak password/terms sai bị từ chối. Sau SQL commit trả 202 QUEUED cùng capability, không chờ SMTP. |
| POST `/api/v1/auth/verify-otp` | OTP đúng/sai/hết hạn/replay/giới hạn thử, consume có điều kiện và verifiedAt trong transaction. Không cấp phiên login. |
| POST `/api/v1/auth/resend-otp` | Cooldown 60 giây, giới hạn 5/giờ theo định danh, rotate challenge/capability, vô hiệu OTP cũ; trả 202 QUEUED. |
| GET `/api/v1/auth/verification-status` | Chỉ đọc challenge có X-Verification-Token phù hợp; không cho UUID/token của phiên khác xem hoặc xác minh account. |

React `/dang-ky` và `/xac-thuc` có form, validation tiếng Việt, loading/double-submit guard, countdown/resend và các trạng thái chờ/lỗi/hết hạn/thành công. Receipt chỉ lưu sessionStorage; password/OTP không được lưu, capability không đưa vào URL hoặc render thành text. Thành công phải theo API; không tin verified flag từ storage. Giao diện có CSS responsive nhưng **chưa nghiệm thu hình ảnh/layout trên desktop/mobile đầy đủ**.

Các model sử dụng: Role/User, OTPVerification, AuthAttempt, AuditLog và OutboxEvent đã có từ PROMPT 02. `Users.status=ACTIVE` chỉ là trạng thái vận hành của schema; verifiedAt NULL vẫn không đủ điều kiện cho helper verified CUSTOMER. Những chức năng cần login/booking/order thực tế còn thuộc các prompt sau, không được coi đã hoàn thành chỉ vì có helper.

SQL cuối vẫn **36 app tables + `_prisma_migrations`**, migration `202611260001_initial_restaurant_core` duy nhất. Có 50 FK enabled/trusted, 88 CHECK, 66 unique indexes, 9 filtered indexes, 9 trigger bảo vệ lịch sử. Seed vẫn 3 roles, 3 users, 6 categories, 30 món, 30 ảnh, 3 khu, 20 bàn, 7 hours, 11 settings = **113 records**. Orders/Payments/Reviews vẫn 0. Không chạy migrate deploy/reset/seed trong bước nghiệm thu này.

### SQL integration auth và outbox: 24 PASS

`scripts/test-auth-database.ts` thực thi trên SQL Server thật, kiểm tra DB_NAME và từ chối production. Provider được inject chỉ trong NODE_ENV=test; AES-256-GCM/HMAC, SQL writes, leases, conditional updates và query đều thật. Script chụp counts của cả 36 bảng + history và toàn bộ Users trước/sau trong bộ nhớ; không in password hash, OTP, capability hoặc giá trị cấu hình.

Phạm vi gồm đăng ký email/SĐT và bcrypt/unverified flags; duplicate email/phone không ghi đè owner/hash; ADMIN không bị tiết lộ hoặc xác minh; role injection/weak password/terms bị chặn; wrong/correct/expired/replayed OTP; 5 attempts và resend phục hồi; cooldown và quota không bị reset khi rotate challenge; capability chéo bị từ chối; recovery bằng mật khẩu gốc giữ profile/hash và vô hiệu mã/outbox cũ; outbox lỗi còn ciphertext an toàn, retry thành công và purge; claim đồng thời không gọi provider lặp; mã hết hạn không gửi tiếp.

Các calls đăng ký/verify đồng thời được chạy trong một outer transaction rollback. Conditional SQL chứng minh một identity/một consume. Bài độc lập dùng **hai SQL connections với @@SPID khác nhau**: applock Exclusive bị từ chối trong khi transaction thứ nhất còn giữ, được lấy lại sau rollback. Đây không phải stress test HTTP nhiều process/transactions commit độc lập; phạm vi đã kiểm tra được ghi rõ thay vì gộp thành bảo đảm concurrency toàn hệ thống.

Có thêm kiểm tra service transaction thật bên ngoài harness: cố ý làm lỗi envelope sau khi User/OTP đã insert; transaction rollback, không còn User/OTP tương ứng và không gọi provider. Tất cả bảng/Users cuối giống trước; không có cleanup DELETE hoặc dữ liệu kiểm thử bền vững.

Outbox retry dùng lease 120 giây, fencing attempts/leasedUntil, tối đa 5 attempts và backoff 5–60 giây. Một worker nền xử lý một event mỗi tick; CLI có batch riêng. Gửi diễn ra sau transaction đăng ký, không giữ SQL transaction trong lúc chờ SMTP. Trạng thái SENT chỉ là provider acceptance. **At-least-once còn cửa sổ gửi lại khi process chết sau acceptance trước SQL mark**; stable Message-ID/retry hữu hạn giúp kiểm soát nhưng không bảo đảm exactly-once delivery.

### Các lỗi vừa sửa đã kiểm tra lại

- OTP/capability hết hạn trong lúc chờ applock hoặc budget: lấy timestamp mới và bổ sung điều kiện expiresAt/attempts/consumedAt khi update. Ba regression unit cases sau điểm chờ đều PASS; SQL expiry/replay cũng PASS.
- Axios timeout 12 giây ngắn hơn SMTP timeout: register/resend nay trả capability/QUEUED trước provider I/O; SQL integration xác nhận phải dispatch worker riêng, không có fake SENT từ response đăng ký.
- Challenge consumed/superseded/hết lượt thử không còn hiển thị chờ gửi như mã còn dùng được; trạng thái terminal được xử lý và resend phục hồi khi phù hợp.
- Worker batch dài khi shutdown: tick nền xử lý một item, timeout dừng 35 giây so với provider timeout hữu hạn. Không giả bảo đảm giao thư exactly-once khi process bị kill.
- Frontend/backend password policy Unicode/NUL được đồng bộ; tests xác minh chữ hoa/thường/số Unicode, giới hạn UTF-8 và NUL bị chặn.
- Mất capability có thể khởi động lại bằng mật khẩu gốc cho CUSTOMER ACTIVE/kênh chưa xác minh; không biến đăng ký lại thành đổi mật khẩu hoặc đổi chủ tài khoản. Kiểm tra SQL recovery PASS.

### DOM, accessibility và visual QA

Thêm `client/src/pages/AuthAccessibility.test.tsx`, dùng React Testing Library + axe-core 4.14.1 với fixtures có nhãn. Sáu cases PASS: form controls/labels; lỗi tiếng Việt gắn aria-describedby; dialog có tên, Escape và trả focus; trang chưa có capability có link phục hồi; QUEUED/OTP guidance và không render token; lỗi server có alert/retry, không giả success. Axe không phát hiện violation trong các DOM được kiểm tra.

Rule color-contrast bị tắt vì jsdom không đo paint/layout. Các test này không xác minh responsive breakpoints, màu tương phản thực tế, viewport, inbox hoặc OTP thật. Browser access host ở lượt trước báo unavailable; một lần Chrome native mở được trang đăng ký chỉ là quan sát đơn lẻ. Vì chưa có bộ desktop/mobile/OTP render đủ bằng chứng, **Visual QA = BLOCKED_ENVIRONMENT**.

### External integrations và việc còn lại

`auth:delivery:check` hiện chỉ báo tên biến thiếu, không giá trị: SMTP cần MAIL_ENABLED=true cùng SMTP_HOST/PORT/SECURE/USER/PASSWORD/FROM; SMS cần SMS_ENABLED=true, SMS_PROVIDER=twilio và SMS_ACCOUNT_SID/SMS_AUTH_TOKEN/SMS_FROM. Cấu hình hiện chưa đủ như bảng cổng trên. Không tạo credential giả hoặc dùng provider test trong production.

Người vận hành điền secret trực tiếp vào `.env`, restart API rồi dùng địa chỉ/số nhận thử do mình kiểm soát. Diagnostic mặc định chỉ kiểm kết nối SMTP khi đủ cấu hình; `-- --send-email` gửi email connectivity **không có OTP**, không tạo tài khoản và không chứng minh người nhận thấy OTP. Phải kiểm riêng SMTP/provider chấp nhận OTP, người dùng thực sự nhận và nhập mã trên React; chưa làm thì vẫn BLOCKED/NOT_RUN. Hướng dẫn ở [AUTH_SETUP_WINDOWS](AUTH_SETUP_WINDOWS.md).

Không còn lỗi code làm fail các gate trên. Còn technical debt bundle 751.90 kB, giới hạn visual/external và crash window at-least-once. Production cần TLS hợp lệ, credential mạnh, runtime DB ít quyền, quy trình key rotation/multi-key và kiểm thử concurrency lớn trên database test riêng. Giữ các khóa outbox hiện có khi còn pending envelopes; không tự rotate để chữa lỗi SMTP.

### File đã thêm/hoàn thiện trong PROMPT 03

| Nhóm | File chính |
| --- | --- |
| Backend auth | server/src/modules/auth/auth.config.ts, auth.crypto.ts, auth.validators.ts, auth.types.ts, auth.repository.ts, auth.service.ts, auth.controller.ts, auth.routes.ts và các file *.test.ts cùng module |
| Messaging/outbox | server/src/modules/messaging/messaging.config.ts, otp-provider.ts, otp-template.ts, otp-outbox.ts, otp-outbox.test.ts; server/src/services/auth-outbox-worker.ts |
| App/security wiring | server/src/app.ts, server.ts, validators/environment.ts, middlewares/error-handler.ts, auth-rate-limit.ts, auth-rate-limit.test.ts |
| Frontend | client/src/pages/RegistrationPage.tsx, VerificationPage.tsx, RegistrationPage.test.tsx, AuthAccessibility.test.tsx; services/auth.ts, auth.test.ts, registration-validation.ts; styles/auth.css; App.tsx, components/Header.tsx |
| Scripts/toolchain | scripts/test-auth-database.ts, auth-outbox.ts, check-auth-delivery.ts; root/server/client package.json và package-lock.json, .env.example; nodemailer/bcryptjs runtime, axe-core chỉ dev |
| Tài liệu | PROGRESS, TEST_REPORT, API_SPEC, ROADMAP, MASTER_SPEC, ARCHITECTURE, DATABASE_DESIGN, SETUP_WINDOWS, AUTH_SETUP_WINDOWS và README root |

`.env` là cấu hình local/ignored; không đưa secret vào source/báo cáo. Prisma schema và migration đã áp dụng được giữ nguyên. Danh sách trên mô tả phần công việc của PROMPT 03; do repo chưa có tracked baseline, không dùng git diff rỗng để tuyên bố đây là diff so với commit trước.

**Chưa đủ điều kiện nghiệm thu toàn bộ PROMPT 03. Code/logic PASS; external integration và visual QA BLOCKED. PROMPT 04 NOT_STARTED.**

## Hồ sơ — 26/11/2026: PROMPT 02 PASS

Môi trường: Windows 11, PowerShell 5.1, Node 26.6.0/npm 11.18.0; Prisma CLI/Client/adapter MSSQL **7.10.1**; SQL Server `DESKTOP-LA2KHPI:1433`, database `MaisonDoreeDB`, SQL login `maison_doree_dev`. Các kết quả SQL dưới đây là truy vấn thật, không dùng fake repository hoặc database khác. Không in credential, URL có secret hoặc hash mật khẩu.

### Khôi phục source và migration thực tế

Đã đọc MASTER_SPEC, DATABASE_DESIGN, PROGRESS và báo cáo cũ; kiểm tra package/workspaces, schema/config, seed, catalog và migration trên đĩa. Repository chưa có commit; `git status --short` hiển thị các thư mục/source untracked, `git diff` rỗng vì chưa có tracked baseline. Không thể dùng diff rỗng để kết luận source chưa thay đổi. Source hiện có được giữ và hoàn thiện.

Kiểm kê mới ngay trước deploy: **0 bảng, không có `_prisma_migrations`**, đúng MaisonDoreeDB; quyền CREATE TABLE/ALTER có sẵn. Không dựa vào báo cáo phiên trước để coi database trống. Migration SQL được sinh bằng CLI local từ schema đã validate, bổ sung CHECK/index/trigger trước COMMIT trong cùng transaction. Review xác nhận không có thao tác DROP/TRUNCATE/DELETE dữ liệu.

Migration duy nhất **`202611260001_initial_restaurant_core`** đã áp dụng, finished và không rolled back; checksum trên đĩa khớp history. Deploy thêm một lượt trả **No pending migrations to apply**; status **Database schema is up to date**. Không tạo initial migration trùng, không dùng reset/db push hoặc sửa migration đã applied.

| Metadata SQL sau deploy | Số lượng đã xác minh |
| --- | ---: |
| Bảng ứng dụng / tổng gồm history | 36 / 37 |
| Foreign keys | 50 |
| CHECK constraints | 88 |
| Unique indexes, gồm primary keys | 66 |
| Filtered unique indexes, nằm trong 66 ở trên | 9 |
| Primary keys, gồm history | 37 |
| Trigger chống hard delete lịch sử/tài chính | 9 |

`db:verify` kiểm tra mọi bảng trong schema, FK NoAction và FK/CHECK enabled/trusted. Schema có đủ 25 bảng bắt buộc và 11 bảng phụ trợ đã giải thích trong [DATABASE_DESIGN](DATABASE_DESIGN.md). Tiền dùng Decimal(18,0), OrderItems giữ snapshot; thời gian dùng DateTime2 và convention UTC.

### Seed hai lần và dữ liệu thực tế

Hai lượt `npm run db:seed` đều exit 0 với các số lượng giống hệt nhau:

| Nhóm seed | Lần 1 | Lần 2 | Xác minh cuối |
| --- | ---: | ---: | ---: |
| Roles | 3 | 3 | 3 |
| Demo Users | 3 | 3 | 3 |
| Categories | 6 | 6 | 6 |
| MenuItems | 30 | 30 | 30 |
| MenuItemImages | 30 | 30 | 30 |
| DiningAreas | 3 | 3 | 3 |
| RestaurantTables | 20 | 20 | 20 |
| RestaurantHours | 7 | 7 | 7 |
| RestaurantSettings | 11 | 11 | 11 |
| Tổng | 113 | 113 | 113 |

Một kiểm tra bổ sung chụp đầy đủ các hàng thuộc chín nhóm trên trong bộ nhớ, chạy seed thêm một lần rồi so sánh: **toàn bộ giá trị, password hashes và timestamps giữ nguyên**. Bcrypt compare xác nhận cả ba hash khớp mật khẩu tương ứng trong private `.env`; chỉ in số lượng/boolean, không in dữ liệu nhạy cảm. Seed dùng bcrypt cost 12, SERIALIZABLE và transaction-owned applock; không reset mật khẩu khi chạy lại. `Orders=0`, `Payments=0`, `Reviews=0` sau mọi kiểm thử; không giả giao dịch thành công hoặc review.

### Các lệnh và kết quả cuối

Tất cả lệnh chạy từ root repository hiện tại bằng PowerShell.

| Lệnh | Kết quả thực tế |
| --- | --- |
| `npm install` | PASS, exit 0; postinstall generate thành công; audit 0 vulnerabilities. npm có nhắc allow-scripts cho ba package tooling, không gây lỗi generate/build. |
| `npm run db:validate` | PASS, schema hợp lệ. |
| `npm run db:generate` | PASS, Client 7.10.1 sinh từ đầy đủ schema; cũng chạy lại trong install/build. |
| `npm run db:check` | PASS, SELECT 1 thật qua PrismaMssql, root envFileLoaded=true. |
| `npm run db:migrate` | PASS, initial deploy thành công; lượt sau không còn pending. |
| `npm run db:status` | PASS, một migration và schema up to date. |
| `npm run db:seed` × 2 | PASS; cùng counts 113, không nhân bản. Kiểm tra bổ sung xác nhận toàn bộ hàng/hash/timestamp không đổi. |
| `npm run db:verify` | PASS, metadata và counts đúng bảng trên, không có dữ liệu giao dịch giả. |
| `npm run lint` | PASS, ESLint max-warnings 0. |
| `npm run typecheck` | PASS, client/server và scripts/config đều được kiểm tra strict. |
| `npm run build` | PASS, Prisma generate + Vite + Express TypeScript; còn cảnh báo JS chunk 719.87 kB, gzip 222.17 kB. |
| `npm run test` | PASS: **60 tests, 0 FAIL**, 7 files; client 7, server 53. Có repository-injected unit tests, được phân biệt với SQL integration bên dưới. |
| `npm run test:db` | PASS: **30 integration checks, 0 FAIL**; 24 SQL/API thành công và 6 lỗi mạng adapter thật. |
| `npm run dev` | PASS: Vite localhost:5173 và Express 127.0.0.1:3000 khởi động từ source hiện tại. |
| `npm run check:smoke -- --require-db` | PASS, frontend entry/CORS/health/readiness thật. |
| `npm run check:client-api -- --require-db` | PASS, Axios service frontend thật đọc và validate health/readiness thật. |

### SQL/API integration: 30 PASS, 0 FAIL

`scripts/test-database.ts` chạy **14 kiểm tra SQL**: filtered email/phone cho phép nhiều NULL, từ chối email/phone trùng, giá âm, sức chứa 0, status sai, FK category không có, khoảng reservation đảo, quota promotion vượt, quantity 0; snapshot giá đơn giữ nguyên sau đổi giá menu; trigger chặn hard delete; mọi dữ liệu probe đã rollback và counts bền vững không thay đổi. Chỉ xóa thử bản ghi của chính transaction kiểm thử để xác nhận trigger; không xóa dữ liệu người dùng.

Script tiếp tục **10 kiểm tra HTTP với repository/SQL thật**: readiness 200; cả năm Catalog API khớp SQL; giá chuỗi chính xác; phân trang không lặp; filter category+giá; input sai 400 và slug không tồn tại 404. Listener kiểm thử dùng cổng tạm rồi đóng, Prisma disconnect sau test.

`scripts/test-database-unavailable.ts` chạy **6 kiểm tra mạng thật** trong process riêng: adapter kết nối cổng TCP local đã đóng với credential ngẫu nhiên tạm, kiểm tra readiness và cả năm route catalog trả 503 `DATABASE_UNAVAILABLE`, không có data hoặc secret trong response. Không tắt SQL Server, sửa `.env` hay dùng repository giả để tạo kết quả này.

Sau đó khởi động development ở cổng tiêu chuẩn và kiểm tra lại:

| Route | HTTP | Dữ liệu đọc thật |
| --- | ---: | --- |
| `/api/v1/health` | 200 | status=ok |
| `/api/v1/health/ready` | 200 | status=ready sau truy vấn DB |
| `/api/v1/categories` | 200 | total=6 |
| `/api/v1/menu-items` | 200 | 20 hàng trang đầu, total=30 |
| `/api/v1/menu-items/:slug` lấy slug từ danh sách thật | 200 | Chi tiết món đã seed |
| `/api/v1/dining-areas` | 200 | total=3 |
| `/api/v1/restaurant-tables` | 200 | total=20 |

### Lỗi phát hiện và sửa trong PROMPT 02

- **P3019 ở deploy đầu**: installed Prisma 7.10.1 báo migration lock `sqlserver` không khớp provider nội bộ `mssql`. Lỗi xảy ra trước DDL; kiểm kê lại vẫn không có bảng/history. Sửa riêng `migration_lock.toml` thành `mssql`, giữ datasource `sqlserver`, deploy thành công. Không sửa checksum/history để che lỗi.
- **Lượt SQL integration đầu 23 PASS/1 FAIL**: mã bàn probe dài hơn cột NVARCHAR(30) nên nhận P2000 trước CHECK sức chứa. Rút ngắn mã test; lượt sau 24/24 PASS và rollback đầy đủ. Không nới schema để hợp thức hóa test.
- **Typecheck của script mất kết nối**: TS7022 với biến response; thêm kiểu `Response`, chạy lại typecheck PASS và test:db 30/30 PASS.
- **Metadata indexes**: truy vấn đầu gồm cả indexes hệ thống; giới hạn về sys.tables không phải system. Con số nghiệm thu chính xác là 66 unique indexes, không dùng số khảo sát 215.
- **Audit tooling**: thêm override effect 3.22.5 cùng major, giữ minimatch 11.0.7; install cuối báo 0 vulnerabilities, không nâng Prisma hoặc dùng audit fix force.

### File hoàn thiện và giới hạn

| Nhóm | File chính |
| --- | --- |
| Schema và migration | database/schema.prisma, constraints.sql, migrations/202611260001_initial_restaurant_core/migration.sql, migrations/migration_lock.toml, connection-url.ts; prisma.config.ts; .gitattributes |
| Seed | database/seed.ts, seed-data.ts; client/public/images/demo-dish.svg; .env.example chỉ tên biến/mẫu an toàn |
| API | server/src/app.ts và modules/catalog/catalog.repository.ts, catalog.routes.ts, catalog.validators.ts, catalog.types.ts |
| Kiểm thử/CLI | scripts/database-cli.ts, verify-database.ts, test-database.ts, test-database-unavailable.ts, tsconfig.json; catalog.routes.test.ts; server/src/validators/connection-url.test.ts |
| Toolchain | package.json, package-lock.json; bcryptjs và override effect, giữ Prisma7/SQL Server |
| Tài liệu | PROGRESS, TEST_REPORT, DATABASE_DESIGN, API_SPEC, DATABASE_MIGRATION_GUIDE, SEED_DATA_GUIDE, ARCHITECTURE, ROADMAP, database/ERD.md, database/README.md và README root |

**Không còn lỗi chặn PROMPT 02.** Bundle frontend còn lớn và visual QA chưa được nghiệm thu. Auth/OTP, booking concurrency, order/payment/refund services và tích hợp provider chưa triển khai/kiểm thử. Các thử SQL mutation ở lượt này là probe ngắn trong development với rollback; chưa có test DB riêng cho các bộ cạnh tranh/phá lỗi giai đoạn sau. Tài khoản development đã có db_owner từ trước; không tự sửa quyền. Trước triển khai cần DBA tách runtime least privilege, TLS hợp lệ và diễn tập backup/restore theo kế hoạch. Không coi schema hoặc trigger là bằng chứng đã hoàn thành toàn bộ nghiệp vụ.

Kết luận: **PROMPT 02 PASS** cho schema/migration/seed/queries/Catalog API đã giao. **PROMPT 03 NOT_STARTED**, không tự chuyển giai đoạn. Các phần dưới đây là hồ sơ lịch sử, trạng thái cũ chỉ áp dụng ở ngày ghi nhận.

### Final acceptance sau lần tiếp tục — 26/11/2026

Đã đọc lại PROGRESS/TEST_REPORT, kiểm tra Git/source và dùng đúng tên scripts đã khai báo. Chạy lại db:check/validate/generate/status/verify, lint/typecheck/build/test/test:db: **tất cả exit 0**, vẫn **60 unit/contract + 30 integration PASS, 0 FAIL**. Không thay schema, migration, seed hoặc frontend trong lượt xác nhận cuối.

Truy vấn mới vào `_prisma_migrations` và đối chiếu thư mục migration: **1 history row, 1 successful, 0 failed, 0 pending, 0 tên trùng; checksum SHA-256 khớp file**. Kiểm kê SQL sau integration vẫn 37 bảng tổng, 50 FK, 88 CHECK và 113 seed records theo bảng trên. Các FK/CHECK không bị disable/untrusted. Không chạy deploy/seed thêm vì đã đủ bằng chứng deploy no-op và full-row idempotency.

Smoke/Axios lúc đầu không kết nối được vì hai dev server không còn chạy sau gián đoạn. Sau `npm run dev`, strict smoke và Axios service thật đều exit 0; SQL readiness và catalog integration đạt. Không coi lỗi listener ban đầu là lỗi database hoặc sửa cấu hình để che lỗi.

`npm audit --json` mới trả **0 vulnerabilities**, trong đó **0 high/critical**. Review Catalog/connection URL/migration wrapper/seed không thấy blocker trong phạm vi đã đọc: Prisma filters/select allowlist, không nối query input vào SQL, DTO không lấy user/token/hash/contact, validation giới hạn phân trang/giá, lỗi DB/log được lọc; seed bcrypt cost 12 và transaction an toàn. Kiểm tra source/ignore không thấy credential token thật trong source; `.env` và generated client được Git ignore, secret ở `.env.example` trống. Scanner thô có thể khớp số TTL hoặc một phần số điện thoại minh họa; đã đối chiếu ngữ cảnh và không coi substring số thông thường là credential bị lộ. Không in giá trị bí mật để phân loại.

Giới hạn review bảo mật: không phải pentest/full audit. Technical debt trước production gồm validation TLS của DATABASE_URL explicit ở CLI, Catalog rate/load limiting, runtime DB least privilege/credential mạnh và SQL migration review thủ công vì regex không phải SQL parser. Cảnh báo Vite **719.87 kB** được giữ nguyên và ghi nhận technical debt; không tăng warning threshold hay thay frontend lớn trong PROMPT 02. Các điểm này không chặn nghiệm thu development hiện tại.

Bước tiếp theo khi được yêu cầu PROMPT 03: đăng ký CUSTOMER và xác minh email/phone, hash mật khẩu, OTP một lần/hết hạn/giới hạn thử, outbox SMTP/SMS thật, UI/validation và tests tương ứng. Cần kênh gửi thật/credential riêng trước khi nghiệm thu delivery; chưa có test gửi thì ghi BLOCKED cho integration đó. Chưa triển khai PROMPT 03 trong lượt này.

## Hồ sơ 23/11/2026: DATABASE_NOT_CONFIGURED đã khắc phục

PROMPT 01 đạt cổng nền tảng trong ROADMAP sau khi Prisma truy vấn SQL Server thật và readiness trả HTTP 200. Không triển khai PROMPT 02; không tuyên bố browser visual QA, schema nghiệp vụ hoặc 13 chức năng đã đạt.

| Kiểm tra | Kết quả thực tế |
| --- | --- |
| Nguyên nhân ban đầu | Root .env không tồn tại; chỉ .env.example có nội dung cấu hình. Dotenv không tự nạp tệp mẫu. |
| Biến bắt buộc runtime | DB_USER và DB_PASSWORD. Host/port/database có default; root .env cấu hình DESKTOP-LA2KHPI / 1433 / MaisonDoreeDB / maison_doree_dev. |
| Lần sau khi tạo .env | envFileLoaded=true, chỉ DB_PASSWORD thiếu; db:check exit 2, readiness 503 đúng thực tế. Người dùng nhập mật khẩu trực tiếp rồi lưu; không gửi qua chat. |
| SQL metadata chỉ đọc | SQL Authentication đã bật (WindowsOnly=0); MaisonDoreeDB tồn tại; login được yêu cầu không disabled/locked. Không tạo DB/login hoặc đổi security mode trong lượt này. |
| npm run db:check cuối | PASS, exit 0; SELECT CAST(1 AS int) thật qua PrismaMssql 7.10.1. CLI chỉ in path/cờ nạp env và trạng thái, không password/URL. |
| Cwd khác | Chạy tsx ../scripts/check-database.ts từ server/ cũng PASS và nạp đúng root .env. npm run db:check được định nghĩa tại root; gọi nguyên lệnh đó trong server/ không có script tương ứng, không phải lỗi dotenv. |
| Truy vấn bản build | SELECT value=1, DB_NAME()=MaisonDoreeDB, ORIGINAL_LOGIN()=maison_doree_dev; chứng minh SQL login/target thật, không fallback database. |
| Backend đang chạy cổng 3000 | /api/v1/health HTTP 200; /api/v1/health/ready HTTP 200, status=ready, database=connected. |
| Compiled backend | Dùng cùng root .env, readiness HTTP 200; test listener riêng đã đóng, không dừng frontend/backend người dùng đang chạy. |
| npm run lint | PASS, exit 0. |
| npm run typecheck | PASS, exit 0. Lỗi exactOptionalPropertyTypes lúc thêm helper đã được sửa bằng kiểu optional nhận undefined rõ ràng. |
| npm run build | PASS, exit 0; Prisma generate 7.10.1 và web/server compile đạt. Vite cảnh báo chunk lớn hơn 500 kB là giới hạn tối ưu frontend còn lại, không phải lỗi kết nối; không che warning bằng đổi threshold. |
| npm run test | PASS, 34 tests: client 7 + server 27, 5 test files. Có tests biến thiếu, password không bị trim sai, SQL/driver code lồng/cyclic, lỗi HTTP không lộ secret. Fixtures không thay bằng chứng truy vấn SQL thật. |
| npm run db:validate | PASS, schema hợp lệ. Chưa tạo migration hoặc seed. |
| npm run check:smoke -- --require-db | PASS, exit 0: frontend HTTP, health/CORS và DB readiness thật. |
| npm run check:client-api -- --require-db | PASS, exit 0: mã Axios client gọi health/readiness thật và Zod validate thành công. Không thay cho browser render. |
| Bí mật và Git | .env được gitignore; .env.example đã bỏ giá trị password/URL có credential. Chỉ kiểm tra cờ có/không, tên biến và metadata allowlist. Không ghi mật khẩu thật vào source/báo cáo. |

Lần tìm kiếm đầu lượt đã vô tình đưa một dòng URL có credential từ .env.example ra đầu ra công cụ. Sau phát hiện đã làm sạch tệp mẫu và không lặp lại giá trị đó. Không sử dụng giá trị mật khẩu mẫu để đoán thông tin đăng nhập; kết nối chỉ thành công sau khi người dùng nhập bí mật trong .env.

Đường dotenv: server/src/config/env.ts resolve root .env từ import.meta.url; src/config và dist/config có cùng độ sâu. db:check import cùng config với backend. Env tiến trình có ưu tiên hơn .env theo dotenv mặc định; không override bí mật được cấp từ bên ngoài. Backend đọc env một lần lúc khởi động, nên cần khởi động lại sau khi chỉnh .env.

DATABASE_URL là biến dành cho Prisma CLI khi truy cập database/migrate; không cần cho singleton runtime dùng DB_* hoặc cho generate/validate cấu trúc. Chuỗi này vẫn để người vận hành cấu hình riêng trước các bước CLI cần DB ở PROMPT 02.

Tệp đã sửa/thêm trong lượt: .env (local/ignored), .env.example, scripts/check-database.ts; server/src/config/env.ts và prisma.ts; validators/database.ts; services/database-error.ts, health.service.ts, database-error.test.ts; middlewares/error-handler.ts; app.test.ts; README.md và tài liệu PROGRESS/TEST_REPORT/SETUP_WINDOWS. Không thay kiến trúc, nâng Prisma, xóa project/database, chạy DDL, cấp quyền hay push.

Giới hạn còn lại: visual/browser QA chưa được chạy lại; các integration nghiệp vụ và migrations vẫn thuộc các giai đoạn sau. PASS ở đây chỉ áp dụng cổng nền tảng PROMPT 01 và sửa cấu hình DB, không phải toàn bộ hệ thống.

## Hồ sơ 11/11/2026: PROMPT 01 từng BLOCKED

Cập nhật ngày 11/11/2026, `Asia/Ho_Chi_Minh`. Tiếp tục trực tiếp source sau gián đoạn usage limit; không xóa project, tạo lại repo, thay cấu hình SQL security hoặc chuyển PROMPT 02. Nền tảng React/Express chạy được; cổng kết nối Prisma tới database đích và kiểm tra giao diện trình duyệt chưa đạt.

### Lệnh đã thực thi và bằng chứng

| Lệnh / kiểm tra | Kết quả | Bằng chứng và giới hạn |
| --- | --- | --- |
| `git status --short --untracked-files=all` | PASS | Source hiện có được giữ; repo chưa có commit nên các tệp vẫn untracked. Không push. |
| `npm install` | PASS / exit 0 | Lockfile npm workspaces client/server; postinstall generate Prisma 7.10.1 thành công. |
| `npm run lint` | PASS / exit 0 | ESLint kiểm tra source/config/scripts, không warning. |
| `npm run typecheck` | PASS / exit 0 | TypeScript strict client/server và scripts/prisma config. |
| `npm run build` | PASS / exit 0 | Vite 8.3.8 build client; tsc build server/generated Prisma ESM; không cần database để compile. |
| `npm run test` | PASS / exit 0 | 4 test files; client 7 + server 15 = **22 tests**. Server HTTP tests ghi rõ injected readiness probe; không coi mock là SQL-success. |
| `npm run db:generate` | PASS / exit 0 | Prisma Client 7.10.1 từ database/schema.prisma vào server/src/generated/prisma; không tạo bảng/DB. |
| `npm run db:validate` | PASS / exit 0 | Schema SQL Server hợp lệ; không cần credential để validate cấu trúc. |
| `npm run dev` | PASS khởi động | Một lệnh chạy Vite localhost:5173 và Express 127.0.0.1:3000; đã gọi HTTP thật. Tiến trình kiểm tra được dừng khi bàn giao, người dùng chạy lại bằng cùng lệnh. |
| `npm run check:smoke` | PASS phần HTTP / exit 0 | React entry page HTTP 200; Express health 200; CORS khớp localhost:5173. DB ghi BLOCKED riêng, không fake PASS. |
| `npm run check:client-api` | PASS phần Axios / exit 0 | Vite nạp chính module services/health.ts của client; Axios thật gọi backend đang chạy, Zod xác minh response; readiness 503 được giữ nguyên. Đây là integration bằng mã frontend, không phải browser render. |
| Compiled server `npm run start --workspace @maison-doree/server` với API_PORT=3001 riêng | PASS | node dist/server.js khởi động; health 200, readiness vẫn 503. Không chiếm cổng dev 3000. |
| `npm run db:check` | BLOCKED / exit 2 | Lần chạy cuối với tsx 4.23.15 truyền đúng exitCode 2. DATABASE_NOT_CONFIGURED vì DB_USER/DB_PASSWORD trống; không có SQL-success. Lần chạy với tsx cũ trước cập nhật từng trả npm exit 1. |
| `npm run check:smoke -- --require-db` | BLOCKED / exit 2 đúng dự kiến | HTTP frontend/API đạt, nhưng cổng bắt buộc DB không được chuyển PASS khi readiness 503. |
| .NET Windows Authentication, master qua TCP | PASS chỉ kết nối khảo sát | SQL Server 15.0.2000.5, MSSQLSERVER default instance, TCP 1433, encrypt TRUE, WindowsAuthOnly=1. SELECT sys.databases lọc MaisonDoreeDB trả 0 hàng theo quyền hiện tại. |
| PrismaMssql 7.10.1 với integratedSecurity=true, không password | BLOCKED | Probe trực tiếp tới master thất bại trước SELECT: ELOGIN, Login failed for user ''. Adapter hiện không tự lấy Windows identity; không thay auth mode để bỏ qua lỗi. |
| Readiness qua Prisma với cổng TCP không lắng nghe | PASS nhánh lỗi | HTTP thật qua compiled app, không injected probe: 503 DATABASE_UNAVAILABLE, không data ready và không lộ credential. Password probe chỉ sinh ngẫu nhiên trong process, không ghi source/env/file hoặc gửi SQL Server thật. |
| VITE_API_URL không hợp lệ | PASS kiểm tra từ chối | Build riêng client với URL thiếu scheme trả exit 1 đúng mong đợi, lỗi cấu hình rõ trước khi mount React; biến môi trường được phục hồi. |
| TypeScript lint qua stdin sau minimatch override | PASS kiểm tra phát hiện lỗi | ESLint bắt biến TS không dùng, exit 1 đúng mong đợi; không tạo file probe. |
| `npm audit`, `npm audit --omit=dev` | PASS / exit 0 | 0 vulnerabilities tại thời điểm kiểm tra. |
| Browser/visual QA | BLOCKED | Browser access host unavailable. Fallback Chrome bị Computer Use dừng vì không xác định được URL đủ chắc chắn để áp dụng policy; đã dừng UI automation. Chưa có bằng chứng hiển thị desktop/tablet/mobile. |
| Kiểm tra tài liệu cuối lượt | PASS | Strict UTF-8, không trailing whitespace, code fences cân bằng, link nội bộ tồn tại; generated client/.env/upload bị gitignore. |

Node đang dùng 26.6.0, npm 11.18.0. Metadata package Prisma 7.10.1 cho phép `>=24`; đã kiểm chứng install/generate/build thực tế, không thay Node toàn máy. Readiness chỉ kiểm tra kết nối bằng SELECT; schema nghiệp vụ/migrations chưa nằm trong PROMPT 01.

### Lỗi đã phát hiện và sửa

- Lần install ở phiên trước thất bại vì `@db.DateTime2(3)` không hợp lệ trong connector đang dùng. Đã sửa thành `@db.DateTime2`; generate/validate đạt. Quá trình chuyển toolchain lint ở phiên trước từng gặp ERESOLVE với dependency cũ; dependency backup được giữ trong artifacts, install hiện tại đạt và không xóa source.
- Lần test đầu phiên tiếp tục: client 4 PASS/1 FAIL, server 15 PASS. Selector `/Về trang chủ/i` khớp cả logo và CTA; đổi thành match tên chính xác và giữ nguyên hành vi UI.
- `decodeURIComponent` trên hash malformed từng có thể làm toàn trang rơi vào error boundary; đã bỏ qua fragment sai và thêm hai regression cases.
- VITE_API_URL từng parse khi import trước error boundary; dùng chung validator và kiểm tra ở Vite dev/build để cấu hình sai bị chặn sớm. URL không nhận credential/query/fragment.
- Audit đầu phiên có 13 advisories: 2 critical, 1 high, 10 moderate. Nâng concurrently 9.2.5 và Zod 4.6.7; pin minimatch 11.0.7 bằng override cho tooling, rồi chạy lại lint/typecheck/test/build và audit. Advisory upstream: [glob amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249), [bản vá minimatch](https://github.com/isaacs/minimatch/releases/tag/v11.0.7). Không dùng `npm audit fix --force` hoặc nâng Prisma 8.
- Cập nhật tsx 4.23.15 cho runtime Node hiện có và thêm extension `.ts` trong import của Vite config để bỏ cảnh báo đã quan sát. npm còn warning allow-scripts cho các package build; generate/build đã chạy thành công, chưa tự thay cài đặt tin cậy toàn máy.
- Probe lint phụ trợ đầu tiên qua `npm exec` bị npm/PowerShell parse sai đối số; chạy lại trực tiếp ESLint .cmd qua PowerShell đạt kết quả từ chối mong đợi. Không nhầm lỗi CLI này với lỗi ứng dụng.

### Tệp được tạo/hoàn thiện trong PROMPT 01

| Nhóm | Tệp / phần thay đổi |
| --- | --- |
| Root/toolchain | package.json, package-lock.json, .npmrc, eslint.config.mjs, .gitignore, .env.example; npm workspaces, exact versions và 6 lệnh yêu cầu. |
| Frontend | client/package.json, vite.config.ts, tsconfig.json, index.html, public/maison-mark.svg; src/App/main/styles; components/layouts/pages/services/hooks/contexts; config/api-url.ts và 7 unit cases. |
| Backend | server/package.json, tsconfig*.json, vitest.config.ts; src/app/server/config/routes/controllers/services/middlewares/validators và 15 tests. |
| Prisma | prisma.config.ts, database/schema.prisma, database/README.md; generated client bị gitignore, không migration/seed. |
| Kiểm tra | scripts/check-database.ts, smoke.mjs, check-client-api.mjs, tsconfig.json; giữ script PROMPT 00 như bằng chứng lịch sử. |
| Tài liệu | README.md, docs/ARCHITECTURE.md, API_SPEC.md, ROADMAP.md, PROGRESS.md, SETUP_WINDOWS.md và TEST_REPORT.md. |

Trong lượt tiếp tục này chỉ sửa source/cấu hình còn lỗi và bổ sung validator/script kiểm tra còn thiếu; không tạo lại những tệp đã có. Không ghi mật khẩu thật, tạo/xóa database hoặc restart SQL Server.

### Điều kiện còn thiếu trước PROMPT 02

Quản trị viên cần xác nhận/tạo database MaisonDoreeDB và phương thức đăng nhập adapter hỗ trợ. Với instance hiện Windows-only, SQL login riêng yêu cầu quản trị viên chủ động chọn Mixed Mode và thời điểm restart; không thực hiện tự động. Mật khẩu điền riêng trong .env, runtime không dùng sa/sysadmin/db_owner. Hướng dẫn chi tiết ở [SETUP_WINDOWS](SETUP_WINDOWS.md). Sau đó cần `npm run db:check` và health/ready thật đạt 200; kiểm tra giao diện thủ công hoặc qua công cụ khi khả dụng. **Chưa đủ điều kiện chuyển PROMPT 02.**

## Hồ sơ lịch sử PROMPT 00

Các phần dưới giữ kết quả ở giai đoạn chỉ có tài liệu; câu “chưa có mã nguồn/chưa chạy test” chỉ áp dụng tại thời điểm PROMPT 00.

Ngày thực hiện: 11/11/2026, múi giờ người dùng `Asia/Ho_Chi_Minh`. Phạm vi: khảo sát môi trường và kiểm tra bộ tài liệu. **Chưa chạy unit/integration/E2E của ứng dụng** vì chưa có mã nguồn/package ở PROMPT 00. Không có báo cáo Vitest/Supertest PASS, không có giao dịch thanh toán đã thử.

Kết luận nghiệm thu **PROMPT 00: PASS** trong phạm vi khảo sát/tài liệu, dựa trên 14 kiểm tra tự động đạt và review thiết kế. Lỗi `sqlcmd` cùng các cấu hình ngoài còn thiếu được giữ rõ ở phần dưới và PROGRESS; các vấn đề đó không được tính là test ứng dụng đã đạt.

## Bằng chứng môi trường thực tế

| Mục | Lệnh/phương pháp đã chạy | Kết quả thực tế |
| --- | --- | --- |
| Nội dung yêu cầu | `Get-Content -Raw -Encoding UTF8 -LiteralPath <tệp đính kèm>` | Đọc được yêu cầu tiếng Việt; phạm vi chỉ PROMPT 00 |
| Thư mục | `Get-Location`, `Get-ChildItem -Force`, `rg --files` với các manifest/README/AGENTS | Ban đầu không có tệp; cwd đúng `C:\Users\MyPC\Documents\nhahangMaisonDoree`. `rg` không có match ở thư mục trống không phải test ứng dụng thất bại |
| OS | `Get-CimInstance Win32_OperatingSystem` | Windows 11 Pro 10.0.26200, 64-bit |
| PowerShell | `$PSVersionTable.PSVersion` | 5.1.26100.9818 |
| Node | `node --version` | Exit 0, v26.6.0; chưa xác minh build với stack, không khẳng định không chạy được |
| npm | `npm --version` | Exit 0, 11.18.0 |
| Git | `git --version` | Exit 0, 2.55.0.windows.3 |
| Công cụ | `Get-Command` cho node/npm/npx/git/sqlcmd/docker/code/pwsh | Node/npm/npx/Git/sqlcmd/VS Code có trên PATH; Docker và PowerShell 7 không có trên PATH, đều không bắt buộc cho PROMPT 00 |
| SSMS | Kiểm tra tệp cài đặt và ProductVersion | SSMS 20.2.37.0 tại `C:\Program Files (x86)\Microsoft SQL Server Management Studio 20\Common7\IDE\Ssms.exe`; không trên PATH |
| SQL services | `Get-Service` lọc MSSQL/SQLBrowser | MSSQLSERVER Running; SQLBrowser Stopped; default instance không đòi Browser |
| SQL CLI | `sqlcmd -S localhost -E -C -d master -l 8 -b -W -s '|' -Q <các SELECT khảo sát>` | **FAIL / exit 1**: Microsoft ODBC Driver 17: Data source name not found and no default driver specified. Không có SELECT nào thành công qua sqlcmd |
| ODBC | `Get-OdbcDriver` lọc tên SQL Server | Không thấy ODBC Driver 17/18; có SQL Server/Native Client 11.0 và RDA 11.0. Chỉ kiểm kê, không cài driver |
| SQL fallback | .NET `System.Data.SqlClient`, Integrated Security, master; chỉ `SELECT` SERVERPROPERTY/sys.dm_exec_connections/sys.databases | **PASS**, mở kết nối được. ProductVersion 15.0.2000.5, RTM, Enterprise Evaluation Edition (64-bit), WindowsAuthOnly=1; kết nối đầu tiên Shared memory, encrypt_option TRUE |
| TCP port | `Test-NetConnection localhost -Port 1433 -InformationLevel Quiet` | True; chỉ chứng minh cổng lắng nghe, được kiểm tra SQL/TCP riêng ở dòng kế |
| SQL TCP | .NET connection `Data Source=tcp:localhost,1433;Initial Catalog=master;Integrated Security=True;Encrypt=True;TrustServerCertificate=True;Connect Timeout=8` và SELECT | **PASS**, net_transport TCP, local_tcp_port 1433, encrypt_option TRUE, ProductVersion 15.0.2000.5. Đây là Windows auth, không chứng minh Prisma/SQL-auth hoạt động |
| Tên DB dự kiến | SELECT `sys.databases` lọc MaisonDoree/MaisonDoreeShadow/MaisonDoreeTest | 0 hàng dưới quyền hiện tại; không tạo, sửa hoặc xóa database |
| Config ngoài | Chỉ kiểm tra bool có/không các biến DATABASE_URL/SHADOW_DATABASE_URL/SMTP_HOST/GOOGLE_CLIENT_ID/SMS_API_KEY/VNPAY_TMN_CODE/MOMO_PARTNER_CODE | Tất cả false trong process hiện tại; không kiểm tra tài khoản bên ngoài và không đọc/in credential |
| Khởi tạo repo | `git init --initial-branch=main .` | Exit 0; `.git` nằm trong dự án |
| Phạm vi Git | `git rev-parse --show-toplevel`, `git remote -v` | Root đúng project, không có remote; không commit/push |

Probe SQL bỏ qua kiểm tra chứng chỉ **chỉ trong truy vấn local** qua `TrustServerCertificate=True`/`-C`; không được coi là xác minh chứng chỉ TLS production. Không dùng kết nối này làm bằng chứng adapter MSSQL đã hoạt động. SQL Server đang là bản Evaluation RTM; cần kiểm tra thời hạn/license và cập nhật trước nghiệm thu triển khai.

## Kiểm tra tài liệu

Lệnh tái chạy, tại thư mục dự án:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-Prompt00.ps1
git diff --check
git status --short
```

Đã thực thi script: **14 PASS, 0 FAIL, exit code 0**. Những mục kiểm tra gồm:

1. Đủ 8 tài liệu không rỗng, đọc được bằng UTF-8 strict.
2. Đủ 13 tiêu đề FR-01 đến FR-13.
3. Đủ vai trò và 4 màu nhận diện bắt buộc.
4. Các công nghệ bắt buộc có trong quyết định thiết kế.
5. Đúng 18 hàng roadmap PROMPT 00–17, đủ node trong dependency map.
6. Đúng 18 hàng tiến độ với trạng thái hợp lệ, không có giai đoạn triển khai tương lai bị ghi PASS.
7. Có hợp đồng Decimal(18,0), UTC/VN, SERIALIZABLE, applock và Idempotency-Key; không khai báo Prisma enum.
8. Liên kết Markdown tới tệp nội bộ tồn tại và không vượt thư mục dự án.
9. Credential trong `.env.example` để trống, dịch vụ ngoài mặc định tắt, không có secret VITE.
10. Git root đúng thư mục dự án.
11. Ignore bảo vệ `.env` mọi workspace, upload, dependency và backup; `.env.example` vẫn có thể quản lý trong Git.
12. Không có scaffold/schema/migration SQL vượt phạm vi PROMPT 00.
13. Code fences Markdown cân bằng.
14. Toàn bộ tệp văn bản tạo trong giai đoạn không có trailing whitespace hoặc conflict marker.

Lần chạy đầu có **11 PASS, 1 FAIL** ở kiểm tra ignore: Windows PowerShell 5.1 đưa ký tự CR vào đường dẫn khi pipe `--stdin` tới Git, gây kết quả âm giả. Đối chiếu `git check-ignore -v --no-index` bằng đối số trực tiếp xác nhận rule đúng; đã sửa script truyền đường dẫn bằng argument, bổ sung 2 kiểm tra nội dung và chạy lại đạt 14/14. Không che lỗi `sqlcmd`/ODBC ở bảng môi trường.

`git diff --check` đã chạy exit 0; vì repo mới và tệp chưa được stage, lệnh này không tự kiểm tra nội dung untracked. Kiểm tra whitespace cho toàn bộ tệp tạo mới được thực hiện bởi mục 14 của script. `git status --short` xác nhận chỉ có các tệp mới trong project; chưa commit/push.

Kiểm tra tự động này không chứng minh tính đúng của thuật toán concurrency hoặc bảo mật. Cần đọc chéo kiến trúc, DB và API để xác nhận hợp đồng thống nhất; những hành vi đó chỉ được nghiệm thu sau khi có implementation và SQL Server thật.

Đã duyệt chéo đặc tả/kiến trúc/DB/API và đồng bộ cách tính doanh thu sau hoàn tiền, phí phục vụ trong tổng đơn, TTL booking PENDING, phạm vi khuyến mãi, chuyển trạng thái payment có bằng chứng và điều kiện review theo order COMPLETED. Thiết kế challenge/outbox được làm rõ để không cần lưu OTP rõ. Đây là review thiết kế, không phải test code.

## Tệp đã tạo trong PROMPT 00

| Tệp | Nội dung |
| --- | --- |
| [MASTER_SPEC.md](MASTER_SPEC.md) | 13 chức năng, quyền, luồng, UI và tiêu chí nghiệm thu |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Frontend/backend/database, modular monolith và quyết định kỹ thuật |
| [DATABASE_DESIGN.md](DATABASE_DESIGN.md) | Thực thể, ràng buộc/index, transaction và migration plan |
| [API_SPEC.md](API_SPEC.md) | Hợp đồng API/RBAC, validation, idempotency và realtime |
| [ROADMAP.md](ROADMAP.md) | 18 giai đoạn và dependency map |
| [PROGRESS.md](PROGRESS.md) | Trạng thái giai đoạn và cổng tích hợp |
| [TEST_REPORT.md](TEST_REPORT.md) | Báo cáo PROMPT 00, lệnh/kết quả thực tế và giới hạn |
| [SETUP_WINDOWS.md](SETUP_WINDOWS.md) | Windows, SQL Server và các thao tác cấu hình thủ công |
| [README.md](../README.md) | Điểm vào bộ tài liệu và lệnh kiểm tra |
| [.gitignore](../.gitignore) | Loại secret, runtime data và build khỏi Git |
| [.env.example](../.env.example) | Hợp đồng cấu hình, không credential |
| [Test-Prompt00.ps1](../scripts/Test-Prompt00.ps1) | Kiểm tra nghiệm thu tài liệu có thể tái chạy |

Ngoài 12 tệp trên chỉ có metadata `.git` khởi tạo cục bộ; không sửa repo cha hoặc repo ngoài workspace.

## Các kiểm thử ứng dụng dự kiến — CHƯA CHẠY

| Nhóm | Bằng chứng cần ở giai đoạn triển khai |
| --- | --- |
| Unit Vitest | Validation, state machines, tiền/khuyến mãi làm tròn, UTC/VN và khoảng ngày, chuẩn hóa email/SĐT |
| API Supertest + SQL Server test DB | Persistence thật, auth/OTP/token rotation, RBAC/ownership/CSRF, menu/search, order/review, admin/report |
| Concurrency SQL Server | N yêu cầu đặt cùng bàn; đổi giờ/bàn cùng lúc; mã hết lượt; webhook song song/lặp; idempotency cùng key khác payload; rollback/deadlock/retry |
| Provider integration thật | SMTP nhận thư, SMS OTP, Google callback đúng state/PKCE, VNPay/MoMo sandbox callback/IPN/chữ ký/amount/reference và đối soát |
| Browser E2E | 13 FR theo CUSTOMER/STAFF/ADMIN, desktop/tablet/mobile, loading/error/empty states, keyboard và truy cập trực tiếp URL |
| Báo cáo/Excel | Chỉ giao dịch settled/verified; trừ refund, lọc VN timezone, không nhân số tiền do join; file Excel mở/đọc lại đúng và an toàn |
| Release Windows | Clean install/lockfile/migrations, runtime DB user, certificate, backup và restore trên DB riêng; không reset DB hiện hữu |

Mock provider chỉ được dùng để kiểm tra handler/chữ ký/nhánh lỗi riêng biệt và phải gắn nhãn; không dùng mock làm bằng chứng thanh toán hay OTP thực tế thành công. Không nghiệm thu toàn hệ thống khi các cổng ngoài trong [PROGRESS](PROGRESS.md) vẫn BLOCKED.

## Tài liệu chính thức đã đối chiếu

Phiên bản Prisma 7 phải được chọn chủ động, không dùng tag `latest` có thể chuyển major: [Prisma release status](https://www.prisma.io/docs/orm/release-status). Hướng dẫn SQL Server v7 dùng driver adapter và cấu hình CLI riêng: [SQL Server quickstart v7](https://www.prisma.io/docs/v7/prisma-orm/quickstart/sql-server). Dải Node cụ thể được đối chiếu tại [system requirements v7](https://www.prisma.io/docs/orm/v7/reference/system-requirements); lựa chọn Node 24 là đề xuất tương thích, chưa cài/thay bản hiện có. Các thông tin online này hỗ trợ thiết kế, không phải bằng chứng runtime của máy.
