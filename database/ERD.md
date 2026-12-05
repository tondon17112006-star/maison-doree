# Maison Dorée — ERD SQL Server

Cập nhật: **26/11/2026 — PROMPT 02**, đối chiếu [schema.prisma](schema.prisma). Migration `202611260001_initial_restaurant_core` đã áp dụng vào MaisonDoreeDB: **36 bảng ứng dụng, 50 FK**. Bảng `_prisma_migrations` do Prisma quản lý làm tổng số bảng thực tế là 37; không phải entity nghiệp vụ thứ 37.

Sơ đồ dùng tên bảng SQL vật lý; hiển thị PK, toàn bộ FK và một số trường nghiệp vụ. `PK, FK` là cột vừa thuộc PK ghép vừa tham gia FK; `UK` là unique khai báo trong Prisma. Các unique có điều kiện được giải thích sau sơ đồ. Chi tiết kiểu/độ dài và mọi cột nằm trong schema, không suy ra kiểu native từ nhãn `string`, `uuid`, `datetime` của Mermaid.

```mermaid
erDiagram
    Roles {
        string code PK
    }
    Users {
        uuid id PK
        string roleCode FK
        string status
        boolean isDemo
    }
    UserAddresses {
        uuid id PK
        uuid userId FK
    }
    RefreshTokens {
        uuid id PK
        uuid userId FK
        string tokenHash UK
        uuid replacedById FK "nullable"
    }
    OTPVerifications {
        uuid id PK
        uuid userId FK "nullable"
        string codeHmac
    }
    OAuthAccounts {
        uuid id PK
        uuid userId FK
    }
    OAuthFlows {
        uuid id PK
        string stateHash UK
    }
    PasswordResetGrants {
        uuid id PK
        uuid userId FK
        string tokenHash UK
    }
    AuthAttempts {
        uuid id PK
        uuid userId FK "nullable"
    }
    Categories {
        uuid id PK
        string slug UK
        boolean isDemo
    }
    MenuItems {
        uuid id PK
        uuid categoryId FK
        string slug UK
        decimal price
        boolean isDemo
    }
    MenuItemImages {
        uuid id PK
        uuid menuItemId FK
    }
    DiningAreas {
        uuid id PK
        string code UK
        boolean isDemo
    }
    RestaurantTables {
        uuid id PK
        uuid areaId FK
        string code UK
        int capacity
        string status
        boolean isDemo
    }
    RestaurantHours {
        uuid id PK
        int dayOfWeek UK
        boolean isDemo
    }
    RestaurantClosures {
        uuid id PK
        uuid areaId FK "nullable"
        datetime startsAt
        datetime endsAt
    }
    Reservations {
        uuid id PK
        string code UK
        uuid customerId FK "nullable"
        uuid createdById FK
        uuid areaId FK
        datetime startsAt
        datetime endsAt
        datetime occupiedFrom
        datetime occupiedUntil
        string status
    }
    ReservationTables {
        uuid reservationId PK, FK
        uuid tableId PK, FK
        datetime occupiedFrom
        datetime occupiedUntil
    }
    ReservationStatusHistories {
        uuid id PK
        uuid reservationId FK
        uuid actorId FK "nullable"
    }
    Orders {
        uuid id PK
        string code UK
        uuid customerId FK "nullable"
        uuid createdById FK
        uuid reservationId FK "nullable"
        uuid tableId FK "nullable"
        string type
        string status
    }
    OrderItems {
        uuid id PK
        uuid orderId FK
        uuid menuItemId FK
        string itemNameSnapshot
        decimal unitPrice
        int quantity
    }
    OrderStatusHistories {
        uuid id PK
        uuid orderId FK
        uuid actorId FK "nullable"
    }
    Payments {
        uuid id PK
        uuid orderId FK
        string status
        decimal amount
        string merchantReference UK
    }
    PaymentEvents {
        uuid id PK
        uuid paymentId FK "nullable"
    }
    Promotions {
        uuid id PK
        string code UK
        datetime startsAt
        datetime endsAt
    }
    PromotionCategories {
        uuid promotionId PK, FK
        uuid categoryId PK, FK
    }
    PromotionRedemptions {
        uuid id PK
        uuid promotionId FK
        uuid customerId FK
        uuid orderId FK, UK
        string state
    }
    Reviews {
        uuid id PK
        uuid customerId FK
        uuid orderId FK "nullable"
        uuid reservationId FK "nullable"
        uuid orderItemId FK "nullable"
        uuid menuItemId FK "nullable"
        int rating
    }
    Notifications {
        uuid id PK
        uuid userId FK
        string type
    }
    AuditLogs {
        uuid id PK
        uuid actorId FK "nullable"
    }
    RestaurantSettings {
        string key PK
        string value
        boolean isDemo
        uuid updatedById FK "nullable"
    }
    UploadAssets {
        uuid id PK
        uuid uploadedById FK
        string storageKey UK
        string status
    }
    ManualPaymentEvidence {
        uuid id PK
        uuid paymentId FK
        uuid confirmedById FK
        uuid evidenceAssetId FK "nullable"
    }
    Refunds {
        uuid id PK
        uuid paymentId FK, UK
        uuid requestedById FK
        uuid verifiedById FK "nullable"
        decimal amount
        string status
        string idempotencyKey UK
    }
    IdempotencyRecords {
        uuid id PK
        uuid actorId FK "nullable"
        string key
        string requestHash
        string status
    }
    OutboxEvents {
        uuid id PK
    }
    Roles ||--o{ Users : "roleCode"
    Users ||--o{ UserAddresses : "userId"
    Users ||--o{ RefreshTokens : "userId"
    RefreshTokens o|--o| RefreshTokens : "replacedById (filtered unique)"
    Users o|--o{ OTPVerifications : "userId"
    Users ||--o{ OAuthAccounts : "userId"
    Users ||--o{ PasswordResetGrants : "userId"
    Users o|--o{ AuthAttempts : "userId"
    Categories ||--o{ MenuItems : "categoryId"
    MenuItems ||--o{ MenuItemImages : "menuItemId"
    DiningAreas ||--o{ RestaurantTables : "areaId"
    DiningAreas o|--o{ RestaurantClosures : "areaId"
    Users o|--o{ Reservations : "customerId"
    Users ||--o{ Reservations : "createdById"
    DiningAreas ||--o{ Reservations : "areaId"
    Reservations ||--o{ ReservationTables : "reservationId"
    RestaurantTables ||--o{ ReservationTables : "tableId"
    Reservations ||--o{ ReservationStatusHistories : "reservationId"
    Users o|--o{ ReservationStatusHistories : "actorId"
    Users o|--o{ Orders : "customerId"
    Users ||--o{ Orders : "createdById"
    Reservations o|--o{ Orders : "reservationId"
    RestaurantTables o|--o{ Orders : "tableId"
    Orders ||--o{ OrderItems : "orderId"
    MenuItems ||--o{ OrderItems : "menuItemId"
    Orders ||--o{ OrderStatusHistories : "orderId"
    Users o|--o{ OrderStatusHistories : "actorId"
    Orders ||--o{ Payments : "orderId"
    Payments o|--o{ PaymentEvents : "paymentId"
    Promotions ||--o{ PromotionCategories : "promotionId"
    Categories ||--o{ PromotionCategories : "categoryId"
    Promotions ||--o{ PromotionRedemptions : "promotionId"
    Users ||--o{ PromotionRedemptions : "customerId"
    Orders ||--o| PromotionRedemptions : "orderId"
    Users ||--o{ Reviews : "customerId"
    Orders o|--o{ Reviews : "orderId"
    Reservations o|--o{ Reviews : "reservationId"
    OrderItems o|--o{ Reviews : "orderItemId"
    MenuItems o|--o{ Reviews : "menuItemId"
    Users ||--o{ Notifications : "userId"
    Users o|--o{ AuditLogs : "actorId"
    Users o|--o{ RestaurantSettings : "updatedById"
    Users ||--o{ UploadAssets : "uploadedById"
    Payments ||--o{ ManualPaymentEvidence : "paymentId"
    Users ||--o{ ManualPaymentEvidence : "confirmedById"
    UploadAssets o|--o{ ManualPaymentEvidence : "evidenceAssetId"
    Payments ||--o| Refunds : "paymentId"
    Users ||--o{ Refunds : "requestedById"
    Users o|--o{ Refunds : "verifiedById"
    Users o|--o{ IdempotencyRecords : "actorId"
```

## Cardinality và giới hạn

- Phía parent, `||` nghĩa là mỗi child bắt buộc tham chiếu một parent; `o|` nghĩa là FK nullable. Phía child, `o{` là 0..N, `o|` là 0..1 khi FK unique. Database không ép parent phải có ít nhất một child: số lượng OrderItems/ReservationTables tối thiểu còn cần service validation.
- Roles 1:N Users qua Users.roleCode. Mỗi user giữ một role; quyền thao tác tại API chưa được triển khai chỉ nhờ có quan hệ này.
- Reservations N:M RestaurantTables qua ReservationTables với PK ghép (reservationId,tableId). Reservation không có tableId trực tiếp. Giả định một reservation chỉ có một bàn ở PROMPT 00 đã được thay thế.
- RefreshTokens.replacedById nullable và có filtered unique: mỗi token cũ có tối đa một token thay thế; mỗi token thay thế có tối đa một token trước đó. Dòng self-relation thể hiện cả hai đầu 0..1, không phải 0..N.
- Mọi FK đều NoAction cho UPDATE và DELETE; kiểm kê SQL xác nhận 50 FK đang bật, được tin cậy và không có cascade paths. Các FK customer/createdBy/actor là vai trò tham chiếu khác nhau, giữ nguyên nhãn cột để tránh nhập nhằng.
- Chín filtered unique index bảo vệ email/phone khác NULL, địa chỉ default đang hoạt động, refresh replacement, ảnh primary, provider transaction và ba mục tiêu review. Chúng nằm trong SQL migration; không thêm `@unique` nullable làm sai quy tắc NULL của SQL Server. Unique IdempotencyRecords là (scope,actorKey,key), actorKey bắt buộc, actorId vẫn nullable.
- Toàn bộ tiền dùng Decimal(18,0), currency là chuỗi có CHECK VND; thời điểm DateTime2 theo UTC, mặc định SYSUTCDATETIME(), updatedAt do Prisma quản lý. Không có Prisma enum/Json; JSON dùng nvarchar(max) với ISJSON.
- Quan hệ/CHECK không tự chứng minh không overlap, capacity bàn ghép, interval/area giữa allocation và reservation, quyền sở hữu/eligibility review, tổng tiền liên bảng hoặc payment đã được xác minh. Các bảo đảm này cần service transaction, locking và test đồng thời ở giai đoạn nghiệp vụ.

## Bảo vệ lịch sử và trạng thái kiểm thử

SQL đã có 88 CHECK, 66 unique index (tính cả PK và migration), 9 filtered unique và 9 trigger INSTEAD OF DELETE bảo vệ Orders, OrderItems, Payments, PaymentEvents, Refunds, OrderStatusHistories, ReservationStatusHistories, AuditLogs, PromotionRedemptions. Trigger chặn DELETE ngay cả khi chưa có child; service dùng trạng thái/history/refund hoặc archive khi model có deletedAt. Trigger không thay quyền ghi và không tự chặn UPDATE.

Migration đã áp dụng không được chỉnh sửa. `constraints.sql` là template đã ghép vào migration, không chạy riêng lại. Kết quả metadata và hai lần seed đã được kiểm tra; sơ đồ không thay bằng chứng SQL/API integration hoặc kết luận PROMPT 02 PASS. Đối chiếu [TEST_REPORT.md](../docs/TEST_REPORT.md) và [PROGRESS.md](../docs/PROGRESS.md) cho nghiệm thu cuối cùng.

## Đối chiếu model → bảng

| Prisma model | Bảng SQL Server |
| --- | --- |
| Role | Roles |
| User | Users |
| UserAddress | UserAddresses |
| RefreshToken | RefreshTokens |
| OTPVerification | OTPVerifications |
| OAuthAccount | OAuthAccounts |
| OAuthFlow | OAuthFlows |
| PasswordResetGrant | PasswordResetGrants |
| AuthAttempt | AuthAttempts |
| Category | Categories |
| MenuItem | MenuItems |
| MenuItemImage | MenuItemImages |
| DiningArea | DiningAreas |
| RestaurantTable | RestaurantTables |
| RestaurantHour | RestaurantHours |
| RestaurantClosure | RestaurantClosures |
| Reservation | Reservations |
| ReservationTable | ReservationTables |
| ReservationStatusHistory | ReservationStatusHistories |
| Order | Orders |
| OrderItem | OrderItems |
| OrderStatusHistory | OrderStatusHistories |
| Payment | Payments |
| PaymentEvent | PaymentEvents |
| Promotion | Promotions |
| PromotionCategory | PromotionCategories |
| PromotionRedemption | PromotionRedemptions |
| Review | Reviews |
| Notification | Notifications |
| AuditLog | AuditLogs |
| RestaurantSetting | RestaurantSettings |
| UploadAsset | UploadAssets |
| ManualPaymentEvidence | ManualPaymentEvidence |
| Refund | Refunds |
| IdempotencyRecord | IdempotencyRecords |
| OutboxEvent | OutboxEvents |

Thiết kế, constraints và phạm vi nghiệp vụ tại [DATABASE_DESIGN.md](../docs/DATABASE_DESIGN.md); workflow bảo toàn dữ liệu tại [DATABASE_MIGRATION_GUIDE.md](../docs/DATABASE_MIGRATION_GUIDE.md).
