# Maison Dorée — Thiết lập registration, OTP và kênh gửi trên Windows

Cập nhật 26/11/2026 cho PROMPT 03. Tiếp tục root repository hiện có, không tạo lại project, không migrate/reset database. Schema 36 model và migration `202611260001_initial_restaurant_core` đã có đủ Users, Roles, OTPVerifications, AuthAttempts, AuditLogs và OutboxEvents; phần này sử dụng chúng, không thêm bảng.

## 1. Trạng thái và giới hạn nghiệm thu

Registration/OTP, SMTP/Twilio abstraction và SQL outbox đã có mã nguồn. Kết quả logic/SQL/API/UI phải đọc theo [TEST_REPORT](TEST_REPORT.md); provider fixture chỉ kiểm tra logic, không chứng minh gửi thật.

Kết quả mới nhất ngày 27/11/2026: người dùng đã cấu hình SMTP; `MAIL_ENABLED=true`, kết nối thật trên port 587/STARTTLS và certificate validation đạt. **SMTP/email end-to-end PASS**: SMTP chấp nhận OTP, người dùng xác nhận đã nhận email và nhập mã trên React; SQL xác nhận CUSTOMER có emailVerifiedAt, challenge consumed và outbox gửi một attempt rồi purge ciphertext. Backend đọc SMTP_FROM, không fallback EMAIL_FROM; các giá trị local hiện khớp, không ghi địa chỉ hoặc secret vào tài liệu. SMS chưa bật/thiếu Twilio credentials nên vẫn **BLOCKED_EXTERNAL_CREDENTIALS**; visual QA đầy đủ còn **BLOCKED_ENVIRONMENT**. PROMPT 03 chưa PASS toàn bộ, không tự chuyển PROMPT 04.

## 2. File cấu hình và khóa mật mã

Ứng dụng và CLI nạp `.env` ở root bằng đường dẫn xác định từ source. `.env` đã được Git ignore, `.env.example` chỉ là mẫu không secret. Không ghi đè `.env` đang có hoặc gửi giá trị trong chat/log/screenshot. Các giá trị `VITE_*` là công khai; không đặt DB, SMTP, Twilio hay key mật mã vào đó.

| Biến | Yêu cầu |
| --- | --- |
| AUTH_OTP_HMAC_KEY | Khóa ngẫu nhiên 32 byte, base64; dùng HMAC OTP và các domain rate-limit tách biệt. |
| AUTH_VERIFICATION_TOKEN_KEY | Khóa ngẫu nhiên 32 byte, base64, độc lập với HMAC key; ký capability theo challenge và hạn dùng. |
| OUTBOX_ENCRYPTION_KEY | Khóa ngẫu nhiên 32 byte, base64, độc lập với hai khóa trên; AES-256-GCM envelope. |
| OUTBOX_KEY_ID | Nhãn 1–80 ký tự chữ/số/dấu chấm/gạch dưới/gạch ngang, ví dụ local-v1; không phải secret. |

Ba khóa ngẫu nhiên đã được tạo trong `.env` cục bộ ở lượt triển khai trước; không cần tạo lại. Giữ bản sao cấu hình trong nơi lưu bí mật phù hợp. **Không rotate OUTBOX_ENCRYPTION_KEY/OUTBOX_KEY_ID khi còn envelope pending**: hiện worker chỉ đọc một key/id. Cần drain/expire envelope hoặc có quy trình rotation hỗ trợ key cũ trước khi đổi. Đổi HMAC/capability key làm challenge/budget cũ không còn hoạt động như trước; lên kế hoạch thay vì tạo key mới mỗi lần startup.

Nếu dựng một môi trường development mới có `.env` riêng nhưng chưa có các key trên, đoạn PowerShell này chỉ thêm key còn thiếu/trống, không in giá trị hoặc ghi đè key đã tồn tại:

```powershell
Set-Location -LiteralPath 'C:\Users\MyPC\Documents\nhahangMaisonDoree'
$authEnvPath = (Resolve-Path -LiteralPath '.\.env').Path
$authEnvText = [System.IO.File]::ReadAllText($authEnvPath)
$authKeyNames = @('AUTH_OTP_HMAC_KEY', 'AUTH_VERIFICATION_TOKEN_KEY', 'OUTBOX_ENCRYPTION_KEY')
$authRng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try {
    foreach ($authKeyName in $authKeyNames) {
        $authPattern = '(?m)^' + [regex]::Escape($authKeyName) + '=(.*)\r?$'
        $authMatch = [regex]::Match($authEnvText, $authPattern)
        if ($authMatch.Success -and $authMatch.Groups[1].Value.Trim().Length -gt 0) { continue }
        $authBytes = New-Object byte[] 32
        $authRng.GetBytes($authBytes)
        $authEntry = $authKeyName + '=' + [Convert]::ToBase64String($authBytes)
        if ($authMatch.Success) { $authEnvText = [regex]::Replace($authEnvText, $authPattern, $authEntry) }
        else { $authEnvText = $authEnvText.TrimEnd() + [Environment]::NewLine + $authEntry + [Environment]::NewLine }
    }
    [System.IO.File]::WriteAllText($authEnvPath, $authEnvText, (New-Object System.Text.UTF8Encoding($false)))
} finally { $authRng.Dispose() }
```

Đặt OUTBOX_KEY_ID riêng nếu môi trường mới chưa có; không thay các credential SQL hiện hữu. Không chạy đoạn tạo key chỉ để sửa lỗi SMTP.

## 3. SMTP gửi email OTP thật

Điền trực tiếp những biến sau trong `.env`, không đưa password vào câu lệnh:

| Biến | Giá trị cần cung cấp |
| --- | --- |
| MAIL_ENABLED | true để bật email sau khi cấu hình xong. |
| SMTP_HOST | Host SMTP do nhà cung cấp cấp. |
| SMTP_PORT | Cổng thực của dịch vụ, thường 587 với STARTTLS hoặc 465 với TLS trực tiếp; dùng thông tin provider. |
| SMTP_SECURE | false cho STARTTLS hoặc true cho TLS trực tiếp theo provider. |
| SMTP_USER | Username SMTP thật. |
| SMTP_PASSWORD | Password/app password SMTP thật; giữ nguyên giá trị secret, dùng dấu nháy trong dotenv khi cần. |
| SMTP_FROM | Địa chỉ email đơn thuần được provider cho phép gửi; không thêm display name hoặc header thủ công. Template tự đặt tên Maison Dorée. |
| AUTH_TEST_EMAIL | Tùy chọn: địa chỉ nhận thử do bạn kiểm soát để bước kiểm thử external sử dụng; không phải một recipient mặc định trong source. |

Transport yêu cầu TLS và kiểm chứng certificate; `SMTP_SECURE=false` vẫn yêu cầu nâng cấp STARTTLS. Không tắt kiểm tra certificate để làm test PASS. SMTP timeout/provider rejection được lưu bằng mã lỗi an toàn; API không đưa raw phản hồi SMTP hoặc secret ra ngoài.

Sau khi lưu `.env`, restart API để nạp cấu hình mới. Chạy website rồi đăng ký bằng **địa chỉ nhận thử thuộc quyền kiểm soát**. Không tự dùng địa chỉ seed `.invalid` hoặc một người khác làm người nhận. Đăng ký thật tạo dữ liệu CUSTOMER thật; không reset Users hay đánh dấu verifiedAt bằng SQL để thay cho nhập OTP.

Register/resend trả 202 QUEUED cùng capability ngay sau SQL commit, không chờ SMTP. Worker gửi sau và frontend poll status để hiển thị SENT/FAILED/EXPIRED. `SENT` trong status chỉ xác nhận SMTP/provider chấp nhận. Nodemailer `verify()` nếu dùng để chẩn đoán chỉ kiểm tra kết nối/xác thực, không chứng minh một email cụ thể được chấp nhận hoặc đã vào inbox. Chỉ xác nhận người nhận thực sự nhận được OTP khi họ thấy email/nhập mã trên `/xac-thuc`; không yêu cầu họ gửi OTP qua chat. [Nodemailer SMTP](https://nodemailer.com/smtp).

Nếu worker gửi SMTP fail, capability đã được trả cho client từ trước; status báo FAILED và outbox còn để retry hữu hạn. Không đăng ký lại liên tục để thử gửi; sử dụng countdown/resend và xem mã lỗi an toàn. Nếu mất capability do đóng tab/storage, có thể đăng ký lại cùng contact và mật khẩu đã đặt để khôi phục challenge cho CUSTOMER ACTIVE, chưa archive và chưa xác minh kênh đang đăng ký; flow này không đổi password/name/profile, nhưng thay challenge cũ cùng user/destination. Mật khẩu không khớp, ADMIN/STAFF, account không hợp lệ hoặc kênh đó đã xác minh không được gắn vào challenge khôi phục.

### Chẩn đoán cấu hình/kết nối mà không tạo account hoặc OTP

Script đã khai báo trong package.json:

```powershell
npm run auth:delivery:check
```

Mặc định script chỉ kiểm cấu hình hai kênh; nếu SMTP đã bật và đủ biến, nó gọi `verify()` để thử kết nối/xác thực, **không gửi email**. Với cấu hình mới đã kiểm tra, JSON báo smtpConnectivity.status=PASS; SMS vẫn báo thiếu SMS_ENABLED/SMS_PROVIDER/SMS_ACCOUNT_SID/SMS_AUTH_TOKEN/SMS_FROM. Chỉ tên biến được in, không giá trị. Lệnh có thể vẫn trả nonzero do SMS BLOCKED dù SMTP connectivity PASS; đọc JSON theo từng kênh, không coi exit tổng là email đã gửi thất bại hoặc đã được gửi. Runner/npm hiện có thể biểu diễn process exit 2 của BLOCKED thành exit 1.

Khi bạn đã tự cấu hình SMTP và `AUTH_TEST_EMAIL` là địa chỉ do bạn kiểm soát, có thể chủ động gửi một email kiểm tra kết nối:

```powershell
npm run auth:delivery:check -- --send-email
```

Email này có loại `NON_OTP_CONNECTIVITY_PROBE`, **không chứa OTP, không đăng ký hoặc kích hoạt account**. `smtpRecipientAcceptance=PASS` chỉ xác nhận SMTP chấp nhận người nhận cho email kiểm tra; `inboxReceipt` và `reactOtpVerification` vẫn `NOT_RUN`. Cần thực hiện đăng ký/nhận OTP/nhập mã trên React riêng trước khi nghiệm thu luồng OTP thật. SMS ở script này chỉ kiểm cấu hình, không gửi tin nhắn thật.

## 4. Twilio SMS thật

| Biến | Giá trị cần cung cấp |
| --- | --- |
| SMS_ENABLED | true chỉ sau khi provider/sender sẵn sàng. |
| SMS_PROVIDER | twilio; các biến SMS_API_BASE_URL/SMS_API_KEY mẫu cũ không được adapter Twilio dùng. |
| SMS_ACCOUNT_SID | Account SID Twilio hợp lệ, bắt đầu AC. |
| SMS_AUTH_TOKEN | Auth token riêng, không in ra terminal/log. |
| SMS_FROM | Số gửi E.164 hoặc alphanumeric sender được nhà cung cấp cho phép. |

Adapter gọi endpoint HTTPS cố định của Twilio, không dùng base URL từ client. SĐT đăng ký hiện hỗ trợ di động Việt Nam; provider phải cho phép gửi đến đích thử nghiệm được kiểm soát. Trạng thái accepted/queued của API Twilio chưa chứng minh điện thoại đã nhận; cần bằng chứng recipient riêng. [Twilio Message resource](https://www.twilio.com/docs/messaging/api/message-resource).

Thiếu credential/sender hoặc chưa có phép gửi: giữ SMS **BLOCKED_EXTERNAL_CREDENTIALS**. Không bật test provider để thay kết quả này. Source không có biến môi trường kích hoạt fake sender; injection fixture bị chặn ngoài NODE_ENV=test.

## 5. Chạy API, frontend và worker

```powershell
Set-Location -LiteralPath 'C:\Users\MyPC\Documents\nhahangMaisonDoree'
npm install
npm run dev
```

Frontend ở `http://localhost:5173/dang-ky`; nhập OTP ở `/xac-thuc`. Có loading, lỗi trường, chặn double-submit, thời gian gửi lại và trạng thái lấy từ API. Capability lưu trong sessionStorage của tab hiện tại; không chuyển sang URL hoặc copy cho người khác. Mật khẩu/OTP không được lưu sessionStorage. Đã xác minh kênh liên hệ chưa đồng nghĩa đã có phiên login; PROMPT 04 chưa triển khai.

| Biến worker | Ý nghĩa |
| --- | --- |
| AUTH_OUTBOX_WORKER_ENABLED | true bật vòng lặp worker trong API; default trong parser là false nếu không cấu hình. |
| AUTH_OUTBOX_POLL_MS | Khoảng quét 1.000–60.000 ms, mặc định 15.000 ms. |

Worker dùng SQL lease 120 giây và fencing, retry tối đa 5 lần với backoff 5–60 giây. Nội dung OTP/destination chỉ nằm trong ciphertext; metadata JSON không có code. Ciphertext bị purge sau gửi, dùng mã, vô hiệu hoặc hết hạn. Gửi mạng xảy ra sau commit, không giữ transaction user trong thời gian SMTP/Twilio.

Có thể chạy một batch explicit trong cửa sổ PowerShell riêng:

```powershell
npm run auth:outbox
```

Output chỉ có counts/status an toàn. Worker không hứa exactly-once: provider có thể đã chấp nhận trước lúc process chết và chưa đánh dấu SQL, khi đó retry có thể gửi lại. Stable Message-ID và lease giảm rủi ro; không dùng thông báo gửi thành công để tự xác minh tài khoản.

## 6. Kiểm thử và tiếp tục sau gián đoạn

Các script sau có tên trong package.json; xem TEST_REPORT cho kết quả chạy mới nhất:

```powershell
npm run db:check
npm run db:status
npm run db:validate
npm run db:generate
npm run lint
npm run typecheck
npm run build
npm run test
npm run test:db
npm run test:auth:db
npm run auth:delivery:check
```

`test:db` giữ regression PROMPT 01–02. `test:auth:db` dùng SQL Server thật với transaction rollback và provider kiểm thử được khai báo; kết quả logic/outbox không thay cho SMTP/SMS delivery thật. Không suy ra concurrency hai connection độc lập nếu harness chỉ chạy đồng thời trong cùng outer transaction; báo đúng phạm vi trong TEST_REPORT. Không chạy các bộ phá hủy/cleanup tùy ý trên database ứng dụng.

Kiểm tra sau gián đoạn: schema/migration/checksum/history phải giữ nguyên, không thêm migration mới hoặc chạy reset; DB readiness chỉ PASS sau query SQL. Đọc lại trạng thái external, số lần thử/cooldown/outbox thay vì giả gửi. Nếu thiếu cấu hình, báo chính xác tên biến cần bổ sung. Báo cáo phân biệt PASS/FAIL/BLOCKED/NOT_RUN và không tự chuyển PROMPT 04.
