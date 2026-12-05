# Maison Dorée — Seed development PROMPT 02

Cập nhật ngày 26/11/2026. Migration `202611260001_initial_restaurant_core` đã được áp dụng trên `MaisonDoreeDB`. Seed đã chạy hai lần thành công với cùng số lượng thực tế trong bảng dưới; không tạo dữ liệu đơn hàng, payment hoặc review.

Seed là dữ liệu minh họa cho đồ án, không phải thông tin giá, thực đơn, hình món hoặc chính sách chính thức của nhà hàng. Không tạo đơn hàng, đặt bàn, thanh toán, hoàn tiền hoặc review giả. `isDemo=true` và nhãn `DEMO_PROMPT_02` giúp nhận biết các bản ghi được tạo.

## Điều kiện chạy

- Dùng SQL Server và database `MaisonDoreeDB` đã được xác nhận; apply migration được review trước khi seed.
- `NODE_ENV=development` hoặc `test`; script từ chối production và target database khác.
- Cấu hình root `.env` cho kết nối SQL thật. Không sửa `.env.example` để đưa secret vào Git.
- Có ba biến riêng: `SEED_ADMIN_PASSWORD`, `SEED_STAFF_PASSWORD`, `SEED_CUSTOMER_PASSWORD`. Không có password mặc định trong source. Mỗi password cần tối thiểu 12 ký tự và không quá 72 byte UTF-8 để phù hợp bcrypt.
- Người vận hành nhập secret trong `.env` cục bộ, hoặc dùng giá trị ngẫu nhiên mạnh do quy trình cấu hình development tạo riêng. Không gửi giá trị vào chat, screenshot hoặc log. Các mật khẩu demo độc lập với mật khẩu SQL.

Chạy trong PowerShell từ root:

```powershell
Set-Location -LiteralPath 'C:\Users\MyPC\Documents\nhahangMaisonDoree'
npm run db:check
npm run db:seed
npm run db:seed
npm run db:verify
npm run test:db
```

Không cần chạy `db push`, `migrate reset` hoặc tạo lại database. Script seed không tự chạy migration, không cấp quyền SQL Server và không reset dữ liệu.

## Nội dung seed

| Nhóm | Số bản ghi thực tế sau seed lần 1 và lần 2 |
| --- | ---: |
| Role | 3: CUSTOMER, STAFF, ADMIN |
| User demo | 3 |
| Category | 6: Khai vị, Súp, Món Á, Món Âu, Tráng miệng, Đồ uống |
| MenuItem | 30, tên/mô tả/giá VND minh họa |
| MenuItemImage | 30, mỗi món một placeholder local |
| DiningArea | 3: Phòng thường, Sân vườn, VIP |
| RestaurantTable | 20; sức chứa 2, 4, 6 hoặc 8 |
| RestaurantHour | 7 ngày; ví dụ 11:00–22:00 theo giờ Việt Nam |
| RestaurantSetting | 11 khóa cấu hình minh họa |

Tổng cộng **113 bản ghi** trên 9 nhóm, trong 36 bảng ứng dụng. Cả hai lần seed trả exit 0; `Orders`, `Payments` và `Reviews` đều có 0 bản ghi. `db:verify` kiểm tra dữ liệu seed sau migration nên chạy sau seed, không chạy trước rồi bỏ qua lỗi thiếu dữ liệu.

Lượt kiểm tra bổ sung ngày 26/11 so sánh toàn bộ hàng trước/sau một lần seed tiếp theo: giá trị, password hash và timestamp đều giữ nguyên. Ba phép `bcrypt.compare` với secret riêng tương ứng đều đạt; chỉ xuất boolean, không xuất secret hoặc hash. Đây là bằng chứng bảo toàn dữ liệu ngoài việc số lượng không đổi.

Ảnh `/images/demo-dish.svg` do dự án tự tạo bằng SVG, nằm trong `client/public/images`; chứa chữ **DEMO · PLACEHOLDER**, không giả là ảnh món nhà hàng. API trả đường dẫn tương đối cho frontend phục vụ asset này.

Giờ phục vụ, thời lượng 120 phút, buffer sau 15 phút và phí giao hàng 0 đồng chỉ là giá trị **demo cần nhà hàng xác nhận**. Địa chỉ, điện thoại và email chính thức để `null` trong object cấu hình; không bịa thông tin liên hệ. Setting value là JSON object `{value,source}` trong cột String, phù hợp `ISJSON` của SQL Server; không dùng Prisma Json hoặc JSON scalar ở SQL Server 2019.

Tài khoản demo dùng tên miền `.invalid` dành cho địa chỉ không hoạt động:

| Vai trò | Email demo | Biến password |
| --- | --- | --- |
| ADMIN | admin@demo.maisondoree.invalid | SEED_ADMIN_PASSWORD |
| STAFF | staff@demo.maisondoree.invalid | SEED_STAFF_PASSWORD |
| CUSTOMER | customer@demo.maisondoree.invalid | SEED_CUSTOMER_PASSWORD |

Password lưu dưới dạng bcrypt cost 12; không đánh dấu email hoặc phone đã được xác minh bằng cách giả gửi OTP. Các luồng đăng nhập/xác thực đầy đủ thuộc PROMPT sau, nên bản ghi demo không tự chứng minh login UI đã hoạt động.

## Idempotency và bảo toàn dữ liệu

UUID được xác định từ namespace seed và khóa nghiệp vụ. Seed dùng một SQL transaction `SERIALIZABLE`, lấy `sp_getapplock` Exclusive với owner Transaction để tránh hai tiến trình tạo trùng. Mã trả khóa âm làm rollback.

- Bản ghi demo đã tồn tại được giữ nguyên: không reset password, role, giá, tên, ảnh hoặc thời gian cập nhật.
- Slug/code/email trùng bản ghi không thuộc seed làm script từ chối và rollback, không nhận vơ hay cập nhật tài khoản người dùng.
- Giờ hoạt động và setting đã có được giữ nguyên, gồm dữ liệu thực do người vận hành cấu hình.
- Không xóa bản ghi. Thay đổi catalog seed-data.ts không tự cập nhật dữ liệu đã tồn tại; cần thao tác quản trị được review riêng.
- Kiểm tra seed hai lần phải so sánh số lượng và dữ liệu trước/sau lần thứ hai; cùng số lượng không đủ để chứng minh password hay giá không bị đổi.

Output chỉ có trạng thái, số lượng thực đọc từ SQL Server và tên biến thiếu nếu lỗi. Không in password, hash, URL, raw driver error hoặc nội dung `.env`. Chỉ đánh dấu seed PASS sau khi lệnh chạy thực và kết quả SQL đã được xác minh trong [TEST_REPORT](TEST_REPORT.md).
