# Maison Dorée — Thiết kế cơ sở dữ liệu

Cập nhật: **27/11/2026 — nghiệm thu logic PROMPT 03 trên schema PROMPT 02**. Tài liệu này mô tả schema đã lưu và migration đã áp dụng vào SQL Server `DESKTOP-LA2KHPI`, database `MaisonDoreeDB`. Nó thay thế tên thực thể dự kiến ở PROMPT 00; nguồn cấu trúc chính xác là [schema.prisma](../database/schema.prisma) và migration `202611260001_initial_restaurant_core`.

## 1. Hiện trạng đã xác minh

Kiểm kê SQL trực tiếp trước migration ngày 26/11 xác nhận chưa có bảng người dùng và chưa có lịch sử migration. Sau `migrate deploy`, database có **36 bảng ứng dụng + `_prisma_migrations` = 37 bảng**, 37 PK, 50 FK, 88 CHECK, 66 unique index (bao gồm PK và index của lịch sử migration), 9 filtered unique index và 9 trigger chống DELETE. Các FK đều `NO_ACTION` khi UPDATE/DELETE, đang bật và được SQL Server tin cậy. Không DROP, RESET, tạo database khác hoặc thay đổi quyền SQL Server.

Final acceptance 26/11: Prisma validate/generate, lint, typecheck, build, **60 unit/contract tests và 30 SQL/API integration checks PASS**. Seed đã chạy hai lần với số lượng giống nhau ở mục 6; kiểm tra thêm xác nhận toàn bộ giá trị/hash/timestamp giữ nguyên. History mới có đúng **1 migration thành công, 0 failed, 0 pending**, tên không trùng và checksum khớp file đã lưu. Không cần migration mới. FK/CHECK đang bật và trusted; năm Catalog API cùng readiness đọc SQL Server thật thành công. Chi tiết nằm trong [TEST_REPORT.md](TEST_REPORT.md) và [PROGRESS.md](PROGRESS.md). Sự tồn tại của model không đồng nghĩa API ghi hoặc nghiệp vụ tương ứng đã được triển khai.

Nghiệm thu lại 27/11 cho PROMPT 03: sử dụng nguyên các bảng Roles, Users, OTPVerifications, AuthAttempts, AuditLogs và OutboxEvents; **không đổi schema hoặc migration đã áp dụng, không có phụ thuộc migration mới**. Registration/OTP/recovery và worker outbox đã có mã nguồn; 171 unit/contract tests, 30 regression checks và 24 auth SQL integration checks đạt, 0 FAIL. Các phép ghi auth đều rollback, counts toàn bộ bảng và các User có sẵn giữ nguyên; 113 seed records vẫn còn. Kiểm thử đồng thời trong harness rollback và tranh chấp applock ở hai SQL connections được mô tả đúng phạm vi trong TEST_REPORT. Code/logic PASS không thay nghiệm thu SMTP/SMS thật: external còn BLOCKED_EXTERNAL_CREDENTIALS; visual QA đầy đủ còn BLOCKED_ENVIRONMENT, nên PROMPT 03 chưa PASS toàn bộ.

## 2. Kiểu dữ liệu và quy ước

- SQL Server, Prisma ORM **7.10.1** và `@prisma/adapter-mssql`; datasource `sqlserver`. Prisma Client sinh vào `server/src/generated/prisma`, ESM. Không dùng Prisma enum hoặc Prisma Json.
- Hầu hết PK là `String @db.UniqueIdentifier`, UUID do ứng dụng tạo qua `@default(uuid())`. Ngoại lệ: `Roles.code` là `nvarchar(20)`, `RestaurantSettings.key` là `nvarchar(100)`; hai bảng nối dùng PK ghép nêu ở mục 3. FK dùng đúng kiểu PK được tham chiếu.
- Tiền dùng `Decimal @db.Decimal(18, 0)` theo VND; `currency` là `String @db.NVarChar(3)` có CHECK chỉ nhận `VND`. API Catalog trả `price` dạng chuỗi chữ số. Dùng Prisma Decimal khi tính toán; snapshot giá trong OrderItems độc lập với giá menu hiện tại. Tỷ lệ thuế/phí là integer basis points, tỷ lệ khuyến mãi PERCENT lưu basis points trong discountValue.
- Mọi thời điểm dùng `DateTime @db.DateTime2`, quy ước UTC. Giá trị mặc định tạo bản ghi dùng `SYSUTCDATETIME()`, không phải đồng hồ local của Windows. Trường mutable có `@updatedAt` được Prisma cập nhật; SQL ghi trực tiếp phải tự đặt thời điểm này. Không khai báo cố định `datetime2(3)` trong schema hiện tại. Giờ mở cửa là chuỗi local `HH:mm`; timezone cấu hình demo là `Asia/Ho_Chi_Minh`.
- Văn bản dùng `nvarchar` có giới hạn khi cần index; tài liệu JSON dùng `String @db.NVarChar(Max)` và CHECK `ISJSON`. Ciphertext dùng `Bytes @db.VarBinary(...)`, tách khỏi JSON. Không lưu mật khẩu, OTP hay token thô vào log/audit.
- Trạng thái là chuỗi có CHECK allowlist phân biệt hoa/thường bằng `Latin1_General_100_BIN2`. CHECK chỉ kiểm tra giá trị từng hàng, không thực thi toàn bộ máy trạng thái hoặc quyền của người gọi.
- Tất cả quan hệ Prisma dùng `onDelete: NoAction, onUpdate: NoAction`, tránh multiple cascade paths và giữ lịch sử. Các bản ghi có `deletedAt` được archive; lịch sử/tài chính còn có trigger chống hard delete ở mục 4.
- Email phải được service trim/lowercase; điện thoại chuẩn hóa E.164 trước ghi. Filtered unique là lớp kiểm tra trùng ở SQL. So sánh chuỗi SQL có quy tắc padding, vì vậy CHECK chuẩn hóa email không thay thế validation trim tại ứng dụng.

## 3. Từ điển 36 model và bảng vật lý

Ký hiệu `?` là nullable; FK không có `?` là bắt buộc. Trừ các ngoại lệ nêu rõ, PK là `id: uniqueidentifier`. Tên bên trái là Prisma model, tên bên phải là bảng trong schema `dbo`. Các cột dưới đây là trường chính, không thay thế toàn bộ định nghĩa trong schema.

### 3.1. 25 bảng bắt buộc của PROMPT 02

| Model → Bảng | PK / FK | Trường và ràng buộc chính |
| --- | --- | --- |
| Role → Roles | PK `code: nvarchar(20)` | name, description?, isSystem; code CUSTOMER/STAFF/ADMIN. Một role có nhiều user; user giữ roleCode FK, không giữ role tự do. |
| User → Users | PK id; FK roleCode → Roles.code | fullName, email?, phone?, passwordHash?, status, emailVerifiedAt?, phoneVerifiedAt?, failedLoginCount, lockedUntil?, isDemo, version, deletedAt?. Ít nhất email hoặc phone; status ACTIVE/SUSPENDED; email/phone unique khi khác NULL. |
| UserAddress → UserAddresses | PK id; FK userId → Users.id | recipientName, phone, addressLine1/2?, ward?, district?, city, countryCode, isDefault, deletedAt?. Tối đa một địa chỉ default chưa archive mỗi user. |
| RefreshToken → RefreshTokens | PK id; FK userId → Users.id; replacedById? → RefreshTokens.id | familyId, tokenHash unique, expiresAt, revokedAt?, lastUsedAt?, userAgentHash?, ipHash?. Filtered unique replacedById giới hạn mỗi token thay thế có tối đa một token trước đó. |
| OTPVerification → OTPVerifications | PK id; FK userId? → Users.id | channel EMAIL/SMS; purpose REGISTER/RESET_PASSWORD/LINK_CONTACT; destinationNormalized, codeHmac, expiresAt, attempts, maxAttempts, consumedAt?, resendAfter. Không lưu OTP plaintext. |
| Category → Categories | PK id | slug unique, name, description?, sortOrder, isActive, isDemo, version, deletedAt?. |
| MenuItem → MenuItems | PK id; FK categoryId → Categories.id | slug unique, name, description, ingredients?, allergens?, cuisineType, price Decimal(18,0), imageUrl?, isAvailable, isFeatured, preparationMinutes?, isDemo, version, deletedAt?. cuisineType ASIAN/EUROPEAN/FUSION/OTHER; price không âm. |
| MenuItemImage → MenuItemImages | PK id; FK menuItemId → MenuItems.id | url, altText?, sortOrder, isPrimary; unique(menuItemId,sortOrder), tối đa một ảnh primary mỗi món. Đây là bảng ảnh riêng; MenuItem không có imageAssetId FK. |
| DiningArea → DiningAreas | PK id | code unique, name, description?, isActive, sortOrder, isDemo, version, deletedAt?. |
| RestaurantTable → RestaurantTables | PK id; FK areaId → DiningAreas.id | code unique, capacity, minPartySize, status, isDemo, version, deletedAt?. 1 ≤ minPartySize ≤ capacity; status ACTIVE/MAINTENANCE/INACTIVE mô tả vận hành, không phải tình trạng trống theo giờ. |
| RestaurantHour → RestaurantHours | PK id | dayOfWeek unique 0..6, opensAtLocal, closesAtLocal, closesNextDay, isClosed, isDemo; giờ đúng HH:mm và khoảng phục vụ hợp lệ. |
| RestaurantClosure → RestaurantClosures | PK id; FK areaId? → DiningAreas.id | startsAt, endsAt, reason; endsAt > startsAt. areaId NULL biểu diễn closure toàn nhà hàng theo service policy. |
| Reservation → Reservations | PK id; FK customerId? / createdById → Users.id; areaId → DiningAreas.id | code unique, source, startsAt/endsAt, occupiedFrom/occupiedUntil, bufferBeforeMinutes/AfterMinutes, partySize, status, holdExpiresAt?, contactName/Phone, note?, cancellationReason?, version. PENDING yêu cầu holdExpiresAt. Không có tableId trực tiếp trên Reservation. |
| ReservationTable → ReservationTables | PK ghép (reservationId,tableId); FK → Reservations.id / RestaurantTables.id | occupiedFrom, occupiedUntil, allocatedAt. Quan hệ **N:M** cho phép reservation có nhiều bàn; thay thế giả định một reservation chỉ có một bàn ở PROMPT 00. |
| ReservationStatusHistory → ReservationStatusHistories | PK id; FK reservationId → Reservations.id; actorId? → Users.id | fromStatus?, toStatus, reason?, createdAt. Append lịch sử cùng transaction đổi trạng thái trong service tương lai. |
| Order → Orders | PK id; FK customerId? / createdById → Users.id; reservationId? → Reservations.id; tableId? → RestaurantTables.id | code unique; source, type, status, contact snapshot, deliveryAddress?, deliveryNote?, requestedReadyAt?, subtotal, discountAmount, taxAmount, serviceFeeAmount, deliveryFeeAmount, totalAmount, currency, taxBasisPoints, serviceFeeBasisPoints, version. DINE_IN cần tableId; DELIVERY cần địa chỉ. |
| OrderItem → OrderItems | PK id; FK orderId → Orders.id; menuItemId → MenuItems.id | itemNameSnapshot, unitPrice, quantity, lineSubtotal, lineDiscount, lineTax, lineTotal, note?. Quantity > 0; lineSubtotal = unitPrice × quantity; lineTotal = lineSubtotal − lineDiscount + lineTax. Toàn bộ tiền Decimal(18,0); giá/name snapshot không lấy lại từ menu khi xem đơn cũ. |
| Payment → Payments | PK id; FK orderId → Orders.id | method, status, amount Decimal(18,0), currency, merchantReference unique, providerTransactionId?, providerRequestId?, paidAt?, failureCode?, version. Amount không âm; SUCCEEDED/REFUNDED cần paidAt. Unique(method,providerTransactionId) khi providerTransactionId khác NULL. |
| PaymentEvent → PaymentEvents | PK id; FK paymentId? → Payments.id | provider, externalEventKey, payloadHash, safePayload? JSON, verificationStatus, receivedAt, processedAt?, resultCode?. Unique(provider,externalEventKey); không lưu payload có secret. |
| Promotion → Promotions | PK id | code unique, name, discountType FIXED/PERCENT, discountValue, maxDiscountAmount?, minimumOrderAmount, startsAt/endsAt, totalUsageLimit?, perCustomerLimit?, reservedCount, redeemedCount, isActive, version, deletedAt?. FIXED là VND, PERCENT ≤ 10000 basis points. |
| PromotionRedemption → PromotionRedemptions | PK id; FK promotionId → Promotions.id; customerId → Users.id; orderId → Orders.id | orderId unique nên tối đa một redemption mỗi order; state RESERVED/REDEEMED/RELEASED, discountSnapshot Decimal(18,0), reservedAt, expiresAt?, redeemedAt?, releasedAt?. |
| Review → Reviews | PK id; FK customerId → Users.id; orderId? → Orders.id; reservationId? → Reservations.id; orderItemId? → OrderItems.id; menuItemId? → MenuItems.id | reviewType DISH/SERVICE, rating 1..5, comment, moderationStatus PUBLISHED/HIDDEN, moderationReason?, version. DISH cần order + item + menu; SERVICE không có item/menu và cần order hoặc reservation. Ownership/completion phải xác minh tại service. |
| Notification → Notifications | PK id; FK userId → Users.id | type SYSTEM/RESERVATION/ORDER/PAYMENT/AUTH, title, message, link?, readAt?, createdAt. |
| AuditLog → AuditLogs | PK id; FK actorId? → Users.id | action, entityType, entityId, beforeJson?, afterJson?, reason?, correlationId, createdAt. JSON có CHECK; service phải redact PII/secret. |
| RestaurantSetting → RestaurantSettings | PK `key: nvarchar(100)`; FK updatedById? → Users.id | value nvarchar(max) JSON, isDemo, createdAt, updatedAt. Seed dùng envelope `{value,source:"DEMO_PROMPT_02"}`; thông tin nhà hàng thật chưa được tự điền. |

### 3.2. 11 bảng phụ trợ đã triển khai

| Model → Bảng | PK / FK | Mục đích và ràng buộc chính |
| --- | --- | --- |
| OAuthAccount → OAuthAccounts | PK id; FK userId → Users.id | provider GOOGLE, providerSubject; unique(provider,providerSubject). Không tự gộp account dựa trên email chưa xác minh. |
| OAuthFlow → OAuthFlows | PK id; không FK | stateHash unique, nonceHash, browserBindingHash, encryptedPkceVerifier?, encryptionKeyId, nonce?, authTag?, expiresAt, consumedAt?. CHECK đồng bộ envelope; callback/PKCE service chưa triển khai. |
| PasswordResetGrant → PasswordResetGrants | PK id; FK userId → Users.id | tokenHash unique, expiresAt, consumedAt?, createdAt; reset token chỉ hash. |
| AuthAttempt → AuthAttempts | PK id; FK userId? → Users.id | identifierHash, ipHash, action LOGIN/REGISTER/OTP_REQUEST/OTP_CONFIRM/RESET_PASSWORD/OAUTH, succeeded, createdAt. |
| OrderStatusHistory → OrderStatusHistories | PK id; FK orderId → Orders.id; actorId? → Users.id | fromStatus?, toStatus, reason?, createdAt; không xóa lịch sử. |
| PromotionCategory → PromotionCategories | PK ghép (promotionId,categoryId); FK → Promotions.id / Categories.id | Bảng nối nhóm món đủ điều kiện cho promotion; cách diễn giải tập rỗng cần được service policy xác định. |
| UploadAsset → UploadAssets | PK id; FK uploadedById → Users.id | storageKey unique, publicPath?, mimeType, byteSize > 0, width?/height? > 0 nếu có, status QUARANTINED/READY/REJECTED, isPrivate. |
| ManualPaymentEvidence → ManualPaymentEvidence | PK id; FK paymentId → Payments.id; confirmedById → Users.id; evidenceAssetId? → UploadAssets.id | bankReference?, terminalReference?, note, confirmedAt. Tên bảng vật lý giữ nguyên số ít; quyền xác nhận staff và tính hợp lệ chứng từ do service kiểm tra. |
| Refund → Refunds | PK id; FK paymentId → Payments.id; requestedById / verifiedById? → Users.id | paymentId unique, idempotencyKey unique, reason, amount Decimal(18,0), status REQUESTED/PROCESSING/SUCCEEDED/FAILED, providerReference?, verifiedAt?. SUCCEEDED cần verifiedAt; kiểm tra amount = payment.amount theo policy hoàn toàn phần thuộc service tương lai. |
| IdempotencyRecord → IdempotencyRecords | PK id; FK actorId? → Users.id | actorKey không nullable, scope, key, requestHash, status PROCESSING/COMPLETED/FAILED, responseStatus?, responseBody? JSON, expiresAt. Unique(scope,actorKey,key) tránh phụ thuộc quy tắc UNIQUE NULL của actorId. |
| OutboxEvent → OutboxEvents | PK id; không FK | aggregateType/id, eventType, payload? JSON, encryptedPayload?, encryptionKeyId?, nonce?, authTag?, payloadExpiresAt?, attempts, availableAt, leasedUntil?, dispatchedAt?, lastErrorCode?. Envelope nhị phân đầy đủ khi có ciphertext; worker OTP đã triển khai ở PROMPT 03 với lease/fencing và retry hữu hạn. SMTP/SMS thật chưa nghiệm thu. |

Sơ đồ đầy đủ 36 bảng/50 FK nằm ở [database/ERD.md](../database/ERD.md). `_prisma_migrations` do Prisma quản lý, không phải model nghiệp vụ thứ 37.

## 4. Ràng buộc SQL và giới hạn bảo đảm

### 4.1. Unique, CHECK và index

Các unique đơn/ghép trong Prisma gồm slug danh mục/món, code khu vực/bàn/reservation/order/promotion, tokenHash, OAuth provider/subject, Payment merchantReference, PaymentEvent provider/externalEventKey, Refund paymentId/idempotencyKey, Idempotency scope/actorKey/key và thứ tự ảnh của mỗi món. Index tra cứu chính gồm menu theo category/cuisine/availability/price; reservation theo customer/ngày, area/startsAt/status và status/holdExpiresAt; allocation theo table/occupiedFrom/occupiedUntil; order theo customer/ngày và status/ngày; payment theo status/paidAt; outbox theo dispatchedAt/availableAt.

Chín filtered unique index được quản lý bằng migration SQL vì không biểu diễn như `@unique` nullable:

| Index | Khóa và điều kiện |
| --- | --- |
| UX_Users_Email_NotNull | Users(email), email IS NOT NULL |
| UX_Users_Phone_NotNull | Users(phone), phone IS NOT NULL |
| UX_UserAddresses_OneDefault | UserAddresses(userId), isDefault=1 AND deletedAt IS NULL |
| UX_RefreshTokens_ReplacedBy_NotNull | RefreshTokens(replacedById), replacedById IS NOT NULL |
| UX_MenuItemImages_OnePrimary | MenuItemImages(menuItemId), isPrimary=1 |
| UX_Payments_ProviderTransaction_NotNull | Payments(method,providerTransactionId), providerTransactionId IS NOT NULL |
| UX_Reviews_Dish | Reviews(customerId,orderItemId), reviewType=DISH AND orderItemId IS NOT NULL |
| UX_Reviews_ServiceOrder | Reviews(customerId,orderId), reviewType=SERVICE AND orderId IS NOT NULL |
| UX_Reviews_ServiceReservation | Reviews(customerId,reservationId), reviewType=SERVICE AND reservationId IS NOT NULL |

88 CHECK kiểm tra allowlist, nullability có điều kiện, số lượng/capacity/rating, khoảng thời gian, buffer reservation, số tiền và công thức tổng từng hàng, quota counter, JSON và envelope. `Orders.totalAmount = subtotal − discountAmount + taxAmount + serviceFeeAmount + deliveryFeeAmount`; CHECK trên Order không chứng minh subtotal bằng tổng OrderItems ở nhiều hàng. SQL cho phép payment/refund amount bằng 0; policy nghiệp vụ chặt hơn phải được service quyết định, không mô tả sai thành CHECK > 0.

### 4.2. Bảo vệ lịch sử khi DELETE

Chín `INSTEAD OF DELETE` trigger đã áp dụng: `TR_Orders_BlockDelete`, `TR_OrderItems_BlockDelete`, `TR_Payments_BlockDelete`, `TR_PaymentEvents_BlockDelete`, `TR_Refunds_BlockDelete`, `TR_OrderStatusHistories_BlockDelete`, `TR_ReservationStatusHistories_BlockDelete`, `TR_AuditLogs_BlockDelete`, `TR_PromotionRedemptions_BlockDelete`. Chúng THROW 51001 ngay cả khi bản ghi chưa có child. Dùng hủy/trạng thái/history/refund thay hard delete; archive áp dụng cho model có deletedAt. Các trigger này không tự chặn UPDATE, nên quyền ghi và tính append-only vẫn cần service/quyền SQL phù hợp.

Trigger được tạo qua dynamic `EXEC(N'CREATE TRIGGER ...')` trong initial migration để đáp ứng yêu cầu batch của SQL Server mà không cần `GO`. [constraints.sql](../database/constraints.sql) là template nguồn đã ghép vào migration, không chạy riêng lần nữa. Migration đã áp dụng là bất biến; sửa sau này bằng migration tiến tới mới sau review, không chỉnh checksum hoặc tạo initial migration trùng.

### 4.3. Các luật cần service transaction trong giai đoạn nghiệp vụ

- Reservation N:M yêu cầu service kiểm tra mỗi allocation thuộc đúng area, khoảng chiếm chỗ khớp reservation, tổng capacity/minPartySize và không overlap. FK/unique/CHECK hiện tại **không loại trừ đặt trùng khoảng thời gian**. Không coi unique(tableId,startsAt) là giải pháp interval exclusion.
- Review cần kiểm tra order/item/menu hoặc reservation cùng khách, hoàn tất theo chính sách đã duyệt; CHECK chỉ bảo đảm hình dạng FK. Filtered unique không chứng minh quyền sở hữu hoặc eligibility.
- Promotion cần khóa và kiểm tra quota mỗi khách, thời hạn, nhóm món, đồng bộ reserved/redeemed counters với redemption. CHECK quota global trên hàng Promotion không tự cập nhật counter từ bảng khác.
- Payment/refund cần xác minh provider/bằng chứng, tiền tệ/số tiền, chống callback replay và serialize các attempt của một order; enum/status allowlist không chứng minh một lần thu/hoàn hợp lệ.
- Sự tồn tại của model không tự cung cấp role/actor permissions, token rotation, OTP consume hoặc outbox worker. PROMPT 02 chưa triển khai các luồng đó; PROMPT 03 đã thêm CUSTOMER-only registration, conditional OTP consume và worker OTP. Login/refresh và worker nghiệp vụ khác vẫn thuộc giai đoạn sau.

## 5. Giao thức nghiệp vụ giữ lại cho giai đoạn sau

Các đoạn đặt bàn/đơn/thanh toán/báo cáo sau là yêu cầu thiết kế tương lai, chưa phải kết quả chạy concurrency/worker/payment. Riêng OTP/outbox đã được triển khai ở PROMPT 03 trong phạm vi nêu tại mục 1; không suy rộng kết quả đó sang worker booking hoặc payment.

**Đặt bàn:** chuyển input có offset sang UTC; mở interactive transaction SERIALIZABLE; trên chính connection đó lấy `sys.sp_getapplock` Exclusive với LockOwner=Transaction và timeout hữu hạn cho mọi khu vực/ngày Việt Nam giao khoảng `[occupiedFrom,occupiedUntil)`. Sort resource cố định khi qua ngày hoặc đổi khu vực để giảm deadlock. Đọc lại bàn/closure/giờ sau khóa, kiểm tra overlap bằng `existingFrom < requestedUntil AND existingUntil > requestedFrom` trên mọi bàn ghép; ghi Reservation, ReservationTables, history, idempotency và outbox cùng transaction. Retry hữu hạn khi deadlock; không gọi provider/email trong transaction. Không còn bàn trả 409; lock timeout trả lỗi tạm thời phù hợp.

PENDING/CONFIRMED/SEATED được dự kiến chiếm bàn. PENDING có TTL; worker hết hạn phải dùng cùng khóa và conditional update status/version, chuyển CANCELLED với reason HOLD_EXPIRED rồi commit mới giải phóng chỗ. Xác nhận/đổi bàn/hủy/closure/archive bàn đều phải tuân cùng giao thức. Kiểm thử đồng thời qua đêm, chạm biên, buffer và expiry/confirm/create phải hoàn tất trước khi công bố chức năng chống trùng.

**Đơn hàng và khuyến mãi:** giá lấy lại từ SQL trong transaction; lưu itemNameSnapshot và unitPrice, tính tiền bằng Decimal; phân bổ giảm giá và làm tròn có quy tắc ổn định. Khóa promotion, đọc quota global/per-customer và category eligibility trước giữ RESERVED; tạo order/items/redemption/counters cùng commit. Redeem/release nguyên tử đúng một lần; preview không giữ quota. Khách chưa có identity không được gán user giả để lách giới hạn.

**Thanh toán và hoàn tiền:** tạo attempt idempotent trước gọi provider; timeout cần query/reconcile reference trước attempt mới. Webhook kiểm tra chữ ký, merchant, reference, currency, amount; deduplicate PaymentEvent; khóa order/payment/promotion theo thứ tự ổn định. Manual confirm cần staff có quyền và chứng từ. Không lấy redirect trình duyệt hay ảnh chuyển khoản làm bằng chứng tự động. Refund toàn phần chỉ SUCCEEDED sau xác minh đảo tiền; thiếu credential provider thì BLOCKED, không sinh giao dịch giả. Lịch sử khoản thu đến muộn vẫn phải được giữ và đối soát.

**Bảo mật xác thực:** OTP của PROMPT 03 chỉ lưu HMAC; nội dung gửi nằm trong outbox AES-256-GCM với key riêng ngoài database, encryptionKeyId, nonce ngẫu nhiên và associated data gắn event/challenge. Conditional consume kiểm tra lại thời hạn sau khi chờ khóa/budget, commit số lần sai và purge ciphertext khi gửi/consume/hết hạn/vô hiệu. Worker có lease 120 giây/fencing, tối đa 5 lần thử; không log secret. API trả QUEUED trước network I/O; SENT chỉ là provider acceptance. Crash sau acceptance trước ghi SQL vẫn có cửa sổ gửi lại, nên đây là at-least-once, không cam kết exactly-once delivery. Reset/refresh token hash, PKCE envelope và consume flow/grant vẫn phải triển khai/kiểm thử ở giai đoạn sau. Seed demo không xác minh email/phone thay người dùng.

**Báo cáo:** aggregate từng nguồn order/payment/refund trước join để không nhân dòng items × events. Tính doanh thu theo snapshot/payment hợp lệ và refund đã xác minh; không suy ra doanh thu lịch sử bằng giá MenuItem hiện tại.

## 6. Migration, kết nối và seed thực tế

Migration đã áp dụng: `database/migrations/202611260001_initial_restaurant_core/migration.sql`. Workflow dùng `migrate deploy`, không cần shadow database; không `migrate reset`, `db push`, DROP hoặc tạo lại database. CLI nhận `DATABASE_URL` từ env; nếu thiếu thì wrapper tạo URL SQL Server riêng trong bộ nhớ từ DB_* sau validation. Không ghi URL chứa credential ra file/log. Backend và db:check dùng cùng cấu hình adapter/env; SQL login/password do người dùng nhập ở env ngoài Git.

Tài khoản development hiện có db_owner trên MaisonDoreeDB theo kiểm tra quyền; phiên này không cấp thêm quyền hoặc đổi chế độ xác thực/server security. Trước production, DBA cần tách tài khoản migration và runtime ít quyền; đây là công việc cấu hình thủ công tương lai, không phải trạng thái đã hoàn thành.

Seed chỉ chạy development/test, chặn sai DB_NAME, dùng UUID ổn định, kiểm tra record demo sở hữu trước ghi và transaction SERIALIZABLE với applock riêng. Nó không xóa dữ liệu và không ghi đè account/menu thật đã tồn tại. Chạy lần hai không nhân đôi; không dùng seed để reset mật khẩu demo cũ.

| Nhóm | Lần 1 | Lần 2 |
| --- | ---: | ---: |
| Roles | 3 | 3 |
| Users demo | 3 | 3 |
| Categories | 6 | 6 |
| MenuItems | 30 | 30 |
| MenuItemImages | 30 | 30 |
| DiningAreas | 3 | 3 |
| RestaurantTables | 20 | 20 |
| RestaurantHours | 7 | 7 |
| RestaurantSettings | 11 | 11 |

Mật khẩu demo lấy riêng từ `SEED_ADMIN_PASSWORD`, `SEED_STAFF_PASSWORD`, `SEED_CUSTOMER_PASSWORD`; tối thiểu 12 ký tự và tối đa 72 byte UTF-8; bcrypt cost 12. Giá trị chỉ nằm trong env bị Git bỏ qua, không ghi vào tài liệu/log. Demo user có isDemo=true, email miền `.invalid`, emailVerifiedAt vẫn NULL. Ảnh demo dùng `/images/demo-dish.svg`; setting có nguồn DEMO_PROMPT_02, thông tin liên hệ thật chưa được bịa. Orders, Payments, Reviews đều có 0 bản ghi sau seed; không có doanh thu/thanh toán/đánh giá giả.

Hướng dẫn thao tác và bảo toàn dữ liệu: [DATABASE_MIGRATION_GUIDE.md](DATABASE_MIGRATION_GUIDE.md), [SEED_DATA_GUIDE.md](SEED_DATA_GUIDE.md), [SETUP_WINDOWS.md](SETUP_WINDOWS.md).

## 7. Phạm vi kiểm thử và nghiệm thu

Các kiểm tra đã có bằng chứng ngày 26/11: Prisma SELECT 1, validate/generate, initial migrate deploy, metadata PK/FK/CHECK/index/trigger và hai lần seed cùng số lượng; lint/typecheck/build và 60 unit/contract tests. Kiểm thử constraint bằng transaction rollback và HTTP Catalog/readiness được ghi vào TEST_REPORT sau khi hoàn tất; không suy ra PASS API từ kiểm tra schema hoặc mock.

Các API đọc đã lưu gồm categories, menu-items, menu-items/:slug, dining-areas, restaurant-tables; hợp đồng tại [API_SPEC.md](API_SPEC.md). PROMPT 02 đã PASS theo bằng chứng SQL thật/seed/constraints/API ngày 26/11. PROMPT 03 bổ sung register, verify-otp, resend-otp và verification-status; phần logic/SQL đã kiểm thử nhưng external/visual còn bị chặn. Không tự chuyển PROMPT 04.

Identity duplicate, OTP reuse/expiry/attempt limits, rollback, resend/recovery và outbox retry/claim đã có kiểm thử logic/SQL ở PROMPT 03. Các bài còn dành cho giai đoạn tương ứng: refresh replay; booking overlap/ghép bàn/qua ngày/hold expiry đồng thời; order snapshot và rollback; promotion quota race; webhook sai chữ ký/replay và refund; báo cáo không nhân doanh thu. Kết quả PROMPT 01–03 không thay thế nghiệm thu nghiệp vụ chưa triển khai hoặc gửi SMTP/SMS thật.
