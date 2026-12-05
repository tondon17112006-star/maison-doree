# Maison Dorée — Đặc tả tổng thể

Ngày lập: 11/11/2026; làm rõ hợp đồng registration/OTP ngày 26/11/2026 theo PROMPT 03. Đây là đặc tả của toàn bộ 13 chức năng; bằng chứng triển khai/kiểm thử của từng giai đoạn được ghi riêng trong PROGRESS và TEST_REPORT.

## 1. Mục tiêu, phạm vi và nguyên tắc

Maison Dorée là hệ thống đặt bàn, đặt món và quản lý nhà hàng Á–Âu. Giao diện tiếng Việt, tiền tệ VND, múi giờ nghiệp vụ `Asia/Ho_Chi_Minh`; dữ liệu được lưu trong Microsoft SQL Server. Mục tiêu là ứng dụng full-stack thực tế cho khách hàng, nhân viên lễ tân/phục vụ và quản trị viên.

Phạm vi nghiệp vụ gồm đúng 13 chức năng ở mục 5. Các trang phải gọi API backend thật và các nghiệp vụ chính phải đọc/ghi SQL Server. Không dùng fake API hoặc dữ liệu mẫu để giả lập kết quả thanh toán. Dữ liệu seed nếu có phải được ghi rõ là dữ liệu phát triển và chỉ chạy trong database dành riêng cho phát triển/kiểm thử.

PROMPT 00 chỉ tạo đặc tả, kiến trúc, thiết kế dữ liệu/API, kế hoạch và báo cáo khảo sát. Không dựng toàn bộ website, không tạo giao dịch thử với nhà cung cấp, không sửa hoặc xóa database hiện có, không push GitHub.

Tham chiếu triển khai: [ARCHITECTURE.md](ARCHITECTURE.md), [DATABASE_DESIGN.md](DATABASE_DESIGN.md), [API_SPEC.md](API_SPEC.md), [ROADMAP.md](ROADMAP.md), [PROGRESS.md](PROGRESS.md), [TEST_REPORT.md](TEST_REPORT.md), [SETUP_WINDOWS.md](SETUP_WINDOWS.md).

## 2. Nền tảng bắt buộc và quy ước chung

| Phần | Công nghệ / quy ước |
| --- | --- |
| Frontend | React, Vite, TypeScript, Tailwind CSS, React Router, TanStack Query, React Hook Form, Zod, Lucide React, Axios |
| Backend | Node.js, Express, TypeScript; Prisma ORM **7** với Microsoft SQL Server connector và `@prisma/adapter-mssql` tương thích |
| Xác thực | JWT access token, refresh token có xoay vòng và thu hồi, bcrypt hoặc argon2 |
| Nghiệp vụ và tích hợp | Zod, Nodemailer, Socket.IO, Multer hoặc giải pháp upload an toàn, ExcelJS |
| Kiểm thử | Vitest, Supertest; kiểm thử tích hợp và concurrency trên SQL Server riêng, kiểm thử trình duyệt khi triển khai UI |
| Database | SQL Server; Prisma Migrate và SQL migration bổ sung; không SQLite/MongoDB/PostgreSQL; không Prisma enum |
| Trạng thái / vai trò | Chuỗi giá trị cho phép, Zod validation và SQL `CHECK` khi phù hợp; chuyển trạng thái qua service có phân quyền |
| Tiền | Prisma Decimal / SQL `decimal(18,0)` cho VND nguyên; API truyền chuỗi số nguyên thập phân; không tính tiền bằng floating point tùy tiện |
| Thời gian | Lưu thời điểm UTC bằng `datetime2` theo quy ước UTC; nhận ngày/giờ địa phương và quy đổi rõ ràng sang `Asia/Ho_Chi_Minh` |
| Quyền | Deny by default; kiểm tra vai trò và quyền sở hữu ở backend cho từng tài nguyên |
| Ghi dữ liệu nhạy cảm | Transaction, idempotency và audit cho đặt bàn, mã giảm giá, thanh toán; không ghi password/token/OTP vào log |

Không nâng sang Prisma 8 nếu chưa xác minh SQL Server được hỗ trợ. Phiên bản package cụ thể sẽ được khóa và kiểm chứng trong PROMPT 01–02.

### 2.1. Quyết định đề xuất cần xác nhận bằng cấu hình

Các giá trị sau là **đề xuất thiết kế**, chưa phải thông tin hoạt động thật của nhà hàng:

- Một lượt đặt bàn kéo dài mặc định 120 phút; có thể cấu hình thời lượng, thời gian đệm, giờ mở cửa, ngày nghỉ và giới hạn đặt trước.
- Khách phải đăng nhập và xác thực email hoặc số điện thoại trước khi đặt bàn, tạo đơn, thanh toán hoặc đánh giá. Khách vãng lai vẫn xem thực đơn/tìm kiếm được.
- Mỗi đơn áp dụng tối đa một mã giảm giá; không cộng dồn chương trình trừ khi có chính sách được triển khai và kiểm thử rõ ràng.
- Thuế, phí giao hàng, mức miễn phí và cửa sổ hủy không hardcode. Nếu chưa cấu hình chính sách cần thiết, backend từ chối nghiệp vụ tương ứng với lỗi có hướng xử lý.
- Tài khoản STAFF đại diện nhân viên lễ tân/phục vụ; quyền quản lý tài chính thủ công nằm trong phạm vi được ADMIN cấp thông qua chính sách của hệ thống và luôn được audit.
- Không mặc định tài khoản Google có email trùng là cùng một tài khoản. Liên kết tài khoản cần xác thực quyền sở hữu theo luồng an toàn.

Những thay đổi chính sách ảnh hưởng giá, thanh toán hoặc hủy phải được cập nhật đồng bộ trong tài liệu, validation, migration khi cần và kiểm thử.

## 3. Vai trò và ma trận quyền

`GUEST` là trạng thái chưa đăng nhập, không phải vai trò lưu trong User. Ba vai trò lưu trữ là `CUSTOMER`, `STAFF`, `ADMIN`. Đăng ký công khai chỉ tạo `CUSTOMER`; client không được tự gửi quyền để nâng vai trò.

| Hành động | GUEST | CUSTOMER | STAFF | ADMIN |
| --- | --- | --- | --- | --- |
| Xem thực đơn, chi tiết món, tìm kiếm, xem đánh giá công khai | Có | Có | Có | Có |
| Đăng ký, xác thực, đăng nhập | Có | Tài khoản mình | Tài khoản mình | Tài khoản mình |
| Xem/sửa hồ sơ, đổi mật khẩu, đăng xuất phiên | Không | Chính mình | Chính mình | Chính mình |
| Xem khung giờ/bàn còn trống | Có, không lộ danh tính khách | Có | Có | Có |
| Đặt bàn, tạo đơn với tư cách khách | Không | Có, đã xác thực | Có qua nghiệp vụ tiếp nhận có audit | Có qua nghiệp vụ tiếp nhận có audit |
| Xem/hủy đặt bàn, đơn hàng | Không | Của mình, theo chính sách | Trong phạm vi vận hành, theo trạng thái | Toàn bộ, theo trạng thái |
| Gán bàn, tiếp nhận, check-in, no-show | Không | Không | Có | Có |
| Tiếp nhận đơn, chuyển trạng thái bếp/giao/phục vụ | Không | Không | Có | Có |
| Tạo yêu cầu thanh toán, xem biên nhận | Không | Đơn của mình | Đơn được xử lý | Toàn bộ |
| Xác nhận thu tiền mặt/POS/chuyển khoản có bằng chứng | Không | Không | Theo quyền vận hành được cấp | Có, có audit |
| Tự đánh dấu VNPay/MoMo thành công | Không | Không | Không | Không; phải đối soát hợp lệ |
| Viết/sửa đánh giá đủ điều kiện | Không | Trải nghiệm của mình | Không thay khách | Không thay khách |
| Ẩn/hiện đánh giá vi phạm, lưu lý do | Không | Không | Không | Có |
| CRUD danh mục, món, ảnh; lưu trữ món | Không | Không | Không | Có |
| Quản lý khu vực/bàn/chính sách nhà hàng | Không | Không | Đọc phục vụ vận hành | Có |
| Quản lý mã và chương trình khuyến mãi | Không | Không | Chỉ xem phần cần vận hành | Có |
| Xem báo cáo doanh thu, món bán chạy, xuất Excel | Không | Không | Không | Có |
| Quản lý vai trò và cấu hình tích hợp | Không | Không | Không | Có; không trả secret qua API |

Frontend ẩn chức năng không được phép để dễ dùng. Việc ẩn nút không thay thế authorization ở backend. Truy cập ID của người khác qua URL, API, export hoặc Socket.IO vẫn phải bị từ chối.

## 4. Luồng nghiệp vụ xuyên suốt

### 4.1. Khách đặt bàn và dùng bữa

Khách xem thực đơn → đăng ký/đăng nhập và xác thực → chọn ngày, giờ Việt Nam, số khách, khu vực → API tính availability → gửi đặt bàn kèm idempotency key → transaction kiểm tra lại và cấp bàn → khách nhận mã đặt bàn → STAFF xác nhận/check-in → khách hoặc STAFF tạo đơn tại bàn với quyền hợp lệ → nhà hàng tiếp nhận/chế biến/phục vụ → thu tiền và xác minh thanh toán → hoàn tất trải nghiệm → khách đủ điều kiện đánh giá.

Availability chỉ là ảnh chụp tại lúc đọc. API tạo/chỉnh đặt bàn phải khóa và kiểm tra lại trong transaction; kết quả tra cứu trước đó không đảm bảo chỗ đã được giữ.

### 4.2. Mang về và giao hàng

Khách chọn món → giỏ hàng → chọn `TAKEAWAY` hoặc `DELIVERY` → cung cấp thông tin nhận hàng hợp lệ → backend đọc lại giá/khả dụng, tính tiền và kiểm tra mã giảm giá → tạo đơn và ghi snapshot giá/địa chỉ → khách chọn phương thức thanh toán → nhà hàng xử lý đơn theo trạng thái → khách theo dõi kết quả và đánh giá sau hoàn tất.

Giỏ hàng ở client chỉ là ý định mua. Giá, tổng tiền, quyền áp dụng mã, tình trạng món, phí giao hàng và tổng phải trả do backend quyết định. Địa chỉ giao hàng phải thuộc vùng dịch vụ đã cấu hình; không cam kết tích hợp đội giao vận nếu chưa được cấu hình.

### 4.3. Thanh toán và khuyến mãi

Tạo đơn giữ/chốt quyền sử dụng mã theo chính sách có thời hạn → tạo một payment attempt có tham chiếu duy nhất → tiền mặt/POS/chuyển khoản được người có quyền xác nhận bằng chứng; VNPay/MoMo được webhook đã kiểm tra xác nhận → transaction cập nhật thanh toán, tổng đã thu và việc dùng mã → phát sự kiện sau commit → thông báo/biên nhận cho khách.

Callback trình duyệt chỉ hiển thị tiến trình và gọi lại API lấy trạng thái; không tự xác nhận tiền đã thu. Webhook gửi lặp hoặc phản hồi chậm không được tạo khoản thu/cấp mã trùng. Hủy đơn phải giải phóng quota mã đúng một lần theo chính sách. Hoàn tiền chỉ ghi nhận sau xác nhận đảo giao dịch hợp lệ; không chuyển sang `REFUNDED` chỉ vì đã gửi yêu cầu.

## 5. Đặc tả 13 chức năng bắt buộc

### FR-01. Đăng ký email hoặc số điện thoại, xác thực OTP/email

**Người dùng / trang:** GUEST; `/dang-ky`, `/xac-thuc` và trang gửi lại xác thực.

**Luồng và validation:** Nhập tên, đúng một email hoặc số điện thoại, mật khẩu và xác nhận mật khẩu; đồng ý điều khoản sử dụng. Backend chuẩn hóa email/SĐT Việt Nam, kiểm tra trùng bằng unique constraint, băm mật khẩu và chỉ tạo `CUSTOMER` chưa xác thực. PROMPT 03 dùng OTP 6 chữ số cho cả email SMTP và SMS provider, TTL mặc định 5 phút, tối đa 5 lần thử và cooldown gửi lại 60 giây. OTP cũ hết hiệu lực khi có challenge mới. SQL chỉ lưu HMAC gắn challenge, hạn dùng, số lần thử và consumedAt; consume/verifiedAt được bảo vệ bằng transaction/locking và conditional update. Không trả OTP, codeHmac, mật khẩu hoặc hash cho trình duyệt/log.

Capability `verificationToken` được cấp riêng cho challenge để cho phép chủ phiên verify/resend/status; có TTL, được gửi qua body/header, không đưa vào URL và không phải OTP hoặc phiên đăng nhập. Frontend chỉ lưu receipt/capability trong sessionStorage, không lưu OTP/mật khẩu, và lấy trạng thái xác minh từ API thật. Mất capability có thể đăng ký lại để khôi phục challenge cho CUSTOMER ACTIVE chưa archive, còn chưa xác minh kênh đang đăng ký và có password hash khớp; không thay tên/hash/profile. Kênh khác đã verified không tự xác minh kênh mới. Sai password, role nội bộ, account không hợp lệ hoặc kênh đó đã verified dùng challenge mồi không có user FK, không tiết lộ role hoặc cho xác minh account hiện hữu. `Users.status=ACTIVE` là trạng thái vận hành trong schema, còn quyền giao dịch yêu cầu emailVerifiedAt hoặc phoneVerifiedAt thật. Thay email/điện thoại ở giai đoạn sau phải xác thực lại định danh mới.

User/challenge/consent audit/outbox được ghi nguyên tử; nội dung gửi có OTP được mã hóa AEAD trong outbox và chỉ giải mã ngay trước gửi, purge khi gửi/hết hạn/đã dùng. Register/resend trả 202 QUEUED cùng capability sau commit, không chờ network. Worker gửi SMTP/provider bất đồng bộ, không giữ transaction user trong network call; frontend poll status thật. Delivery status phân biệt queued/failed/expired và provider accepted; không mặc định provider accepted là người nhận đã nhận. Outbox retry có lease/fencing và giới hạn; cửa sổ crash sau provider acceptance vẫn có thể gây gửi lại nên không cam kết exactly-once. Kênh gửi thật và credential điền riêng trong `.env`, không bật provider giả ở production.

**Tiêu chí nghiệm thu:** Đăng ký email và SĐT đều ghi User trong SQL Server; không thể tạo hai người dùng cùng định danh qua hai yêu cầu đồng thời. Mật khẩu không lưu dạng rõ. Mã đúng xác thực đúng tài khoản; mã sai/hết hạn/dùng lại bị từ chối. Gửi lại bị giới hạn và không làm lộ sự tồn tại tài khoản qua thông báo nhạy cảm. Thiếu SMTP/SMS khiến nhánh tương ứng được báo `BLOCKED` trong nghiệm thu, không giả gửi thành công.

### FR-02. Đăng nhập email/SĐT hoặc Google, chống brute-force

**Người dùng / trang:** GUEST; `/dang-nhap`, callback Google, hồ sơ và quản lý phiên.

**Luồng và validation:** Kiểm tra credential đã chuẩn hóa, trạng thái tài khoản và password hash. Giới hạn lần thử theo IP và định danh; có backoff/khóa tạm theo chính sách, phản hồi lỗi không tiết lộ mật khẩu hoặc sự tồn tại tài khoản. Google OAuth dùng Authorization Code, `state` và PKCE khi phù hợp; backend kiểm tra issuer, audience, chữ ký, hạn token, nonce và `email_verified` theo luồng được triển khai. Callback allowlist, không open redirect. Tài khoản chưa xác thực được dẫn sang xác thực, chưa có quyền tạo giao dịch.

JWT access token sống ngắn; refresh token ngẫu nhiên được hash trong SQL Server, xoay vòng mỗi lần refresh, phát hiện sử dụng lại để thu hồi token family. Cookie refresh phải `HttpOnly`, `Secure` khi HTTPS, SameSite phù hợp; bảo vệ CSRF theo kiến trúc triển khai. Đăng xuất thu hồi phiên; thay password/khóa tài khoản vô hiệu hóa phiên theo chính sách. Không lưu refresh token trong localStorage.

**Tiêu chí nghiệm thu:** Đăng nhập email/SĐT hợp lệ nhận phiên dùng được; sai mật khẩu bị từ chối; vượt ngưỡng bị chặn và kiểm thử được. Access token hết hạn, refresh xoay vòng, reuse và logout có kiểm thử. Không tự tạo quyền ADMIN từ request. Google chỉ đạt khi flow thật trên sandbox/credential cấu hình được kiểm thử; thiếu credential ghi `BLOCKED`. Kiểm thử 401/403 cho cả REST và Socket.IO.

### FR-03. Xem thực đơn theo danh mục

**Người dùng / trang:** Mọi người; `/thuc-don`, `/thuc-don/:slug`.

**Luồng và validation:** Đọc danh mục đang hiển thị và món đang bán từ API, có phân trang/sắp xếp ổn định. Hiển thị tên tiếng Việt, mô tả, ảnh, giá VND, loại món, dị ứng/thành phần khi được nhập và tình trạng còn bán. Món tạm hết vẫn có thể được xem theo chính sách nhưng không được thêm vào đơn. Món lưu trữ không xuất hiện trong danh sách mua mới.

**Tiêu chí nghiệm thu:** Thêm/sửa món trong SQL Server phản ánh qua API và UI sau invalidate/refetch; không có danh sách nghiệp vụ hardcode. Có loading, lỗi, empty state, ảnh fallback có mô tả. Giá hiển thị đúng dữ liệu backend; giỏ hàng không đặt được món ngừng bán. Phân trang không làm trùng/mất món với thứ tự ổn định.

### FR-04. Tìm kiếm món theo tên, giá và loại

**Người dùng / trang:** Mọi người; vùng tìm kiếm/lọc trên `/thuc-don`.

**Luồng và validation:** Từ khóa theo tên, khoảng giá tối thiểu/tối đa, danh mục/loại, tình trạng và thứ tự giá. Query được Zod kiểm tra độ dài, giá không âm, min ≤ max, page/pageSize có giới hạn và sort allowlist. Chuỗi tìm kiếm được truy vấn tham số hóa; định nghĩa tìm tiếng Việt có dấu/không dấu bằng collation hoặc chiến lược đã được kiểm thử trên SQL Server. Giữ filter trong URL, debounce nhập liệu và xử lý response cũ đúng cách.

**Tiêu chí nghiệm thu:** Kết hợp tên + khoảng giá + loại trả đúng tập dữ liệu SQL Server; biên giá, khoảng rỗng, không kết quả và input sai có kiểm thử. Không lọc riêng trên một trang dữ liệu tải về rồi giả coi đó là toàn bộ thực đơn. URL có thể chia sẻ/khôi phục filter; tải trang không vượt giới hạn và không có SQL injection.

### FR-05. Đặt bàn theo ngày, giờ, số khách, khu vực; chống trùng

**Người dùng / trang:** CUSTOMER đã xác thực, STAFF/ADMIN tiếp nhận; `/dat-ban`, `/tai-khoan/dat-ban`, chi tiết đặt bàn.

**Luồng và validation:** Chọn ngày/giờ địa phương, số khách nguyên dương trong giới hạn và khu vực đang hoạt động; nhập liên hệ/ghi chú có giới hạn. API nhận `startsAt` RFC3339 có offset `+07:00`, `partySize`, `areaId`; không nhận giờ không có offset hoặc tự tin vào thời lượng do client gửi. Backend kiểm tra giờ mở cửa, ngày nghỉ, thời gian đặt trước và sức chứa thực tế; quy đổi `startsAt`/`endsAt` UTC, server tính giờ kết thúc theo thời lượng cấu hình. Transaction `SERIALIZABLE` với khóa quy ước theo khu vực/ngày và kiểm tra interval overlap trên từng bàn đủ sức chứa; các luồng đổi bàn, đổi giờ, hủy và tiếp nhận đều tuân cùng chiến lược khóa. Nếu khoảng giữ chỗ đi qua ngày địa phương, khóa tất cả ngày bị ảnh hưởng theo thứ tự ổn định. Nếu không còn chỗ trả lỗi xung đột và gợi ý tra cứu lại.

Khoảng thời gian dùng quy ước `[startsAt, endsAt)`; overlap khi `existing.startsAt < requested.endsAt` và `existing.endsAt > requested.startsAt`. Các trạng thái còn chiếm bàn gồm `PENDING`, `CONFIRMED`, `SEATED`. Booking `PENDING` có `holdExpiresAt` được tính từ TTL cấu hình, không hardcode thời hạn. Worker hết hạn phải lấy cùng khóa khu vực/ngày, đọc lại trạng thái/thời hạn trong transaction rồi chuyển sang `CANCELLED` với reason `HOLD_EXPIRED`, ghi lịch sử/audit/outbox và giải phóng chỗ đúng một lần; không tự bỏ qua bản ghi chưa được xử lý chỉ vì đồng hồ client cho rằng đã hết hạn. Không suy luận còn chỗ chỉ từ tổng số ghế của khu vực. Idempotency key chặn tạo trùng khi khách bấm lại/retry.

**Tiêu chí nghiệm thu:** Hai yêu cầu đồng thời cùng bàn/slot chỉ một yêu cầu thành công; số khách vượt sức chứa bị từ chối; giờ liền kề đúng quy tắc thời gian đệm. Hủy/đổi bàn không tạo khoảng chồng và có rollback khi lỗi. Thời gian UI và DB khớp UTC ↔ Việt Nam, gồm ca sát nửa đêm. Khách không xem/hủy đặt bàn của người khác; dữ liệu được lưu thật và trạng thái tồn tại sau reload.

### FR-06. Đặt món tại bàn, mang về hoặc giao hàng

**Người dùng / trang:** CUSTOMER đã xác thực; STAFF/ADMIN tiếp nhận; `/gio-hang`, `/dat-mon`, chi tiết đơn hàng và màn hình xử lý đơn.

**Luồng và validation:** Kiểu đơn `DINE_IN`, `TAKEAWAY`, `DELIVERY`. Tại bàn cần đặt bàn đã check-in hoặc bàn được STAFF gán hợp lệ; mã/ID bàn không tự cấp quyền ghi đơn cho khách khác. Mang về có tên/SĐT nhận và giờ nhận trong khung phục vụ. Giao hàng có người nhận, số điện thoại, địa chỉ đầy đủ và vùng phục vụ được cấu hình. Số lượng nguyên dương có giới hạn, món đang bán, tùy chọn/ghi chú trong giới hạn và không dùng giá client.

Backend đọc lại giá, kiểm tra món, tính tổng theo Decimal, snapshot tên/giá từng món, phí/thuế/giảm giá, địa chỉ và tạo đơn trong transaction. Kiểm tra điều kiện mã giảm giá trong cùng transaction khi áp dụng. Idempotency key và request fingerprint đảm bảo retry cùng nội dung trả cùng đơn; tái sử dụng key với nội dung khác phải lỗi. Thay đổi đơn sau tiếp nhận cần quy tắc rõ và audit; không sửa snapshot đã thu tiền.

**Tiêu chí nghiệm thu:** Cả ba loại đơn có dữ liệu SQL Server và quy trình xử lý thật; field bắt buộc theo từng loại được kiểm tra cả client/server. Thay giá/số tiền trong request không làm đổi tổng backend. Món lưu trữ/tạm hết giữa thời điểm xem và gửi đơn bị từ chối có hướng xử lý. Retry không tạo hai đơn; đơn của người khác không truy cập được. Không có cách đặt món vào bàn chỉ bằng đoán ID.

### FR-07. Thanh toán tiền mặt/POS, chuyển khoản, ví điện tử

**Người dùng / trang:** CUSTOMER cho đơn của mình, STAFF/ADMIN theo quyền; `/thanh-toan/:orderId`, kết quả thanh toán và màn hình thu ngân.

**Luồng và validation:** Phương thức `CASH`, `POS`, `BANK_TRANSFER`, `VNPAY`, `MOMO`. Backend kiểm tra chủ đơn/quyền nhân viên, đơn đủ điều kiện, số tiền còn phải thu, trạng thái attempt và idempotency key. Tổng tiền, currency và reference lấy từ SQL Server. Tiền mặt/POS/chuyển khoản ở trạng thái chờ đến khi nhân viên có quyền ghi nhận số tiền, mã tham chiếu/bằng chứng phù hợp và audit. Ảnh chuyển khoản do khách gửi chỉ là chứng từ chờ kiểm tra; không tự đánh dấu thành công. Không xử lý/lưu PAN/CVV thẻ.

VNPay/MoMo tạo yêu cầu qua integration đã cấu hình; redirect chỉ tới allowlist. Webhook/IPN kiểm tra chữ ký bằng phép so sánh an toàn, merchant, reference, amount, currency, mã trạng thái và trạng thái giao dịch hiện tại; đối soát server-to-server khi nhà cung cấp yêu cầu hoặc khi kết quả không chắc chắn. Event/reference duy nhất, transaction và kiểm tra số tiền chặn ghi nhận thu trùng. Không tin callback trình duyệt. Retry/network timeout có thể giữ `PROCESSING`, không suy thành thành công hay thất bại khi chưa đủ bằng chứng.

**Tiêu chí nghiệm thu:** Các phương thức thủ công tạo payment record, bằng chứng và actor audit thật; thiếu quyền không xác nhận được. Sandbox VNPay/MoMo phải kiểm thử thành công/thất bại/hủy/timeout, chữ ký giả, sai số tiền, sai reference và webhook lặp/đến sai thứ tự. Hai xác nhận đồng thời không thu tiền hai lần hoặc vượt tổng đơn. Thiếu merchant key/sandbox/HTTPS callback ghi integration `BLOCKED`; không dùng mock để tuyên bố thanh toán end-to-end PASS. Hoàn tiền giữ trạng thái chờ đến khi đảo giao dịch được xác minh và báo cáo khấu trừ chính xác.

### FR-08. Theo dõi trạng thái đơn hàng và đặt bàn

**Người dùng / trang:** CUSTOMER xem của mình; STAFF/ADMIN xem vận hành; `/tai-khoan/don-hang`, `/tai-khoan/dat-ban`, trang chi tiết và dashboard xử lý.

**Luồng và validation:** API trả trạng thái hiện tại, lịch sử chuyển trạng thái và timestamp Việt Nam đã định dạng từ UTC. Socket.IO xác thực access token và quyền vào room theo user/đơn/đặt bàn; server quyết định room, không cho client tùy ý join. Sau transaction commit, gửi sự kiện để client refetch; khi mất kết nối dùng polling có giới hạn và refetch lúc reconnect. Dữ liệu SQL Server là nguồn sự thật; sự kiện không thay thế lần đọc được phân quyền.

**Tiêu chí nghiệm thu:** Thay trạng thái ở STAFF phản ánh tới đúng khách; reload/reconnect khôi phục trạng thái thật. Không nhận sự kiện của người khác. Event lặp/đến muộn không làm UI lùi trạng thái, không phát thông báo thành công trước commit. Có loading, empty, lỗi/retry và fallback khi socket bị ngắt; lịch sử ai chuyển trạng thái và thời điểm được lưu.

### FR-09. ADMIN quản lý thực đơn

**Người dùng / trang:** ADMIN; `/quan-tri/thuc-don`, danh mục, form món và quản lý ảnh.

**Luồng và validation:** Tạo/sửa/sắp xếp danh mục, tạo/sửa tên/mô tả/loại/giá/dị ứng/ảnh, bật tắt khả dụng, lưu trữ món. Giá không âm theo chính sách, slug/identifier duy nhất, không tạo quan hệ danh mục không tồn tại. Món đã có trong đơn không hard delete; snapshot lịch sử đơn không thay đổi khi giá/tên mới thay đổi. Xử lý cập nhật cạnh tranh bằng version/optimistic concurrency, trả conflict cho dữ liệu cũ.

Upload chỉ người có quyền, giới hạn kích thước/số lượng, kiểm tra MIME và magic bytes, decode/re-encode ảnh an toàn khi cần; tên tệp do server tạo, chặn traversal/extension nguy hiểm, không phục vụ thư mục upload như mã thực thi. Không tải tùy ý URL từ client gây SSRF. Xóa/thay ảnh không phá tham chiếu đang dùng.

**Tiêu chí nghiệm thu:** CRUD/khả dụng phản ánh trên thực đơn thật; CUSTOMER/STAFF bị 403 ở API. Đổi giá không đổi đơn cũ; lưu trữ món vẫn giữ báo cáo và lịch sử. File quá lớn, sai định dạng, tên độc hại bị chặn; ảnh hợp lệ xem được sau reload. Hai ADMIN sửa cùng phiên bản không ghi đè âm thầm.

### FR-10. Lễ tân quản lý đặt bàn

**Người dùng / trang:** STAFF, ADMIN; `/nhan-vien/dat-ban`, lịch/sơ đồ bàn và form tiếp nhận.

**Luồng và validation:** Lọc theo ngày Việt Nam, khu vực, trạng thái; tìm mã/liên hệ trong giới hạn quyền. Xem chi tiết cần thiết, xác nhận, đổi bàn/giờ, check-in, hoàn tất, hủy/no-show và tiếp nhận khách gọi điện/walk-in có dấu actor. Mọi đổi thời gian/bàn chạy cùng cơ chế khóa/chống trùng của FR-05; không bypass vì nhân viên. Tạo thay khách phải ghi liên hệ và nguồn tiếp nhận, không giả lập khách đã xác thực; quan hệ khách vãng lai được tách khỏi User đăng nhập.

**Tiêu chí nghiệm thu:** Nhân viên thao tác được các trạng thái hợp lệ, có audit actor/lý do/thời gian; chuyển ngược/trái phép bị chặn. Hai lễ tân đổi/gán cùng bàn không tạo trùng. Check-in đặt bàn đã hủy/hết hạn bị từ chối. CUSTOMER không gọi được API vận hành; danh sách không làm lộ dữ liệu nhạy cảm vượt nhu cầu.

### FR-11. Khách hàng đánh giá món và dịch vụ

**Người dùng / trang:** CUSTOMER đủ điều kiện; chi tiết đơn đã hoàn tất, chi tiết món và `/tai-khoan/danh-gia`; ADMIN kiểm duyệt.

**Luồng và validation:** Điểm nguyên 1–5, nội dung có giới hạn, không HTML thực thi. Đánh giá món gắn với món thực sự nằm trong đơn `COMPLETED` của khách; đánh giá dịch vụ gắn với đơn `COMPLETED` của khách, có thể liên kết trải nghiệm đặt bàn qua đơn đó. Đặt bàn hoàn tất nhưng không có đơn đủ điều kiện chưa cấp quyền đánh giá trong phạm vi ban đầu. Unique constraint theo khách + đơn + đối tượng ngăn tạo lặp kể cả request đồng thời. Thời hạn sửa và nội dung được hiển thị theo chính sách. ADMIN có thể ẩn vi phạm kèm lý do/audit nhưng không viết/sửa đánh giá thay khách. Điểm trung bình chỉ tính đánh giá đang hiển thị.

**Tiêu chí nghiệm thu:** Khách chưa mua/không dự trải nghiệm, khách khác hoặc đơn hủy không đánh giá được. Điểm ngoài 1–5/nội dung vượt giới hạn bị chặn. Gửi lặp không tạo hai đánh giá; sửa/ẩn cập nhật thống kê đúng. Nội dung chứa script được hiển thị an toàn; thông tin cá nhân của người đánh giá không bị công khai ngoài tên hiển thị đã chọn.

### FR-12. ADMIN xem doanh thu, món bán chạy và xuất Excel

**Người dùng / trang:** ADMIN; `/quan-tri/bao-cao`, bộ lọc ngày/khoảng ngày và nút xuất `.xlsx`.

**Luồng và validation:** `grossCollected` là tổng khoản thu đã xác minh của Payment có `paidAt` thuộc kỳ, gồm cả trạng thái hiện tại `SUCCEEDED` và `REFUNDED`; đổi trạng thái sang hoàn tiền không được xóa khoản thu khỏi kỳ thu ban đầu. Đơn đã hủy nhưng đã thu tiền vẫn giữ khoản thu đó cho đến khi có hoàn tiền thực tế được xác minh. `refunded` là tổng Refund `SUCCEEDED` theo thời điểm xác minh hoàn tiền thuộc kỳ; `netRevenue = grossCollected - refunded`. Phân biệt doanh số đơn, tiền đã thu và hoàn tiền; đơn chưa thu, payment `PENDING`/`FAILED`/`CANCELLED` không tạo doanh thu. Ngày báo cáo là ngày Việt Nam; backend đổi mốc đầu/cuối sang UTC với khoảng `[from, to)`. Bán chạy tính từ snapshot order item của các đơn hoàn tất hợp lệ; quy tắc hoàn/hủy từng món phải được định nghĩa trước khi có hoàn tiền từng phần. PROMPT 00 đề xuất hoàn tiền toàn bộ; hoàn từng phần cần đặc tả bổ sung.

API tổng hợp trực tiếp SQL Server với khoảng lọc có giới hạn; ExcelJS xuất cùng điều kiện và cùng định nghĩa số liệu, có tiêu đề, đơn vị VND, thời gian tạo và filter. Giá trị text được xử lý như text để tránh spreadsheet formula injection. Không đưa bí mật/PII không cần thiết vào file; giới hạn export để tránh cạn tài nguyên.

**Tiêu chí nghiệm thu:** Đối chiếu báo cáo với tập giao dịch kiểm thử SQL Server có thành công/thất bại/hủy/hoàn tiền và giao dịch sát 00:00 Việt Nam. Không đếm trùng webhook hoặc payment attempt. Tổng UI/API/Excel khớp cùng bộ lọc; file mở được, định dạng tiền/ngày rõ. STAFF/CUSTOMER bị 403; khoảng ngày quá lớn hoặc đảo ngược bị từ chối có thông báo.

### FR-13. ADMIN quản lý mã và chương trình khuyến mãi

**Người dùng / trang:** ADMIN quản lý `/quan-tri/khuyen-mai`; CUSTOMER nhập mã ở giỏ/checkout.

**Luồng và validation:** Tạo chương trình/mã, loại giảm phần trăm hoặc số VND cố định, giới hạn tiền giảm, đơn tối thiểu, thời gian hiệu lực, danh mục áp dụng, giới hạn toàn hệ thống và mỗi khách, trạng thái hoạt động. Phạm vi ban đầu chỉ một mã/đơn với điều kiện theo danh mục; không có danh mục giới hạn nghĩa là áp dụng mọi danh mục theo chính sách chung. Giới hạn theo từng món hoặc loại đơn cần đặc tả/schema/API bổ sung trước khi cung cấp. Phần trăm và mức giảm được tính Decimal, làm tròn VND theo chính sách duy nhất đã tài liệu hóa, không để tổng phải trả âm. Mã chuẩn hóa và unique; dùng UTC cho hiệu lực nhưng ADMIN nhập/đọc giờ Việt Nam.

Kiểm tra thử mã chỉ mang tính báo giá; tạo đơn phải kiểm tra lại, khóa/cập nhật quota và tạo usage/reservation trong cùng transaction. Giữ quota khi chờ thanh toán có thời hạn; hoàn tất/giải phóng đúng một lần theo policy. Idempotency, unique constraint và conditional update chặn vượt quota khi nhiều khách dùng mã cuối cùng. Không sửa điều kiện làm thay đổi snapshot giảm giá của đơn đã tạo; lưu lịch sử chương trình và usage.

**Tiêu chí nghiệm thu:** Mã hết hạn/chưa tới hạn/vô hiệu/không có món thuộc danh mục đủ điều kiện/không đủ tối thiểu/vượt quota bị từ chối. Hai khách tranh quota cuối cùng chỉ một người giữ được. Retry, hủy đơn, hết hạn giữ và webhook lặp không trừ/hoàn quota hai lần. Tiền giảm chỉ tính trên phần đủ điều kiện, không vượt cap/tổng được giảm; chỉnh chương trình không đổi đơn cũ. CUSTOMER/STAFF không CRUD chương trình qua API.

## 6. Máy trạng thái và bất biến

Các trạng thái lưu dạng String, có validation ở service và SQL CHECK phù hợp. API phải kiểm tra trạng thái hiện tại và version bên trong transaction; không cập nhật tùy ý theo chuỗi client gửi.

### 6.1. Đặt bàn

| Từ | Đến | Điều kiện / người thao tác |
| --- | --- | --- |
| `PENDING` | `CONFIRMED` | STAFF/ADMIN; còn hiệu lực, bàn được giữ hợp lệ |
| `PENDING` | `CANCELLED` | Chủ đặt bàn theo policy, STAFF/ADMIN hoặc job hết hạn có audit |
| `CONFIRMED` | `SEATED` | STAFF/ADMIN check-in, gán bàn hợp lệ |
| `CONFIRMED` | `CANCELLED` / `NO_SHOW` | Theo cửa sổ hủy hoặc nhân viên ghi lý do; no-show chỉ sau ngưỡng cấu hình |
| `SEATED` | `COMPLETED` | STAFF/ADMIN kết thúc lượt; đơn tại bàn còn mở phải được xử lý theo chính sách trước khi giải phóng |

`COMPLETED`, `CANCELLED`, `NO_SHOW` là trạng thái kết thúc. Không mở lại bằng sửa trực tiếp; phát sinh yêu cầu mới hoặc quy trình sửa sai được audit. Hết hạn `holdExpiresAt` của booking `PENDING` được worker xử lý bằng cùng giao thức khóa/transaction của đặt bàn, chuyển sang `CANCELLED` với reason `HOLD_EXPIRED`; không thêm trạng thái không có trong allowlist. STAFF xác nhận và worker hết hạn cạnh tranh phải kiểm tra lại trạng thái/thời hạn sau khi lấy khóa để chỉ một chuyển trạng thái được commit.

### 6.2. Đơn hàng

| Loại | Luồng chính |
| --- | --- |
| `DINE_IN` | `PENDING → CONFIRMED → PREPARING → READY → SERVED → COMPLETED` |
| `TAKEAWAY` | `PENDING → CONFIRMED → PREPARING → READY → COMPLETED` |
| `DELIVERY` | `PENDING → CONFIRMED → PREPARING → READY → OUT_FOR_DELIVERY → COMPLETED` |

`PENDING` có thể sang `CANCELLED` theo policy. Hủy sau `CONFIRMED` chỉ STAFF/ADMIN theo quy định, kèm lý do và quy trình thanh toán/hoàn tiền nếu đã thu; không tự hủy giao dịch tài chính. `COMPLETED` yêu cầu đã giao/phục vụ và đáp ứng chính sách thu tiền. Trạng thái giao vận và trạng thái tiền tách biệt; một request cập nhật bếp không được ngầm chuyển `Payment`.

### 6.3. Thanh toán

| Từ | Đến | Bằng chứng |
| --- | --- | --- |
| `PENDING` | `PROCESSING` | Đã phát yêu cầu/đang chờ ngân hàng/nhà cung cấp hoặc kiểm tra thủ công |
| `PENDING` / `PROCESSING` | `SUCCEEDED` | Webhook/đối soát hợp lệ hoặc xác nhận thủ công có quyền, đúng số tiền |
| `PENDING` | `FAILED` / `CANCELLED` | Kết quả xác minh đủ chắc chắn, chưa có khoản thu thành công |
| `PROCESSING` | `FAILED` | Kết quả thất bại đã được xác minh; timeout chưa rõ kết quả giữ chờ đối soát |
| `PROCESSING` | `CANCELLED` | Chỉ khi nhà cung cấp xác nhận hủy hợp lệ đã được backend xác minh; không chuyển do timeout, callback trình duyệt hoặc yêu cầu hủy chưa được xác nhận |
| `SUCCEEDED` | `REFUNDED` | Đã xác minh hoàn toàn bộ tiền, có bản ghi hoàn và audit |

Đề xuất một đơn thanh toán toàn bộ bằng một phương thức trong mỗi lần thanh toán; không chia hóa đơn/hoàn từng phần trong phạm vi ban đầu. Nhiều attempt thất bại có thể thuộc một đơn nhưng không được ghi nhận thu vượt số tiền còn phải trả. Kết quả nhà cung cấp đến muộn phải được đối soát; không bỏ qua khoản tiền thật chỉ vì đơn đã hủy. Khi cần sửa sai, dùng bản ghi tài chính bù trừ có kiểm soát, không sửa lịch sử đã thu.

### 6.4. Bất biến xuyên suốt

- Không có hai đặt bàn đang chiếm chỗ chồng khoảng thời gian trên cùng bàn.
- Giá, chiết khấu, thuế/phí và tổng đơn đều do server tính; `totalAmount = subtotal - discountAmount + taxAmount + serviceFeeAmount + deliveryFeeAmount` với giá trị không âm và độ chính xác VND thống nhất.
- Tổng tiền đã ghi nhận thành công trừ hoàn tiền không vượt quy tắc thu của đơn; webhook lặp không tạo biến động tài chính mới.
- Quota khuyến mãi đã sử dụng/đang giữ không vượt giới hạn; mọi giải phóng gắn usage duy nhất.
- User không đọc/ghi tài nguyên của user khác chỉ bằng thay ID; nhân viên cũng chịu giới hạn vai trò và audit.
- Sự kiện, email và SMS được gửi sau commit; retry thông báo không được tạo lại nghiệp vụ. Có cơ chế outbox/retry theo kiến trúc để không mất thông báo khi process dừng.
- Audit giữ actor, loại thao tác, đối tượng, trước/sau hoặc dữ liệu thay đổi đã lọc, UTC timestamp và correlation ID; không chứa secret.

## 7. Danh mục trang và UX

| Khu vực | Trang / mục đích |
| --- | --- |
| Công khai | Trang chủ, câu chuyện nhà hàng/thông tin liên hệ được cấu hình, thực đơn, chi tiết món, tìm kiếm/lọc, tra cứu availability |
| Xác thực | Đăng ký, xác thực email/OTP, gửi lại xác thực, đăng nhập email/SĐT, bắt đầu/callback Google, đăng xuất |
| Khách hàng | Giỏ hàng, checkout ba loại đơn, đặt bàn, thanh toán/kết quả, danh sách/chi tiết đơn và đặt bàn, hồ sơ, quản lý phiên, đánh giá |
| Nhân viên | Bảng tiếp nhận theo ngày/khu vực, sơ đồ bàn, chi tiết/gán bàn/check-in, tiếp nhận và xử lý đơn, thu ngân/xác nhận chứng từ theo quyền |
| Quản trị | Tổng quan, thực đơn/danh mục/ảnh, khu vực/bàn/chính sách, khuyến mãi, kiểm duyệt đánh giá, báo cáo/Excel, người dùng/vai trò, audit và trạng thái tích hợp |
| Hệ thống | 403, 404, lỗi kết nối, session hết hạn, trạng thái không có dữ liệu và trang tích hợp chưa cấu hình |

### 7.1. Ngôn ngữ thiết kế

Luxury Fine Dining, sang trọng và hiện đại: nâu gỗ `#38261F`, vàng đồng `#C6A667`, trắng kem `#F7F1E8`, burgundy `#722F37`. Dùng vàng đồng cho điểm nhấn; kiểm tra tương phản trước khi dùng làm màu chữ. Tiêu đề serif thanh lịch hỗ trợ tiếng Việt; nội dung sans-serif dễ đọc, có font fallback. Logo Maison Dorée riêng, lưu asset có thể thay thế mà không sửa nghiệp vụ.

Ảnh món lớn, tỷ lệ nhất quán, có alt text, kích thước responsive và lazy loading ngoài vùng đầu trang. Chỉ dùng ảnh có quyền sử dụng; nếu chưa có tài sản thương hiệu phải ghi rõ placeholder ở giai đoạn thiết kế, không giả là ảnh món thật của nhà hàng. CTA đặt bàn/đặt món phải hoạt động thật khi được triển khai.

### 7.2. Trạng thái và khả năng truy cập

- Responsive desktop/tablet/mobile; mục tiêu kiểm tra ít nhất 360px, 768px, 1280px, không tràn ngang ngoài bảng có vùng cuộn được gắn nhãn.
- Mỗi trang dữ liệu có loading/skeleton, empty state có lời hướng dẫn, lỗi có retry và trạng thái không đủ quyền. Mỗi submit có pending, chặn gửi lặp và thông báo kết quả lấy từ API.
- Form có label, thông báo lỗi tiếng Việt gắn field, tóm tắt lỗi khi cần, focus hợp lý, bàn phím đầy đủ, focus ring và dialog có quản lý focus.
- Không dùng chỉ màu để phân biệt trạng thái; ngày/giờ ghi rõ theo giờ Việt Nam, tiền ghi VND/₫ thống nhất.
- Route sâu reload được; filter tìm kiếm giữ trong URL; giỏ hàng hồi phục chỉ là dữ liệu client và phải được backend định giá lại trước khi chốt.
- Nút upload/export/đăng nhập Google/thanh toán không được vô tác dụng. Khi thiếu cấu hình, hiển thị thông báo cụ thể và chặn thao tác phụ thuộc; không báo thành công.

## 8. Yêu cầu bảo mật, vận hành và dữ liệu

### 8.1. API và quyền

Validation Zod cho params/query/body, giới hạn body/page size, xử lý lỗi nhất quán bằng mã nghiệp vụ + thông điệp tiếng Việt an toàn + correlation ID. ORM dùng tham số hóa; raw SQL chỉ với tham số và review. CORS allowlist, bảo vệ header HTTP, TLS khi triển khai, cookie/CSRF theo mô hình frontend/backend thực tế. Rate limit dùng storage dùng chung khi chạy nhiều instance; thiết kế không dựa hoàn toàn vào bộ nhớ một process để chống brute-force.

Xác minh danh tính từ JWT đã kiểm tra chữ ký/issuer/audience/expiry; quyền nhạy cảm phải phản ánh trạng thái User/vai trò hiện tại theo chính sách thu hồi. Không tin `userId`, `role`, giá, trạng thái thanh toán hoặc room Socket.IO do client tự khai.

### 8.2. Tích hợp ngoài và secret

SQL Server host/instance/port/database và phương thức xác thực; SMTP host/port/TLS/sender; Google client ID/secret/redirect; SMS endpoint/token/sender; VNPay merchant/signing key/payment-query URL/IPN; MoMo partner/access/secret/create-query-refund URL/callback; public origin/HTTPS; nơi lưu ảnh phải được liệt kê trong `.env.example` và hướng dẫn Windows. `.env.example` chỉ chứa tên biến và giá trị minh họa không bí mật.

Thiếu credential phải báo rõ nhánh `BLOCKED` trong PROGRESS/TEST_REPORT. Không hardcode password/API key/secret, không commit `.env`, không in secret ra console. Sandbox và production tách biệt; không gửi OTP/email/SMS hoặc giao dịch thật chỉ để kiểm tra khảo sát.

### 8.3. Database, lịch sử và phục hồi

Migration được review trước khi chạy, không reset/xóa database hiện có. Database kiểm thử phải riêng và chỉ thao tác khi đã nhận diện đúng mục đích. Các unique/index/check/foreign key bổ sung bảo vệ dữ liệu song song với service. SQL Server có giới hạn cascade/multiple cascade paths; thiết kế quan hệ cần chọn hành vi xóa rõ ràng và giữ lịch sử đơn, thanh toán, audit.

Menu/chương trình dùng archive/disable khi đã được tham chiếu. Dữ liệu cá nhân, thời hạn giữ log/chứng từ, quyền truy cập backup và quy trình khôi phục cần cấu hình theo môi trường và chính sách vận hành; không tuyên bố tuân thủ pháp lý nếu chưa có đánh giá. Báo cáo thời gian dùng UTC boundaries quy đổi từ ngày Việt Nam, không dùng timezone của máy server làm quy tắc ngầm.

### 8.4. Hiệu năng và quan sát

Danh sách phân trang có chỉ mục theo bộ lọc chính; giới hạn ảnh/upload/export và truy vấn khoảng ngày. Dùng request/correlation ID, log có cấu trúc, health/readiness phân biệt process chạy và SQL Server sẵn sàng. Lỗi tích hợp có timeout, retry có backoff và điều kiện idempotency; không retry mù thao tác thu tiền. Mục tiêu tải/độ trễ định lượng được chốt cùng cấu hình máy và dữ liệu kiểm thử ở giai đoạn kiểm thử tổng thể, không công bố con số đã đạt khi chưa đo.

## 9. Tiêu chí nghiệm thu và bằng chứng

| Nhóm | Bằng chứng tối thiểu khi triển khai |
| --- | --- |
| Auth | Kiểm thử đăng ký, xác thực, login/refresh/logout, brute-force, phân quyền và truy cập chéo tài nguyên; OAuth/SMTP/SMS thật ở môi trường kiểm thử khi cấu hình |
| Menu/search/admin | CRUD SQL Server, giá/ảnh/khả dụng, bộ lọc kết hợp, upload sai định dạng, snapshot đơn cũ; kiểm tra UI responsive |
| Booking | Tích hợp SQL Server + hai request đồng thời; đổi bàn/giờ, hủy/hold expiry, biên thời gian, giới hạn sức chứa, IDOR |
| Orders/promotions | Ba loại đơn, tính tiền chính xác, retry idempotent, trạng thái, quota mã đồng thời/hết hạn/giải phóng |
| Payments | Kiểm thử chữ ký và transaction; callback lặp/sai tiền/reference; xác nhận thủ công có audit; sandbox end-to-end nhà cung cấp nếu credential sẵn sàng |
| Tracking/reviews | Xác thực room socket, reconnect/polling, trạng thái sau reload, điều kiện đánh giá, unique và kiểm duyệt |
| Reports/export | Đối chiếu SQL Server, mốc ngày Việt Nam, hoàn tiền, file Excel mở được và cùng tổng/filter; chặn quyền và formula injection |
| Vận hành | Cài sạch theo Windows guide, migrate không phá dữ liệu, secret không trong Git, backup/restore trên database thử, build/typecheck/test thực chạy |

Unit test có mock chỉ xác nhận logic được cô lập; không được dùng làm bằng chứng SQL Server hoặc tích hợp thanh toán đã hoạt động. Test tích hợp phải dùng SQL Server thật, không thay bằng database engine khác. Ghi rõ command, môi trường, thời điểm, số test thực chạy và kết quả trong TEST_REPORT; test chưa chạy ghi `NOT_RUN`, integration thiếu credential ghi `BLOCKED`.

Giai đoạn chỉ được `PASS` sau khi phạm vi giai đoạn có bằng chứng kiểm tra phù hợp. PROMPT 00 có thể `PASS` theo kiểm tra tài liệu/khảo sát mà không hàm ý website hay 13 tính năng đã hoàn thành. Các giai đoạn còn lại giữ `NOT_STARTED` hoặc `BLOCKED` với lý do đúng thực tế; không đánh dấu hoàn thành toàn dự án khi còn nhánh chưa kiểm thử.

## 10. Điều kiện bắt đầu giai đoạn triển khai

PROMPT 01 bắt đầu sau khi bộ tài liệu PROMPT 00 nhất quán và đã xác minh môi trường/toolchain phù hợp. Công việc tiếp theo là khởi tạo cấu trúc frontend/backend/shared/config và kiểm tra build/typecheck/test tối thiểu đúng phạm vi ROADMAP. Migration SQL Server, seed và các tích hợp được thực hiện ở giai đoạn được giao; không tự mở rộng PROMPT 00 thành triển khai toàn bộ hệ thống.
