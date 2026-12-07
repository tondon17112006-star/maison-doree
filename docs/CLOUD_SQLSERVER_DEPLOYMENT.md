# SQL Server Cloud — SmarterASP.NET

Đích được cho phép: `sql8010.site4now.net` / `db_ad1e64_maisondoreedb`, SQL Server theo gói hosting. Không tạo database; không chạm `MaisonDoreeDB` local. Chưa triển khai Render/Vercel.

## Cấu hình riêng

`.env.cloud` được Git ignore; `.env.cloud.example` chỉ chứa hostname/database và chỗ trống credentials. Không chép `.env` local. Điền `DB_USER`, `DB_PASSWORD` từ hosting, bọc password có `#`/khoảng trắng bằng nháy phù hợp. TLS bắt buộc: `DB_ENCRYPT=true`, `DB_TRUST_SERVER_CERTIFICATE=false`; không tự tắt kiểm tra chứng chỉ. Không đặt `DATABASE_URL` hoặc shadow URL trong file này.

Cloud scripts chỉ parse file riêng, không merge `.env`/DB variables từ shell. Host/database phải khớp literal đích, credential file không được trỏ tới `.env`; kiểm checksum file khi gọi Prisma CLI con. `.env`, schema, migration files và root Prisma config được kiểm hash trước/sau mỗi lệnh; không kết nối SQL local.

## Quy trình PowerShell

```powershell
Set-Location -LiteralPath 'C:\Users\MyPC\Documents\nhahangMaisonDoree'
if (-not (Test-Path -LiteralPath '.env.cloud')) {
    Copy-Item -LiteralPath '.env.cloud.example' -Destination '.env.cloud'
}
notepad .env.cloud
npm run cloud:preflight
npm run cloud:migrate -- --apply --confirm 'sql8010.site4now.net/db_ad1e64_maisondoreedb'
npm run cloud:seed -- --apply --confirm 'sql8010.site4now.net/db_ad1e64_maisondoreedb'
npm run cloud:verify
npm run cloud:status
```

Chỉ chạy bước kế tiếp khi bước trước PASS. Preflight kiểm DB_NAME, phiên bản/transport SQL, quyền DDL/metadata/DML, application lock và bảng/history thực. Database có bảng unmanaged, history failed hoặc checksum khác sẽ bị chặn. Không suy ra trạng thái trống từ kết quả SSMS cũ.

`prisma.cloud.config.ts` trỏ đúng schema và migrations hiện có; wrapper dùng **Prisma Migrate Deploy 7.10.1**, không `db push`, reset, CREATE DATABASE hoặc chạy SQL rời. Hai migration giữ nguyên bytes/checksum:

1. `202611260001_initial_restaurant_core`: 36 model tables cùng FK, filtered indexes, CHECK và triggers.
2. `202612010001_review_moderation`: chỉ cập nhật CHECK/default của Reviews, giữ PUBLISHED/HIDDEN hợp lệ, default PENDING.

`database/constraints.sql` là template đã ghép vào migration đầu; 106 safeguard names được đối chiếu. **Không chạy file này thêm**. DDL lỗi/thiếu quyền/P3018: dừng, giữ history/log, xử lý với hosting; không sửa migration cũ hoặc resolve giả.

## Seed cloud an toàn

Không dùng `npm run db:seed` local: script đó khóa MaisonDoreeDB và tạo demo accounts. `database/seed-cloud.ts` chỉ lấy mảng demo từ source; không đọc dữ liệu SQL local hay secret tài khoản.

Kỳ vọng: 3 roles, 6 categories, 30 món + 30 ảnh local WebP, 3 khu vực, 20 bàn, 7 giờ tuần, 27 settings = **126 demo rows**. Users/OTP/session/OAuth/outbox/Orders/Payments/Refunds/Reviews và mọi bảng ngoài seed phải trống. Seed chạy hai lần, so sánh cả hàng/timestamp để chứng minh idempotency; không update giá trị đã tồn tại, không reset account/password.

Settings gồm defaults demo cũ cùng 9 booking policies/10 order policies đã dùng ở development. Đều `isDemo=true`; không đồng nghĩa phê duyệt production. Booking/Orders production còn chặn policies DEMO cho đến khi vận hành duyệt/cấu hình riêng. Không tự tạo ADMIN; sau này cần đăng ký/xác minh cloud và bootstrap được bảo vệ.

## Bằng chứng và trạng thái

Báo cáo chỉ chứa metadata/driver codes, không chứa password/URL đầy đủ: `artifacts/cloud-sql/` (ignored). Verify kiểm 37 bảng gồm history, FK NoAction/trusted/enabled, CHECK, filtered unique indexes, triggers bảo vệ lịch sử, 2 migration checksums, seed và health readiness bằng SQL cloud thật. HTTP readiness dùng health router hiện có trong harness local tách biệt; không phải URL API đã host.

**05/12/2026 — CLOUD_DATABASE_DEPLOYMENT=PASS:** ELOGIN đã giải quyết sau khi người dùng quote và lưu credentials; dotenv đọc đúng để đăng nhập, không in secret. Preflight SQL thật: đúng DB_NAME, server `sql8010`, SQL Server `16.0.4145.4`, TCP/SQL authentication, encrypt=true/trustServerCertificate=false, đủ quyền DDL/metadata/DML; **0 bảng/history** ngay trước migrate.

Prisma validate/migrate deploy/status **PASS**: **2 migrations** theo thứ tự, checksum nguyên bản, **37 bảng = 36 ứng dụng + history**, không pending/failed. Không chạy thêm constraints template. Verify thực có **50 FK NoAction/trusted/enabled, 88 CHECK hợp lệ, 9 filtered unique indexes, 9 history triggers** và Reviews default PENDING.

Seed lượt 1 và 2 đều **126 rows**: 3 roles, 6 categories, 30 món/30 ảnh, 3 khu vực, 20 bàn, 7 giờ tuần, 27 settings. So sánh toàn bộ seed rows/timestamps sau lần 2 **giữ nguyên**. Toàn bộ 28 bảng ngoài seed (Users/OTP/token/OAuth/outbox/Orders/Payments/Refunds/Reviews...) có **0 rows**, không sao chép dữ liệu local. Health router hiện có nối SQL cloud thật trả **HTTP 200** trong harness local; chưa có API hosting.

Bằng chứng: [preflight](../artifacts/cloud-sql/preflight-report.json), [migration](../artifacts/cloud-sql/migrate-report.json), [seed + verification](../artifacts/cloud-sql/seed-report.json), Prisma logs cùng thư mục (ignored). `.env`, root Prisma config, schema/constraints/migrations local giữ nguyên; không kết nối SQL local. 14 safeguards và targeted TypeScript/ESLint đã PASS ở lượt chuẩn bị, không chạy lại tests cũ trong lượt triển khai.

**NEXT:** trước production cần phê duyệt/cấu hình policies (hiện còn DEMO, Booking/Orders production chủ động chặn), tạo/xác minh tài khoản cloud và bootstrap ADMIN theo quy trình bảo vệ; cấu hình secrets riêng trên API host. Source cloud đi cùng đợt chuẩn bị Render 07/12, xem [trạng thái và blockers](RENDER_DEPLOYMENT.md); chưa deploy Render/Vercel.
