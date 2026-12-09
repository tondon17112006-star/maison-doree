# Mailjet HTTPS OTP — 09/12/2026

Mailjet hiện **DEFERRED cho STAGING demo** theo yêu cầu mới; không gửi lại probe. Profile Render mới tắt mail/đăng ký và dùng 3 tài khoản local đã xác minh, xem [STAGING_DEMO](STAGING_DEMO.md). Kết quả kỹ thuật/provider bên dưới được giữ làm lịch sử.

**CODE/LOGIC=PASS; REAL_SEND=BLOCKED_PROVIDER_ACCOUNT.** Gmail SMTP local không đổi; không truy cập/ghi SQL từ công cụ kiểm tra Mailjet. Không deploy tự động.

## Cấu hình

Nhập trực tiếp trong `.env.render` ignored để kiểm tra local, hoặc Environment của Render khi triển khai. Không đưa file lên GitHub, không gửi keys qua chat; trên Render nhập giá trị không kèm dấu nháy:

```dotenv
MAIL_ENABLED=true
MAIL_PROVIDER=mailjet
MAILJET_API_KEY=
MAILJET_SECRET_KEY=
MAILJET_SENDER_EMAIL=
```

Sender phải Active dưới đúng API key. Production mặc định provider `mailjet`; local mặc định `smtp`, dùng lại các biến SMTP hiện có. Không fallback SMTP khi Mailjet lỗi. Các khóa OTP/outbox, TTL 5 phút, cooldown/rate limit, JWT và RBAC không đổi. `AUTH_OUTBOX_WORKER_ENABLED=true` và `AUTH_OUTBOX_POLL_MS=15000` trên Render; Free sleep có thể làm OTP hết hạn trước khi gửi.

## Kiểm tra an toàn bằng PowerShell

Tại repository root:

```powershell
npm run mailjet:check
npm run mailjet:sandbox
```

`check` chỉ GET auth/sender; `sandbox` gửi payload với **SandboxMode=true**, không phát thư. Không có SQL client, không khởi động worker. Báo cáo trong `artifacts/mailjet/` ignored không chứa keys, email đích, mã OTP hoặc request/response đầy đủ. Fingerprint bảo vệ `.env`, `.env.cloud`, `.env.render`, migrations trước/sau.

Chỉ khi người dùng cho phép **một lượt mới**, lệnh dưới gửi đúng một email thật tới sender trong file private, không retry tự động:

```powershell
npm run mailjet:probe -- --allow-send --to-sender
```

Probe tạo mã ngẫu nhiên 6 số, hạn 5 phút trong bộ nhớ; email ghi rõ không kích hoạt tài khoản/không dùng trên React vì không tạo challenge SQL. Không in mã. Acceptance của Mailjet không chứng minh Inbox delivery. Kiểm tra đăng ký → nhận OTP → React → SQL trên production là bước nghiệm thu riêng sau khi được phép, không thực hiện trong lượt không ghi SQL này.

## Kết quả thực tế và cách gỡ blocker

- 09/12: API auth và sender Active **PASS**; đủ cả 3 biến Mailjet trong file private.
- Một lượt gửi thật được user cho phép đã bị từ chối, không có acceptance receipt. Không gửi thêm.
- Sandbox sau đó trả **HTTP 401**, `ErrorCode=mj-0001`: “Your account has been temporarily blocked. Please contact our support team to get assistance.” Đây là lỗi tài khoản/quyền gửi; việc GET sender thành công không chứng minh Send API được phép hoạt động.
- Liên hệ Mailjet Support từ tài khoản đã đăng nhập, cung cấp mã lỗi/thời gian, hoàn tất yêu cầu mở lại quyền gửi. Không gửi Secret Key. Không tạo account/credential giả hoặc chuyển sang Brevo. Sau khi được gỡ chặn: chạy check/sandbox; chỉ thử email thật tiếp khi có cho phép mới, rồi xác nhận Inbox/Spam riêng.

## Hợp đồng transport/outbox

HTTPS cố định `https://api.mailjet.com/v3.1/send`, Basic auth, timeout 20 giây, response tối đa 64 KiB; không redirect, tracking hoặc SMTP fallback. Chỉ thành công khi HTTP 200 + một `Messages.Status=success` + đúng recipient và MessageUUID/MessageID; Sandbox receipt thiếu ID bị từ chối trong transport thật. Không lưu/log raw lỗi, credentials hoặc OTP. Chỉ safe codes được ghi vào outbox; HTTP status có thể dùng cho probe.

SQL outbox giữ claim/fence/lease 120 giây, tối đa 5 lần thử với backoff 5/10/20/40 giây và kiểm OTP expiry/consumed trước gửi; chỉ purge payload khi accepted hoặc OTP không còn hiệu lực. Không có retry ẩn trong adapter. Campaign `md-otp-<outboxId>` và `DeduplicateCampaign=true` hỗ trợ dedupe từ nhà cung cấp; resend có outboxId mới. Không tuyên bố exactly-once Inbox khi mất phản hồi sau acceptance; provider dedupe có thể trả rejected và outbox sẽ không giả SENT.

Tài liệu chính thức: [Send v3.1](https://dev.mailjet.com/docs/email-api/send-api-v31/send-basic-email), [Sandbox](https://dev.mailjet.com/docs/email-api/send-api-v31/sandbox.mode), [Errors](https://dev.mailjet.com/docs/email-api/send-api-v31/send-api-errors), [Campaign dedupe](https://dev.mailjet.com/docs/email-api/send-api-v31/group-campaign).
