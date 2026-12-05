# Maison Dorée — Thiết lập trên Windows

Khảo sát 11/11/2026, cập nhật nghiệm thu registration/OTP ngày 27/11/2026. Thư mục dự án: `C:\Users\MyPC\Documents\nhahangMaisonDoree`.

Source được tiếp tục theo npm workspaces client/server. Ngày 23/11 đã khắc phục thiếu root `.env`; người dùng tự nhập `DB_PASSWORD`. Ngày 26/11, Prisma 7.10.1 tiếp tục kết nối SQL login thật tới MaisonDoreeDB; migration `202611260001_initial_restaurant_core` đã tạo 36 bảng ứng dụng, seed lặp an toàn và 5 API catalog đọc SQL thật đã đạt. Đây là bằng chứng PROMPT 01–02 đã PASS trong phạm vi tương ứng.

Ngày 27/11, code/logic registration/OTP PROMPT 03 đã qua **171 unit/contract tests, 30 regression checks và 24 auth SQL integration checks, 0 FAIL**; lint/typecheck/build PASS. Schema và migration giữ nguyên; 113 seed records không đổi sau rollback kiểm thử. **SMTP/SMS còn BLOCKED_EXTERNAL_CREDENTIALS; visual QA đầy đủ còn BLOCKED_ENVIRONMENT**. DOM/axe tests không đo được responsive layout hoặc color contrast trong jsdom. PROMPT 03 chưa được đánh dấu PASS toàn bộ; xem [TEST_REPORT.md](TEST_REPORT.md) và [AUTH_SETUP_WINDOWS.md](AUTH_SETUP_WINDOWS.md).

## 1. Kết quả khảo sát thực tế

| Hạng mục | Quan sát | Kết luận |
| --- | --- | --- |
| Hệ điều hành | Windows 11 Pro x64, `10.0.26200` | Có thể dùng môi trường Windows theo yêu cầu. |
| PowerShell | `5.1.26100.9818`; `pwsh` không có trên PATH | Dùng Windows PowerShell hiện có; không bắt buộc PowerShell 7. |
| Node.js | `v26.6.0` | Đã chạy install/generate/lint/typecheck/build/test của source hiện tại; không cần hạ Node để tiếp tục dự án này. |
| npm | `11.18.0` | `npm install` hoàn tất exit 0; dependency có lockfile. |
| Git | `2.55.0.windows.3` | Đã chạy được. Khởi tạo repo riêng trong workspace, không dùng repo cha. |
| VS Code | Có `code.cmd` trên PATH | Đã tìm thấy CLI, không sửa cấu hình editor toàn máy. |
| SQL Server | Service `MSSQLSERVER` đang chạy | Default instance; SQL Browser đang dừng không tự nó ngăn default instance. |
| SQL engine | Query .NET read-only trả `15.0.2000.5`, `RTM`, `Enterprise Evaluation Edition (64-bit)` | Xác nhận SQL Server 2019 bằng truy vấn engine, không chỉ suy đoán registry. |
| SQL authentication | 23/11: `IsIntegratedSecurityOnly=0` | SQL Authentication đã được cấu hình; login maison_doree_dev tồn tại, không disabled/locked. Agent không đổi security mode. |
| Kết nối khảo sát | .NET `System.Data.SqlClient`, Windows integrated; query Shared memory và TCP đều thành công, `encrypt_option=TRUE` | Query engine read-only đã đạt; chưa phải bằng chứng Prisma/adapter runtime chạy được. |
| TCP 1433 | Query SQL tới `tcp:localhost,1433` trả `net_transport=TCP`, `local_tcp_port=1433` | Đã xác minh SQL qua TCP bằng Windows identity; probe local dùng `TrustServerCertificate=True`, chưa kiểm chứng chain chứng chỉ production. |
| Database dự án | 23/11: MaisonDoreeDB tồn tại; query Prisma xác minh DB_NAME và ORIGINAL_LOGIN | SQL login maison_doree_dev đã truy vấn đúng DB; agent không tạo database hoặc thay đổi quyền. |
| Prisma Windows integrated | Adapter 7.10.1 thử URL `integratedSecurity=true` không password tới `master` | Thất bại `ELOGIN`, `Login failed for user ''`; không tự dùng Windows identity hiện tại. |
| API/frontend | 26/11: API 3000, Vite 5173; health/readiness và 5 catalog API thật HTTP 200 | Strict smoke và mã Axios frontend đều nhận DB connected. Thiếu credential/mất kết nối vẫn phải trả readiness 503. |
| SSMS | `20.2.37.0`, cài tại Program Files (x86), không trên PATH | Có thể mở SSMS từ Start menu. |
| sqlcmd | Có executable, chạy query thất bại exit 1 vì thiếu Microsoft ODBC Driver 17 | Cần sửa bộ công cụ sqlcmd/ODBC; lỗi này không chứng minh SQL engine dừng. |
| ODBC SQL drivers | Có SQL Server Native Client/RDA 11; chưa thấy ODBC 17/18 | Không tương đương dependency ODBC 17 mà sqlcmd hiện tại yêu cầu. |
| Docker | Không có trên PATH | Tùy chọn, không bắt buộc khi dùng SQL Server Windows đang có. |
| Credentials | Runtime DB đọc DB_USER/DB_PASSWORD từ root .env; mẫu cấu hình không giữ bí mật | SQL login đã được kiểm tra; các dịch vụ nghiệp vụ bên ngoài vẫn chưa nghiệm thu. Không in giá trị credential. |

Kết nối .NET Windows Authentication thành công chỉ chứng minh SQL engine/TCP dùng được với identity đó; không thay cho kết quả của Prisma runtime. Các phép kiểm tra và kết quả lệnh nằm trong [TEST_REPORT.md](TEST_REPORT.md).

## 2. Node, dependency và cài đặt công cụ Windows

Máy hiện tại dùng **Node 26.6.0**, npm **11.18.0**, TypeScript **5.9.3**. Metadata package `prisma@7.10.1` đã đối chiếu cho phép Node `^20.19 || ^22.12 || >=24.0`; Node 26.6.0 đáp ứng và đã vượt các kiểm tra thực tế nêu trên. Nhận định khảo sát PROMPT 00 dựa vào bảng version cũ được thay bằng package engines và kết quả của phiên bản đã khóa. Root `package.json` khai báo Node `^24.11.0 || ^26.0.0`, npm `>=11`; không tự gỡ hoặc đổi Node toàn máy.

Vite **8.3.8**, React **19.3.1**, Tailwind **4.3.5**, Express **5.3.0** và các dependency đã được khóa trong manifests/lockfile. Tailwind dùng plugin Vite, không dùng lệnh `tailwindcss init` của quy trình cũ. Khi đổi phiên bản cần kiểm lại engines, peer dependency và các lệnh nghiệm thu. [Vite Getting Started](https://vite.dev/guide/), [Tailwind với Vite](https://tailwindcss.com/docs/installation/using-vite).

`prisma`, `@prisma/client` và `@prisma/adapter-mssql` đều pin **7.10.1**. Root dùng `prisma.config.ts` (tên được CLI 7 hỗ trợ), schema `database/schema.prisma`, client generate vào `server/src/generated/prisma`. Schema hiện có 36 model và một initial migration đã áp dụng. Generate/validate riêng không tạo bảng hoặc xác minh login SQL. Không chạy lệnh nâng `@latest` sang major 8. [Prisma SQL Server quickstart v7](https://www.prisma.io/docs/v7/prisma-orm/quickstart/sql-server), [Prisma release status](https://www.prisma.io/docs/orm/release-status).

Nếu chuẩn bị **máy Windows mới**, tải và cài thủ công từ nguồn chính thức:

1. [Node.js cho Windows](https://nodejs.org/en/download): chọn Windows Installer `.msi` phù hợp kiến trúc, sau cài mở lại PowerShell và chạy `node --version`, `npm --version`. Máy hiện tại đã có Node chạy được nên không cần cài lại.
2. [SQL Server trên Windows](https://learn.microsoft.com/en-us/sql/database-engine/install-windows/install-sql-server?view=sql-server-ver17): chọn edition phù hợp mục đích học tập/phát triển và yêu cầu hệ thống, cài Database Engine, ghi lại instance và tài khoản quản trị Windows. Không tạo instance mới hoặc nâng cấp đè instance hiện hữu chỉ để xử lý login của dự án.
3. [SSMS](https://learn.microsoft.com/en-us/ssms/install/install): tải installer Microsoft, cài rồi mở từ Start menu. SSMS là công cụ quản trị riêng; cài SSMS không đồng nghĩa đã có Database Engine.

Các installer trên không được agent tải/chạy trong phiên này. Không dùng script Bash hoặc thay đổi security mode tự động.

## 3. Các thao tác có thể thực hiện ngay

Cấu trúc đang dùng ngay trong workspace hiện tại, không tạo thêm thư mục `maison-doree` lồng bên trong:

```text
nhahangMaisonDoree/
  client/       React/Vite; components, layouts, pages, services, hooks, contexts
  server/       Express; routes, controllers, services, middlewares, validators, config
  database/     schema.prisma, constraints.sql, migrations, seed và ERD
  docs/
  scripts/
  package.json  npm workspaces: client, server
  prisma.config.ts
  .env.example
```

Các lệnh chỉ đọc dưới đây chạy từ đúng workspace:

```powershell
Set-Location -LiteralPath 'C:\Users\MyPC\Documents\nhahangMaisonDoree'
node --version
npm --version
git --version
Get-Service -Name MSSQLSERVER
Get-Command sqlcmd -ErrorAction SilentlyContinue
Get-OdbcDriver | Where-Object Name -Match 'SQL Server'
Test-NetConnection -ComputerName localhost -Port 1433
```

`Test-NetConnection` không kiểm tra đăng nhập, database hay Prisma. Không chạy `migrate reset`, `db push`, `DROP DATABASE` hoặc seed không rõ nguồn trên database đang chứa dữ liệu. Seed development của dự án là thao tác explicit, insert-only và được kiểm thử bảo toàn bản ghi có sẵn; không tự chạy khi API khởi động.

Nếu cần cấu hình local, người vận hành sao chép mẫu thành `.env` **chỉ khi chưa có file** rồi điền secrets riêng, không commit:

```powershell
if (-not (Test-Path -LiteralPath '.env')) {
    Copy-Item -LiteralPath '.env.example' -Destination '.env'
}
```

Không đưa giá trị secret vào screenshot, log hoặc chat. `VITE_*` sẽ được đưa vào bundle trình duyệt, chỉ chứa URL công khai; mọi secret phải thuộc API/worker.

### Phân biệt .env và .env.example

Tệp runtime là **root .env**, không phải .env.example hoặc server/.env. Cả backend và scripts/check-database.ts dùng chung loader từ server/src/config/env.ts, độc lập cwd và dùng cùng đường dẫn khi chạy bản build. Không tự chuyển sang tệp mẫu khi .env bị thiếu.

Runtime bắt buộc **DB_USER và DB_PASSWORD**; DB_SERVER/DB_PORT/DB_NAME có giá trị mặc định nhưng phải đúng đích bạn cần. Trường hợp hiện tại: DESKTOP-LA2KHPI, 1433, MaisonDoreeDB, maison_doree_dev. `DATABASE_URL` là tùy chọn cho Prisma CLI: nếu có thì được ưu tiên, nếu trống helper dựng URL trong bộ nhớ từ cùng nhóm `DB_*`. Không cần nhập lại mật khẩu vào URL khi helper hỗ trợ giá trị hiện tại. `db:check` và HTTP readiness dùng cấu hình adapter `DB_*`; hai cấu hình phải cùng đích.

Nếu thiếu bí mật: mở .env bằng editor, điền DB_PASSWORD rồi Ctrl+S; không gửi mật khẩu qua chat và không nhập vào .env.example. Nếu có # hoặc khoảng trắng, dùng cú pháp quoted value phù hợp dotenv. Không trim hoặc thay đổi mật khẩu thật. Khởi động lại backend sau khi lưu, vì env được parse một lần lúc import; không tự dừng tiến trình ngoài dự án.

Chạy **npm run db:check tại root**: kết quả nêu envFile, envFileLoaded, tên biến thiếu; khi lỗi SQL chỉ có mã driver/số lỗi được lọc, không raw message/URL. ELOGIN/18456 chỉ ra lỗi đăng nhập; 4060/916 chỉ ra database/quyền truy cập; 229 là quyền query. Không cần gửi giá trị secret để chẩn đoán các mã này.

## 4. Gỡ chặn kết nối SQL Server trong PROMPT 01

### 4.1. Windows Authentication đã được thử

Default instance là MSSQLSERVER, TCP DESKTOP-LA2KHPI:1433. Lần khảo sát Windows integrated bằng .NET thành công; thử passwordless qua adapter 7.10.1 trước đây thất bại. Kết nối runtime hiện tại đã thành công bằng SQL login được cấp và bí mật trong .env, không dùng workaround Windows integrated. Adapter import driver Tedious và tự tạo pool; không tự chuyển sang mssql/msnodesqlv8 chỉ bằng cờ trustedConnection. [node-mssql về driver và authentication](https://tediousjs.github.io/node-mssql/).

Tedious có NTLM với `domain`, `userName`, `password` được cấp riêng; đây không phải SSPI không password. Chế độ NTLM chưa được triển khai/cấu hình trong source hiện tại và chưa có credential để thử. Không thêm `trustedConnection=true` vào config mặc định rồi coi là đã chuyển sang native driver. [Microsoft về Windows authentication/NTLM](https://learn.microsoft.com/el-gr/sql/connect/node-js/step-3-proof-of-concept-connecting-to-sql-using-node-js?view=sql-server-linux-2017).

### 4.2. Các bước quản trị thủ công để dùng SQL login riêng

Ở máy hiện tại SQL Authentication/database/login đã được người dùng chuẩn bị và query đã đạt; không cần chạy lại các bước tạo mới. Phần dưới là tham chiếu cho máy khác hoặc khi cấu hình lại có chủ đích. Agent không tạo database/login, đổi security mode, cấp thêm quyền hoặc restart SQL Server; DDL bảng của PROMPT 02 đã được review và áp dụng bằng migration.

1. Kết nối `localhost` bằng **Windows Authentication** và xác nhận đúng instance/quyền quản trị. Kiểm tra Databases; chỉ tạo **MaisonDoreeDB** bằng `Databases → New Database` nếu chưa tồn tại. Nếu đã có, giữ nguyên dữ liệu và quyền, không xóa/tạo lại.
2. Nếu instance khác chỉ cho Windows Authentication, quản trị viên chủ động quyết định có cho phép Mixed Mode hay không. Nếu được cho phép: Server Properties → Security → SQL Server and Windows Authentication mode, sau đó lên kế hoạch restart dịch vụ để cấu hình có hiệu lực; không đổi mode hoặc restart khi chưa được phép. Máy hiện tại đã cho SQL Authentication, không cần lặp bước này. [Microsoft tạo login](https://learn.microsoft.com/en-us/sql/relational-databases/security/authentication-access/create-a-login?view=sql-server-ver17).
3. Mở `Security → Logins → New Login`, tạo login riêng cho runtime, ví dụ tên `maison_doree_runtime`; chọn SQL Server authentication. **Tự nhập mật khẩu riêng trong dialog**, bật password policy và quản lý rotation theo chính sách. Không dùng `sa`, không lưu password trong script/source, không gửi password vào chat.
4. Trong `User Mapping`, map login đó vào **MaisonDoreeDB** thành database user riêng. Runtime cần quyền đúng bảng/thao tác, không cần `sysadmin`, `db_owner` hoặc quyền tạo database. Tài khoản development hiện tại đã có db_owner trước phiên migration; agent không cấp/thay quyền đó. DBA tách tài khoản migration và runtime ít quyền trước vận hành, theo các route/procedure thực sự cần dùng.
5. Tài khoản migration có DDL chỉ trên database dự án. `migrate deploy` hiện tại không dùng shadow. Khi workflow về sau cần shadow/test chuyên dụng, chúng phải tách khỏi MaisonDoreeDB và dữ liệu người dùng; không dùng database ứng dụng làm shadow.
6. Điền `.env` root cục bộ: `DB_SERVER`, `DB_PORT`, **`DB_NAME=MaisonDoreeDB`**, `DB_USER`, `DB_PASSWORD`, `DB_ENCRYPT`, `DB_TRUST_SERVER_CERTIFICATE`. Có thể để `DATABASE_URL` trống để helper dựng từ `DB_*`; nếu cấu hình riêng thì phải đúng server/port/database/login của CLI, không trỏ database khác API. Lưu file riêng tư, giữ nguyên `.env.example` không secret.
7. Chạy lại `npm run db:check` và readiness sau khi khởi động lại API. Chỉ ghi DB PASS khi Prisma thật chạy SELECT thành công; kết nối SSMS/.NET thành công không thay điều kiện này.

Mẫu dưới đây để người vận hành điền giá trị thật trong `.env` riêng; `DATABASE_URL` để trống cho helper dựng trong bộ nhớ:

```dotenv
DATABASE_URL=
DB_SERVER=localhost
DB_PORT=1433
DB_NAME=MaisonDoreeDB
DB_USER=
DB_PASSWORD=
DB_ENCRYPT=true
DB_TRUST_SERVER_CERTIFICATE=true
```

Password trong `DB_PASSWORD` là giá trị gốc theo cú pháp dotenv; không trim password. Nếu helper từ chối credential chứa ngoặc nhọn hoặc xuống dòng, cấu hình URL riêng theo quy tắc connector thay vì thử escape đoán rồi in URL ra log. Không giả định percent-encoding cho mọi trường hợp hoặc nối chuỗi tùy tiện. [Prisma SQL Server connection details](https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/sql-server).

### 4.3. TCP/IP, SQLEXPRESS và certificate

- Với instance hiện tại đã xác minh TCP 1433, dùng `DB_SERVER=localhost`, `DB_PORT=1433`; không cần SQL Browser để kết nối qua cổng cố định.
- Nếu máy dùng **SQLEXPRESS**, xem `SQL Server Configuration Manager → SQL Server Network Configuration → Protocols for SQLEXPRESS → TCP/IP → IP Addresses`. Người quản trị xác nhận TCP đã bật và chọn cổng TCP cố định phù hợp; khi đổi port/protocol phải lên kế hoạch restart instance đó. Không mặc định SQLEXPRESS luôn dùng 1433 và không mở firewall/đổi service tự động.
- Cấu hình runtime theo host và cổng đã xác nhận, ví dụ `DB_SERVER=localhost`, `DB_PORT=<cong_da_xac_nhan>` và cùng địa chỉ trong `DATABASE_URL`. Không đặt `DB_SERVER=localhost\SQLEXPRESS` đồng thời giả định cổng của instance khác. Cổng cố định giúp tránh phụ thuộc Browser/instance discovery.
- Dev local với chứng chỉ self-signed: giữ `DB_ENCRYPT=true`, cho phép `DB_TRUST_SERVER_CERTIFICATE=true`. Production phải `DB_ENCRYPT=true`, `DB_TRUST_SERVER_CERTIFICATE=false` và chứng chỉ hợp lệ; validation của server từ chối cấu hình production bỏ xác minh chứng chỉ. Không tắt TLS để chữa lỗi login.

Connector và adapter được mô tả trong [Prisma SQL Server v7](https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/sql-server). Shadow phải tách khỏi datasource chính; Prisma cảnh báo dùng chung URL có thể xóa dữ liệu. [Prisma shadow database](https://www.prisma.io/docs/orm/v7/prisma-migrate/understanding-prisma-migrate/shadow-database).

Sau khi sửa dependency ODBC/sqlcmd bằng bản Microsoft phù hợp, kiểm tra read-only qua TCP bằng Windows identity:

```powershell
sqlcmd -S 'tcp:localhost,1433' -E -C -d master -l 8 -b -Q "SET NOCOUNT ON; SELECT SERVERPROPERTY('ProductVersion') AS ProductVersion;"
```

`-C` chỉ dành cho tin cậy chứng chỉ local ở bước khảo sát; production cần chain chứng chỉ hợp lệ. Chỉ có `sqlcmd.exe` chưa đủ: bản hiện tại đã lỗi do ODBC 17 bị thiếu; cài ODBC 18 không tự bảo đảm executable cũ tìm được driver 17. Cập nhật đúng bộ công cụ và kiểm tra lại, hoặc dùng SSMS/.NET read-only để chẩn đoán. [Microsoft sqlcmd utility](https://learn.microsoft.com/en-us/sql/tools/sqlcmd/sqlcmd-utility?view=sql-server-ver17), [Microsoft ODBC Driver for SQL Server](https://learn.microsoft.com/en-us/sql/connect/odbc/download-odbc-driver-for-sql-server?view=sql-server-ver17).

## 5. Ma trận cấu hình dịch vụ ngoài

SQL runtime và code registration/OTP/outbox đã có; JWT/session, Google và các integration nghiệp vụ khác trong bảng vẫn theo giai đoạn tương ứng. SMTP/Twilio đã có adapter thật nhưng thiếu credential để nghiệm thu gửi. Các cờ integration mặc định tắt trong `.env.example`; đặt cờ true không tự hoàn tất integration. Chỉ bật khi có đủ cấu hình thật và luôn phân biệt QUEUED, provider acceptance và bằng chứng người nhận.

| Dịch vụ | Biến mẫu cần điền | Việc người vận hành cần chuẩn bị | Cổng nghiệm thu |
| --- | --- | --- | --- |
| SQL Server | Nhóm `DB_*`; `DATABASE_URL` tùy chọn; shadow/test URL khi workflow cần | Đúng database development, account runtime/migration, port/TLS, quyền đã kiểm tra; shadow/test chuyên dụng tách biệt khi cần | Migration + query/constraints/API thật đã đạt ở PROMPT 02; concurrency nghiệp vụ và môi trường test riêng theo các PROMPT sau. |
| OTP/capability/outbox | `AUTH_OTP_HMAC_KEY`, `AUTH_VERIFICATION_TOKEN_KEY`, `OUTBOX_ENCRYPTION_KEY`, `OUTBOX_KEY_ID` | Ba khóa ngẫu nhiên 32 byte base64 độc lập; nhãn key riêng; không rotate khi còn envelope pending | Logic HMAC/capability/AEAD, OTP replay và SQL rollback đã kiểm thử; external delivery vẫn phải nghiệm thu riêng. |
| JWT/session tương lai | `JWT_ACCESS_SECRET`, `REFRESH_TOKEN_HMAC_SECRET` | Khóa độc lập, rotation và thu hồi phiên theo PROMPT 04 | Chưa triển khai login/refresh; registration OTP không cấp JWT/session. |
| Email | `MAIL_ENABLED`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | SMTP được phép gửi, địa chỉ From/domain xác minh, mailbox nhận test do người vận hành kiểm soát | Hiện BLOCKED_EXTERNAL_CREDENTIALS; provider acceptance không chứng minh OTP đã vào inbox hoặc được nhập trên React. |
| Google | `GOOGLE_ENABLED`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` | OAuth web client, consent screen, test users, redirect URI chính xác | Login thật, state/PKCE, sai callback và account linking kiểm tra. |
| SMS Twilio | `SMS_ENABLED`, `SMS_PROVIDER=twilio`, `SMS_ACCOUNT_SID`, `SMS_AUTH_TOKEN`, `SMS_FROM` | Tài khoản Twilio, sender được phép và số nhận thử do người vận hành kiểm soát | Adapter đã có; credentials còn thiếu nên BLOCKED_EXTERNAL_CREDENTIALS, chưa có bằng chứng nhận SMS thật. |
| VNPay | `VNPAY_ENABLED`, `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`, `VNPAY_PAYMENT_URL`, `VNPAY_QUERY_URL`, `VNPAY_REFUND_URL`, `VNPAY_RETURN_URL`, `VNPAY_IPN_URL` | Merchant sandbox, URL return/IPN, credential merchant riêng | Giao dịch sandbox và IPN thật, chữ ký/số tiền/reference/retry đạt. |
| MoMo | `MOMO_ENABLED`, `MOMO_PARTNER_CODE`, `MOMO_ACCESS_KEY`, `MOMO_SECRET_KEY`, `MOMO_CREATE_URL`, `MOMO_QUERY_URL`, `MOMO_REFUND_URL`, `MOMO_REDIRECT_URL`, `MOMO_IPN_URL` | Merchant test, ứng dụng/tài khoản test, callback public | Tạo giao dịch + IPN/query thật, dedup và chữ ký đạt. |
| Tiền mặt/POS/chuyển khoản | Thông tin tài khoản nhận tiền/chính sách đối soát sẽ cấu hình tại bước thanh toán | Máy POS hoặc tài khoản ngân hàng thực tế, người chịu trách nhiệm xác nhận, chứng từ | Chỉ STAFF/ADMIN xác nhận với audit; khách tự báo đã trả không đổi payment sang thành công. |
| Upload | `UPLOAD_DIR`, `MAX_UPLOAD_BYTES` | Thư mục ghi được ngoài webroot; quota, backup media; storage production nếu có | Giới hạn, magic bytes, quyền tải chứng từ và traversal test đạt. |

### SMTP

SMTP TLS phải khớp provider: thường port 465 với `secure=true`, hoặc port 587 dùng STARTTLS. Dùng `transporter.verify()` để kiểm tra kết nối/xác thực nhưng vẫn cần gửi và nhận một email thật; verify không chứng minh quyền From hoặc khả năng vào hộp thư. Có thể dùng SMTP sink để kiểm tra template nội bộ, song nghiệm thu tích hợp email vẫn cần mailbox thật. [Nodemailer SMTP transport](https://nodemailer.com/smtp).

### Google

Callback dev đề xuất và dùng trong mẫu: `http://localhost:3000/api/v1/auth/google/callback`; phải đăng ký chính xác trong Google Cloud Console, gồm scheme, host, port, path. Production cần callback HTTPS của API production. Scope đăng nhập chỉ `openid email profile`; không xin quyền Google Drive/Gmail. Client secret ở backend; authorization code không được ghi log hay chuyển cho trang không tin cậy. [Google OAuth web server](https://developers.google.com/identity/protocols/oauth2/web-server).

### SMS

PROMPT 03 đã có abstraction gửi OTP và adapter Twilio REST qua HTTPS. Giữ `SMS_ENABLED=false` khi chưa có `SMS_PROVIDER=twilio`, `SMS_ACCOUNT_SID`, `SMS_AUTH_TOKEN` và `SMS_FROM` hợp lệ. API không dùng test provider trong production; thiếu cấu hình trả 503 với tên biến cần bổ sung. Test provider chỉ chứng minh logic trong automated tests, không làm SMS delivery chuyển PASS. Cấu hình sender/recipient, giới hạn và cách kiểm thử thật ở [AUTH_SETUP_WINDOWS.md](AUTH_SETUP_WINDOWS.md).

### VNPay và MoMo

IPN phải là URL backend public mà provider truy cập được; localhost không nhận IPN Internet trực tiếp. Khi test local, cần một endpoint HTTPS/tunnel đã được người vận hành cấu hình và đăng ký đúng merchant; không tự công khai máy ở PROMPT 00. Return URL là trang điều hướng, không thay thế IPN/query xác minh ở server.

Adapter VNPay phải xây chuỗi ký/encoding đúng hợp đồng merchant hiện hành, chuyển đơn vị tiền chính xác, kiểm tra response code cùng transaction status. Adapter MoMo tách `requestId`/`orderId`, ký HMAC theo từng API, validate IPN và đối chiếu amount/partner/reference. Không dùng credential mẫu công khai. Khi thiếu credentials, test chữ ký bằng fixture chỉ chứng minh mã xử lý nội bộ; thanh toán end-to-end vẫn BLOCKED. [VNPay tài liệu tích hợp](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html), [VNPay thuật toán kiểm tra](https://sandbox.vnpayment.vn/apis/docs/chuyen-doi-thuat-toan/changeTypeHash.html), [MoMo thanh toán thông thường](https://developers.momo.vn/v3/vi/docs/payment/api/wallet/onetime/).

## 6. Cấu hình ứng dụng hiện tại và cấu hình dành cho giai đoạn sau

| Biến | Giá trị mẫu | Lưu ý |
| --- | --- | --- |
| `API_HOST` | `127.0.0.1` | Bind local của API; không tự mở ra mạng ngoài. |
| `API_PORT` | `3000` | Port Express hiện tại; Socket.IO chưa triển khai. |
| `WEB_ORIGIN` | `http://localhost:5173` | CORS allowlist và kiểm tra Origin; production thay theo domain. |
| `API_PUBLIC_URL` | `http://localhost:3000` | Tạo callback/link server; không suy ra từ Host header tùy ý. |
| `VITE_API_URL` | `http://localhost:3000/api/v1` | Axios dùng URL này; Vite đã cấu hình `envDir` về root. Đổi env cần restart Vite/build lại. |
| `DB_SERVER` / `DB_PORT` | `localhost` / `1433` | Host/cổng TCP đã xác minh cho default instance hiện tại. |
| `DB_NAME` | `MaisonDoreeDB` | Tên database runtime; `DATABASE_URL` của CLI phải trỏ cùng database. |
| `DB_ENCRYPT` / `DB_TRUST_SERVER_CERTIFICATE` | `true` / `true` | Giá trị dev local; production bắt buộc `true` / `false`. |
| `VITE_SOCKET_URL` | `http://localhost:3000` | Dành cho giai đoạn tracking; chưa có Socket.IO ở PROMPT 01. |
| `TZ` | `UTC` | Convention tiến trình; không thay timezone máy người dùng. |
| `BUSINESS_TIME_ZONE` | `Asia/Ho_Chi_Minh` | Mọi lịch và báo cáo theo giờ Việt Nam. |
| `BOOKING_DURATION_MINUTES` | `120` | Đề xuất, cần xác nhận trước nghiệm thu nghiệp vụ. |
| `SESSION_COOKIE_SECURE` | `false` | Chỉ dev HTTP; bắt buộc true khi production HTTPS. |
| `UPLOAD_DIR` | `var/uploads` | Resolve an toàn từ root cấu hình; không dùng đường dẫn người dùng. |
| `MAX_UPLOAD_BYTES` | `5242880` | Mẫu 5 MiB; chính sách cuối xác nhận ở PROMPT 14. |

Giờ mở cửa, ngày nghỉ, phí giao hàng, thời hạn hủy và thời lượng giữ chỗ chưa được cung cấp; đưa vào dữ liệu cấu hình có validation ở các giai đoạn tương ứng, không hardcode như một thông tin nhà hàng đã biết.

## 7. Cài dependency, chạy và kiểm tra source hiện có

Mở PowerShell tại root. Không xóa project, tạo lại scaffold hoặc ghi đè file `.env` hiện có. Cài dependency từ các manifest đã pin và lockfile:

```powershell
Set-Location -LiteralPath 'C:\Users\MyPC\Documents\nhahangMaisonDoree'
npm install
npm run lint
npm run typecheck
npm run build
npm run test
npm run db:validate
npm run db:generate
```

Các lệnh đã chạy đạt trên Node 26.6.0/npm 11.18.0. Ngày 27/11 có **171 unit/contract tests** (client 50, server 121); gồm 6 DOM/axe tests có 0 violations trong phạm vi jsdom, không đo color contrast/layout. **30 regression SQL/API checks** chạy riêng bằng `npm run test:db`, **24 auth SQL integration checks** bằng `npm run test:auth:db`; provider kiểm thử của auth được gắn nhãn, không thay bằng chứng SMTP/SMS thật. Tổng 225 checks PASS, 0 FAIL. `postinstall` tự generate Prisma Client nhưng không migrate/seed/database write. Khi dựng dependency theo lockfile có thể dùng npm ci thay npm install. Audit hiện 0 vulnerabilities. Build còn cảnh báo JS chunk 751.90 kB, gzip 228.85 kB; giữ technical debt này và chưa báo visual QA đầy đủ PASS.

Chạy đồng thời API và web, giữ cửa sổ PowerShell này mở:

```powershell
npm run dev
```

URL local: frontend `http://localhost:5173`, đăng ký `/dang-ky`, xác thực `/xac-thuc`, trang kiểm tra kết nối `/he-thong`; API health `http://127.0.0.1:3000/api/v1/health`. Frontend dùng Axios/TanStack Query thật. Cổng Vite dùng strict mode; nếu cổng bị chiếm cần xác định tiến trình cũ hoặc chọn cấu hình phù hợp, không tự dừng tiến trình không thuộc dự án.

Trong **PowerShell thứ hai**, chạy các phép kiểm tra thật:

```powershell
Set-Location -LiteralPath 'C:\Users\MyPC\Documents\nhahangMaisonDoree'
Invoke-RestMethod -Uri 'http://localhost:3000/api/v1/health'
try {
    Invoke-RestMethod -Uri 'http://localhost:3000/api/v1/health/ready' -ErrorAction Stop
} catch {
    if ($_.Exception.Response) {
        [int]$_.Exception.Response.StatusCode
    } else {
        throw
    }
}
npm run check:smoke
npm run check:client-api
npm run db:check
```

- Health trả HTTP 200 và `data.status=ok` khi Express đang chạy; nó không khẳng định DB sẵn sàng.
- Readiness chỉ trả HTTP 200/data.status=ready sau khi Prisma chạy SELECT thật. Trạng thái đã xác minh lại ngày 26/11 là **HTTP 200, database=connected**. Khi mất cấu hình sẽ là 503 DATABASE_NOT_CONFIGURED kèm tên biến thiếu; khi lỗi driver/query là 503 DATABASE_UNAVAILABLE kèm mã lỗi an toàn nếu có.
- `check:smoke` kiểm tra Vite/Express/CORS thật và in riêng DB BLOCKED nếu readiness 503. Muốn coi DB là điều kiện bắt buộc của smoke, chạy `npm run check:smoke -- --require-db`.
- `check:client-api` nạp chính mã dịch vụ Axios của client qua Vite và gọi Express đang chạy, xác minh response bằng Zod; không có mock API. Lệnh này không kiểm tra browser render hoặc responsive visual.
- `db:check` dùng cùng Prisma singleton với API, không cần API đang mở. Khi thiếu cấu hình nó in JSON `status=BLOCKED`, trả exit code 2 với tsx 4.23.15 hiện tại. Phiên bản runner cũ từng truyền npm exit 1; cả hai đều là lỗi chặn, không phải SQL PASS.
- `Ctrl+C` ở cửa sổ `npm run dev` dừng cả hai workspace. Để kiểm tra backend đã build, dừng dev trước rồi chạy `npm run start --workspace @maison-doree/server`; không chạy hai API trên cùng cổng.

### Workflow database PROMPT 02 đã có

```powershell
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

`db:migrate` dùng local CLI 7.10.1 với `migrate deploy`, kiểm tra đúng target/history/checksum và SQL pending trước khi triển khai. Database hiện đã up to date với migration `202611260001_initial_restaurant_core`; không tạo initial thứ hai hoặc sửa migration đã áp dụng. `migration_lock.toml` dùng provider nội bộ `mssql` do CLI đang cài yêu cầu, còn schema datasource vẫn `sqlserver`. Không chạy SQL constraints riêng sau deploy. Quy trình lỗi P3019 và review an toàn được ghi trong [DATABASE_MIGRATION_GUIDE](DATABASE_MIGRATION_GUIDE.md).

Seed chỉ dùng development/test, cần ba password riêng tối thiểu 12 ký tự trong `.env`: `SEED_ADMIN_PASSWORD`, `SEED_STAFF_PASSWORD`, `SEED_CUSTOMER_PASSWORD`; không có mật khẩu mặc định trong source. Không đưa giá trị vào chat/log. Hai lần seed giữ cùng 113 bản ghi: 3 roles, 3 users, 6 categories, 30 món, 30 ảnh placeholder, 3 khu, 20 bàn, 7 giờ, 11 settings; không tạo giao dịch giả. `db:verify` kiểm tra cả dữ liệu seed nên chạy sau seed. Chi tiết account/demo trong [SEED_DATA_GUIDE](SEED_DATA_GUIDE.md).

`test:db` hiện yêu cầu development/test và xác minh đích MaisonDoreeDB, dùng SQL thật với các probe được rollback trong transaction, kiểm tra không lưu rác test; không có cleanup/reset dữ liệu có sẵn. Các API chỉ đọc được đối chiếu với seed thật. Nhánh mất kết nối dùng adapter thật tới cổng local đóng, không dừng SQL Server hay sửa `.env`. Không áp dụng cách này cho kiểm thử phá hủy hoặc cạnh tranh lớn: các bộ đó cần `TEST_DATABASE_URL` trỏ database test chuyên dụng và account riêng. Test provider dùng sandbox, không thanh toán thật nếu chưa có yêu cầu.

Không để `npx` tự tải Prisma major mới khi chưa có local CLI. Không dùng `migrate reset`, `db push`, DROP, xóa history hoặc giả đánh dấu migration applied để xử lý lỗi.

### Workflow registration/OTP PROMPT 03

```powershell
npm run test:auth:db
npm run auth:delivery:check
npm run auth:outbox
```

`test:auth:db` dùng SQL Server thật và rollback dữ liệu test, kiểm tra HMAC/AEAD/lease thật với provider kiểm thử được gắn nhãn. Có kiểm tra applock bằng hai connection độc lập; đây không phải bằng chứng SMTP/SMS đã gửi thật. `auth:delivery:check` hiện trả `BLOCKED_EXTERNAL_CREDENTIALS` và exit khác 0: SMTP thiếu `MAIL_ENABLED`, `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`; SMS thiếu `SMS_ENABLED`, `SMS_PROVIDER`, `SMS_ACCOUNT_SID`, `SMS_AUTH_TOKEN`, `SMS_FROM`. Không in giá trị để chẩn đoán.

`auth:outbox` chạy một batch worker có retry hữu hạn. Lượt nghiệm thu có `processed=0`, nên PASS của lệnh chỉ chứng minh batch rỗng xử lý được, không có email/SMS đã gửi. API register/resend trả QUEUED ngay sau commit; worker xử lý sau, status mới cập nhật SENT/FAILED/EXPIRED. SENT là provider acceptance, không phải bằng chứng delivered. Đọc [AUTH_SETUP_WINDOWS.md](AUTH_SETUP_WINDOWS.md) trước khi bật SMTP/Twilio hoặc gửi tới địa chỉ nhận thử; không tạo credentials giả hay sửa verifiedAt bằng SQL để thay OTP.

## 8. Điều kiện chuyển giai đoạn

- Toolchain, build, typecheck, lint, unit/HTTP contract tests và API/frontend startup đã được kiểm tra; kết quả không thay cho nghiệm thu kết nối DB.
- **PROMPT 01 đã PASS cổng nền tảng**: query SQL thật, HTTP readiness, strict smoke/Axios và các kiểm tra source đạt; visual QA vẫn chưa được tuyên bố hoàn thành.
- **PROMPT 02 đã đạt cổng database/catalog**: 36 bảng ứng dụng + history, migration đúng một bản, seed lặp bảo toàn dữ liệu, 5 API SQL thật, readiness 200 và 30 kiểm tra tích hợp PASS. Schema giữ nguyên trong PROMPT 03; các luồng order/payment vẫn chưa triển khai.
- **PROMPT 03 code/logic PASS, nghiệm thu toàn bộ còn BLOCKED**: đăng ký/OTP/recovery/outbox và DOM tests đã đạt; SMTP/SMS thiếu credentials, visual desktop/mobile chưa đủ bằng chứng. Không tự chuyển PROMPT 04. Google client chỉ thuộc nghiệm thu Google ở PROMPT 04.
- PROMPT 11 có thể triển khai adapter/validation trước, nhưng chỉ PASS tích hợp khi merchant sandbox, IPN public và test thật đạt.
- Chưa bật các integration còn thiếu cấu hình. Ghi BLOCKED cho cổng kiểm thử liên quan trong PROGRESS/TEST_REPORT, không suy ra toàn bộ dự án đã hoàn thành.

Quyết định thiết kế ở [ARCHITECTURE.md](ARCHITECTURE.md); quy trình và tiêu chí tính năng ở [MASTER_SPEC.md](MASTER_SPEC.md); thứ tự công việc ở [ROADMAP.md](ROADMAP.md).
