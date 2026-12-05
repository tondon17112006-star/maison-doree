# Maison Dorée — Hướng dẫn migration SQL Server

Cập nhật quy trình PROMPT 02 ngày 26/11/2026. Database đích là `MaisonDoreeDB` trên SQL Server Windows hiện có. Giữ Prisma CLI, Prisma Client và `@prisma/adapter-mssql` ở **7.10.1**; không tạo lại React/Express hoặc đổi database provider.

Migration duy nhất `202611260001_initial_restaurant_core` đã được áp dụng thành công. Database hiện có **36 bảng ứng dụng và 1 bảng `_prisma_migrations`**; `db:status` báo up to date. Không tạo initial migration khác hoặc chạy lại SQL khởi tạo bằng SSMS. Bằng chứng nghiệm thu nằm trong [TEST_REPORT.md](TEST_REPORT.md).

## 1. Nguồn cấu trúc và giới hạn an toàn

- Schema chính thức trong repository là `database/schema.prisma`, không phải `prisma/schema.prisma`. Root `prisma.config.ts` trỏ tới schema này và lịch sử trong `database/migrations`.
- `migration.sql` đã áp dụng là hồ sơ bất biến. Không xóa, đổi tên, sửa nội dung hoặc sửa checksum để làm trạng thái trông như đã đạt.
- Không dùng `migrate reset`, `DROP DATABASE`, xóa dữ liệu hoặc `db push` để thay thế migration history. Không chạy lại migration khởi tạo chỉ vì thiếu một bảng.
- Kiểm tra database thật mỗi lần tiếp tục một phiên bị gián đoạn. Báo cáo cũ không chứng minh database vẫn trống, migration vẫn chưa chạy hoặc user vẫn có quyền cũ.
- `migrate deploy` áp dụng các migration đã có và không dùng shadow database. Nó không tự phát hiện mọi schema drift hoặc sinh Prisma Client; vì vậy vẫn cần review SQL, đối chiếu metadata và chạy generate riêng. [Prisma 7: development và production](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/development-and-production).

Kiểm kê chỉ đọc mới ngày 26/11, ngay trước deploy, xác nhận database đích chưa có bảng hoặc `_prisma_migrations`; tài khoản hiện tại có quyền CREATE TABLE/ALTER và thuộc db_owner. Đây là quyền **đã tồn tại**, không phải quyền agent tự cấp. Trạng thái trống này là bằng chứng lịch sử trước migration, không phải hiện trạng để sử dụng lại trong phiên tiếp theo.

## 2. Cấu hình kết nối mà không lộ bí mật

Root `.env` là cấu hình riêng tại máy và phải được Git bỏ qua. Không chép mật khẩu vào `.env.example`, SQL migration, ảnh chụp, câu lệnh có secret hoặc báo cáo.

Runtime adapter dùng `DB_SERVER`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_ENCRYPT`, `DB_TRUST_SERVER_CERTIFICATE`. Prisma CLI đọc cấu hình trong `prisma.config.ts`: ưu tiên `DATABASE_URL` khi được cấu hình; khi URL trống, cấu hình dự án dựng URL **trong bộ nhớ** từ cùng nhóm `DB_*`. Không cần in hoặc ghi lặp lại mật khẩu để chạy CLI. Nếu helper báo ký tự credential chưa hỗ trợ, cấu hình URL riêng theo hướng dẫn connector thay vì đoán cách escape hoặc in chuỗi để debug. [Prisma SQL Server connection details](https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/sql-server).

CLI và runtime phải trỏ cùng server/port/database. Tên đích phải được xác minh bằng truy vấn database thật trước khi deploy. Generate/validate không kết nối hoặc tạo bảng nên không đủ chứng minh điều này.

Chứng chỉ self-signed chỉ được tin theo cấu hình development. Production dùng TLS với chứng chỉ hợp lệ, `DB_ENCRYPT=true` và `DB_TRUST_SERVER_CERTIFICATE=false`. Không tắt TLS để xử lý lỗi authentication.

## 3. Kiểm kê trước migration

Tại PowerShell trong root dự án:

```powershell
Set-Location -LiteralPath 'C:\Users\MyPC\Documents\nhahangMaisonDoree'
npm run db:check
npm run db:validate
npm run db:generate
npm run db:status
Get-ChildItem -LiteralPath '.\database\migrations' -Directory
```

`db:status` có thể trả trạng thái chưa có history hoặc có migration chưa áp dụng trước lần deploy đầu tiên. Ghi kết quả thật; không gắn nhãn PASS cho lệnh chưa thành công.

Kiểm kê SQL cần gồm database đang kết nối, bảng/schema, columns, row counts phù hợp, constraints/indexes/FK, quyền DDL, `_prisma_migrations` nếu tồn tại và các bản migration lưu trên đĩa. Không cần đọc hàng dữ liệu khách hàng hay password hash để kiểm kê schema.

| Hiện trạng | Hành động |
| --- | --- |
| DB trống, chưa có migration trên đĩa/history | Được chuẩn bị initial migration sau khi schema đã validate và review. |
| Đã có migration trên đĩa, chưa áp dụng | Review migration đó; không tạo initial migration thứ hai. |
| Đã có history và migration thành công | Đối chiếu tên/checksum; chỉ triển khai migration mới thực sự cần thiết. |
| Có bảng/dữ liệu nhưng chưa có history | Điều tra nguồn gốc, backup và thiết kế baseline không mất dữ liệu; không giả định từ empty và không đánh dấu applied khi chưa xác minh cấu trúc. |
| History thất bại/drift/checksum khác | Dừng phần thay đổi nguy hiểm, thu thập trạng thái và lập phương án forward repair; không reset hoặc xóa history. |

## 4. Initial migration đã review và áp dụng

Chỉ dùng nguồn `--from-empty` khi kiểm kê mới xác nhận database chưa có cấu trúc ứng dụng. Prisma hỗ trợ tạo script bằng `migrate diff`; phần SQL Server không biểu diễn đủ trong schema có thể được bổ sung vào migration trước khi áp dụng. [Prisma 7: bắt đầu với Migrate](https://www.prisma.io/docs/orm/v7/prisma-migrate/getting-started).

File đã áp dụng là `database/migrations/202611260001_initial_restaurant_core/migration.sql`. SQL được sinh từ schema khi database còn trống, sau đó bổ sung CHECK, filtered unique indexes và trigger bảo vệ lịch sử **trước COMMIT trong cùng transaction**, trước lần áp dụng thành công. Review không thấy DROP/TRUNCATE/DELETE hoặc thay đổi phá dữ liệu hiện hữu. `database/constraints.sql` là nguồn đã dùng để soạn migration; không chạy/nối file này thêm sau mỗi deploy.

Không dùng `--from-empty` để tạo initial thứ hai cho database hiện tại. Thay đổi schema về sau phải có migration tiến tới mới, dựa trên trạng thái đã áp dụng, và được review tác động dữ liệu. Không sửa SQL hoặc checksum của migration đã thành công.

Review các điểm sau trước khi thực thi:

- Chỉ bổ sung bảng, index, FK và CHECK phù hợp database đích. Không DROP/TRUNCATE/DELETE, thay provider, đổi cột có nguy cơ mất dữ liệu hoặc tạo lại table đang chứa dữ liệu.
- Email/phone nullable dùng filtered unique indexes khi có giá trị; unique code đặt bàn/đơn và idempotency được giữ.
- Tiền dùng `Decimal(18,0)` cho VND nguyên theo hợp đồng dự án; không Float. API xuất chuỗi số nguyên. Native type Prisma là `@db.DateTime2` không tham số, với convention lưu UTC và quy đổi nghiệp vụ `Asia/Ho_Chi_Minh`.
- FK dùng NoAction để tránh cascade cycle/multiple cascade paths; lịch sử đơn và tài chính không được xóa theo cascade.
- CHECK bao phủ giá/tiền không âm, số lượng/sức chứa/số khách dương, thời gian hợp lệ, trạng thái allowlist và quota promotion có thể kiểm chứng trên cùng hàng.
- Snapshot tên/giá món thuộc OrderItems; thay giá menu không sửa snapshot giao dịch đã chốt.
- Index theo truy vấn catalog, lịch đặt bàn, trạng thái đơn, payment event và phạm vi idempotency. Index không thay authorization hoặc luật liên bảng.

## 5. Áp dụng migration đã review

```powershell
npm run db:migrate
npm run db:status
npm run db:generate
```

`db:migrate` sử dụng workflow `prisma migrate deploy` của phiên bản local đã khóa. Không gọi Prisma latest tải ngoài lockfile. Deploy không tự seed; không kết luận seed đã chạy chỉ vì migration thành công.

Sau deploy, xác minh `_prisma_migrations` ghi đúng migration, finished_at hợp lệ và không có bản chưa xử lý. Đối chiếu mọi bảng dự kiến với sys.tables, FK với sys.foreign_keys, CHECK với sys.check_constraints và index với sys.indexes. CHECK/FK phải enabled/trusted theo thiết kế. `db:verify` kiểm tra cả số lượng seed nên chạy sau bước seed ở phần 6; không dùng việc thiếu seed để kết luận DDL thất bại.

Lần deploy đầu ngày 26/11 bị chặn với `P3019` trước khi chạy DDL: Prisma 7.10.1 đang cài yêu cầu tên provider nội bộ `mssql` trong `migration_lock.toml`. Đã kiểm kê lại và xác nhận vẫn không có bảng/history trước khi sửa riêng lock thành `provider = "mssql"`. Schema vẫn dùng `provider = "sqlserver"`, các package vẫn 7.10.1. Deploy sau đó thành công; không có migration thất bại cần xóa history, reset hoặc resolve giả.

Chạy deploy lần hai chỉ nên cho biết không còn migration pending; không tạo thêm bảng hoặc history trùng. Nếu lệnh trả lỗi, giữ nguyên trạng thái để điều tra thay vì chạy reset.

## 6. Seed và nghiệm thu SQL/API

```powershell
npm run db:seed
npm run db:seed
npm run db:verify
npm run test:db
npm run lint
npm run typecheck
npm run build
npm run test
```

Seed development cần ba password riêng trong biến `SEED_ADMIN_PASSWORD`, `SEED_STAFF_PASSWORD`, `SEED_CUSTOMER_PASSWORD`; không có password mặc định trong source. Hướng dẫn account/data demo nằm trong [SEED_DATA_GUIDE.md](SEED_DATA_GUIDE.md). Chạy hai lần phải giữ nguyên số lượng/identity và không reset password hay sửa dữ liệu người dùng đã có.

API nền tảng phải đọc SQL Server thật: categories, menu-items, menu-items/:slug, dining-areas và restaurant-tables. Kiểm tra pagination/filter/404/error bằng dữ liệu seed thật; unit fixtures/injected repository chỉ kiểm tra hợp đồng riêng, không được dùng thay bằng chứng integration. Không seed payment/order/review thành công để giả nghiệm thu.

Nếu integration test dùng database development hiện tại, các bản ghi probe phải được cô lập trong transaction rollback và có kiểm tra không còn dữ liệu test sau cùng; không cleanup bằng reset hoặc xóa dữ liệu sẵn có. Mọi test dựa fixture cần được gắn nhãn rõ.

Kết quả thực tế 26/11: 36 bảng ứng dụng, 50 foreign keys, 88 CHECK, 66 unique indexes tính cả primary key, 9 filtered indexes, 37 primary keys tính cả history và 9 trigger bảo vệ xóa lịch sử. Seed hai lần giữ cùng số lượng 113 bản ghi trên 9 nhóm. `npm run test` đạt 60 tests; `npm run test:db` đạt 30 kiểm tra SQL/API thật và nhánh mất kết nối. Các kết quả này chỉ nghiệm thu nền tảng database/catalog của PROMPT 02, chưa nghiệm thu luồng booking, auth hoặc payment.

## 7. Khi migration hoặc quyền truy cập bị lỗi

Ghi tên migration, giai đoạn thất bại, mã driver/SQL an toàn và metadata cần thiết. Không ghi raw error có thể chứa URL/password. Không sửa migration đã thành công hoặc xóa bản history để chạy lại. Khi migration thất bại giữa chừng, kiểm tra phần DDL đã commit, dữ liệu hiện hữu và trạng thái transaction; chọn forward repair hoặc quy trình resolve đã review với DBA. Không tự đánh dấu applied để che lỗi.

Tài khoản hiện tại có thể đã được cấp db_owner để phát triển. Agent không tự cấp thêm quyền server, không bật Mixed Mode, không restart SQL service và không tự tạo shadow/test database. Khi vận hành, tách migration principal có DDL trên đúng database dự án khỏi runtime principal chỉ có quyền cần thiết; điều chỉnh quyền là thao tác DBA được yêu cầu riêng.

Không cần quyền tạo database/shadow để dùng deploy các migration đã chuẩn bị. Nếu về sau dùng `migrate dev` hoặc diff từ migration history mà cần shadow, DBA phải chuẩn bị database shadow riêng, không trùng MaisonDoreeDB, và cấp quyền phù hợp một cách có chủ đích. [Prisma 7: shadow database](https://www.prisma.io/docs/orm/v7/prisma-migrate/understanding-prisma-migrate/shadow-database).

Không có tuyên bố backup/restore đã thành công trong hướng dẫn này. Chỉ đánh dấu PROMPT 02 PASS khi các kết quả thực tế trong [TEST_REPORT.md](TEST_REPORT.md) chứng minh migration, seed lặp, constraints, queries và API đã đạt; không tự chuyển PROMPT 03.
