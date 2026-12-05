# SQL Server — nền tảng database PROMPT 02

Cập nhật ngày 26/11/2026. Database đích **MaisonDoreeDB** trên SQL Server Windows hiện có, kết nối TCP `DESKTOP-LA2KHPI:1433`. Prisma CLI, Prisma Client và `@prisma/adapter-mssql` giữ ở **7.10.1**.

Schema hiện có **36 model**, bao phủ 25 bảng cốt lõi theo MASTER_SPEC và các bảng hỗ trợ. Migration duy nhất `202611260001_initial_restaurant_core` đã áp dụng; database thực có **36 bảng ứng dụng + `_prisma_migrations`**. `db:status` báo up to date. Không tạo lại database, tạo initial migration trùng hoặc sửa migration đã áp dụng.

## Các tệp chính

- [schema.prisma](schema.prisma): datasource `sqlserver`, generator `prisma-client` ESM, output `server/src/generated/prisma`; Decimal(18,0), UTC DateTime2 và FK NoAction.
- [constraints.sql](constraints.sql): nguồn CHECK, filtered unique indexes và trigger đã được đưa vào migration trước khi deploy; không chạy lại riêng sau mỗi deploy.
- [migration.sql](migrations/202611260001_initial_restaurant_core/migration.sql): DDL khởi tạo đã review, không có thao tác phá dữ liệu hiện hữu; hồ sơ bất biến sau khi áp dụng.
- [migration_lock.toml](migrations/migration_lock.toml): provider nội bộ `mssql` theo CLI 7.10.1 đang cài; schema vẫn dùng `sqlserver`.
- [seed.ts](seed.ts), [seed-data.ts](seed-data.ts): seed development insert-only, khóa transaction SERIALIZABLE/applock, không reset dữ liệu hoặc password.
- [connection-url.ts](connection-url.ts): dựng URL CLI trong bộ nhớ từ cấu hình riêng, không ghi URL có secret ra file/log.
- [ERD.md](ERD.md): sơ đồ 36 bảng và quan hệ.
- [prisma.config.ts](../prisma.config.ts): cấu hình CLI tại root, schema/migrations và seed.

Metadata đã xác minh trên SQL Server: **50 FK, 88 CHECK, 66 unique indexes** tính cả primary keys, **9 filtered indexes, 37 primary keys** tính cả history và **9 trigger** chặn xóa lịch sử/tài chính. Không có cascade paths. Các luật liên hàng như chống trùng khoảng đặt bàn hoặc quota promotion đồng thời cần service transaction ở các PROMPT sau.

## Cấu hình riêng

Root `.env` đã được Git bỏ qua. Runtime dùng `DB_SERVER`, `DB_PORT`, `DB_NAME=MaisonDoreeDB`, `DB_USER`, `DB_PASSWORD`, `DB_ENCRYPT`, `DB_TRUST_SERVER_CERTIFICATE`. CLI ưu tiên `DATABASE_URL` nếu có; nếu để trống, dùng helper dựng URL trong bộ nhớ từ cùng nhóm `DB_*`. Hai cấu hình phải trỏ cùng đích. Không đưa URL/password vào source, báo cáo hoặc chat; không dùng `sa` cho ứng dụng.

Self-signed certificate chỉ được trust ở development theo cấu hình đã chọn. Production cần chứng chỉ TLS hợp lệ và `DB_TRUST_SERVER_CERTIFICATE=false`. Hướng dẫn TCP/IP, cổng tĩnh và SQLEXPRESS nằm trong [SETUP_WINDOWS](../docs/SETUP_WINDOWS.md); không tự bật Mixed Mode, cấp quyền hoặc restart dịch vụ từ script.

## Lệnh PowerShell tại root

```powershell
Set-Location -LiteralPath 'C:\Users\MyPC\Documents\nhahangMaisonDoree'
npm run db:check
npm run db:validate
npm run db:generate
npm run db:status
npm run db:migrate
npm run db:seed
npm run db:seed
npm run db:verify
npm run test:db
```

`db:migrate` dùng `migrate deploy` của phiên bản local đã khóa, xác minh target/checksum và từ chối unmanaged tables hoặc SQL pending có dấu hiệu phá dữ liệu. Khi database đã up to date, lệnh không tạo migration hay seed lại. Không dùng `migrate reset`, `db push` hoặc chạy file initial bằng SSMS để khắc phục drift. `migrate deploy` không cần shadow database; nếu sau này dùng workflow có shadow, phải là database riêng, tuyệt đối không dùng MaisonDoreeDB làm shadow.

Seed cần ba password riêng trong `.env`: `SEED_ADMIN_PASSWORD`, `SEED_STAFF_PASSWORD`, `SEED_CUSTOMER_PASSWORD`. Mật khẩu demo được hash bcrypt cost 12, độc lập với SQL credential. Seed hai lần thực tế giữ **3 roles, 3 demo users, 6 categories, 30 menu items, 30 images, 3 areas, 20 tables, 7 hours và 11 settings**: tổng 113 bản ghi. Không có orders/payments/reviews giả. Ảnh/giá/chính sách seed có nhãn demo và cần nhà hàng xác nhận trước vận hành.

Readiness `SELECT 1` chỉ kiểm tra kết nối; kiểm tra migration/metadata/seed/API thật là các cổng riêng. `npm run test` đạt 60 unit/HTTP tests; `npm run test:db` đạt 30 kiểm tra tích hợp SQL/API, có rollback các probe. Không suy ra các luồng auth/booking/payment hoặc browser visual QA đã hoàn thành.

Chi tiết: [DATABASE_DESIGN](../docs/DATABASE_DESIGN.md), [DATABASE_MIGRATION_GUIDE](../docs/DATABASE_MIGRATION_GUIDE.md), [SEED_DATA_GUIDE](../docs/SEED_DATA_GUIDE.md), [TEST_REPORT](../docs/TEST_REPORT.md).
