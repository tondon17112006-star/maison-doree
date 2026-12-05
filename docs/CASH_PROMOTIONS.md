# PROMPT 08 — CASH first & Promotions, 30/11/2026

**CASH + khuyến mãi: PASS local. VNPay/MoMo: BLOCKED_EXTERNAL_CREDENTIALS. Không đánh dấu toàn bộ PROMPT 08 FULL_PASS.** Phạm vi nghiệm thu là luồng phần mềm/SQL; không khẳng định đã thu tiền vật lý hoặc thanh toán sandbox thật.

- Checkout chọn `paymentMethod=CASH`: order/items, cash intent PENDING, idempotency và audit/outbox cùng transaction; Order vẫn UNPAID. Order cũ chưa chọn phương thức có thể tạo cash intent, dùng lại pending intent thay vì tạo nhiều khoản thu. Tổng bằng 0 là NOT_REQUIRED, không tạo receipt thu tiền giả.
- CUSTOMER chỉ xem thanh toán của đơn mình. STAFF/ADMIN xác nhận sau khi trực tiếp nhận đủ tiền; request gồm version, amountReceived dạng chuỗi VND nguyên, note, collected=true, collectionContext (RESTAURANT/HANDOVER) và UUID Idempotency-Key. Backend lấy amount từ SQL, yêu cầu đúng tổng đơn, kiểm giao dịch khác, trạng thái order/promo, không dùng số client để sửa giá. Chuyển SUCCEEDED, paidAt, ManualPaymentEvidence.confirmedById/confirmedAt, receipt reference, PaymentEvent, audit và outbox cùng commit. OrderPaymentStatus=PAID chỉ từ khoản thu SUCCEEDED; không tự hoàn thành fulfillment.
- Cùng SERIALIZABLE + `reservation:write` → `order:write` với Orders/Reservations, thêm conditional status/version. Retry cùng key trả cùng receipt; request thứ hai với key/version khác bị chặn. Hủy order chưa thu sẽ hủy cash intent và nhả quota; CASH PENDING không làm giữ promo vô hạn. Đơn đã thu/đang đối soát không hiện hành động hủy trực tiếp và backend vẫn chặn. Hoàn tiền/POS/chuyển khoản không nằm trong CASH-first lần này.
- ADMIN tạo/đọc danh sách/tìm kiếm/sửa/lưu trữ code, hiệu lực theo giờ Việt Nam, FIXED hoặc PERCENT (basis points), cap/minimum, nhóm danh mục, quota tổng/mỗi khách, active và version. Xóa là archive mềm; không xóa lịch sử. Không hạ quota dưới held/used, không đổi code đã có lịch sử. Snapshot đơn không bị sửa theo cấu hình promo mới.
- CUSTOMER tiếp tục nhập code tại checkout; Orders tính lại từ SQL. Giữ RESERVED khi chờ xác nhận; thu CASH chuyển REDEEMED đúng một lần, hoàn tất order không trừ lần nữa. Hủy/expiry chưa thu giải phóng đúng một lần, đồng thời cancel cash intent; promo đã archive không áp cho đơn mới nhưng snapshot cũ được giữ.

API prefix `/api/v1`:

| API | Quyền / hành vi |
| --- | --- |
| GET `/payments/methods` | Authenticated; khả dụng và trạng thái blocked, chỉ tên biến thiếu, không secret |
| GET/POST `/orders/:id/payments` | Owner/STAFF/ADMIN; list hoặc `{method:CASH}` + idempotency |
| GET `/payments/:id` | Owner/STAFF/ADMIN; status/amount/time/collector/evidence |
| POST `/staff/payments/:id/confirm` | STAFF/ADMIN + CSRF + idempotency; chỉ CASH |
| GET/POST `/admin/promotions` | ADMIN; pagination/search/filter hoặc create |
| PATCH `/admin/promotions/:id` | ADMIN + version; update allowlist |
| POST `/admin/promotions/:id/archive` | ADMIN + version/reason; soft archive |

React: `/dat-mon`, chi tiết đơn CUSTOMER/STAFF, `/thanh-toan/:id`, `/quan-tri/khuyen-mai`. Link khuyến mãi có trong `/quan-tri`. Form hiện loading/error, attestation và lịch sử người thu; CUSTOMER không thấy form thu tiền. Screenshot local 375/768/1440px có axe/contrast/overflow checks.

## Kiểm thử và dữ liệu

```powershell
npm run test:cash:db
npm run test:cash:browser
npm run test:promotion:db
npm run test:promotion:browser
npm run test --workspace @maison-doree/server -- src/modules/payments/cash-promotion.test.ts
npm run test --workspace @maison-doree/client -- src/components/CashPanel.test.tsx src/pages/AdminPromotionsPage.test.tsx src/pages/CashOrderActions.test.tsx
```

Frontend cần chạy tại 5173 khi test browser. Không chạy suite PROMPT 01–07. **25 unit/component + 27 CASH checks + 23 promotion checks PASS/0 FAIL**; integration tổng 32 SQL + 18 browser checks, 10 PNG. Lint/typecheck/build PASS; bundle 914.50 kB là technical debt.

Main SQL/browser tests chạy trong transaction rollback, gồm mọi receipt SUCCEEDED/PAID tổng hợp phục vụ kiểm thử. Không commit khoản thu giả vào sổ tiền. Parallel HTTP confirm dùng serialized transaction facade trong rollback harness: một 200/một 409, một evidence. Kiểm tra **hai SQL SPID độc lập**: transaction đang confirm giữ applock, bên cạnh tranh timeout; winner rollback và payment trở về PENDING, không phải bằng chứng hai khoản thu thật. Promo quota race chạy hai SQL sessions độc lập, chỉ một order/cash intent PENDING giữ lượt cuối. Các fixture commit để kiểm khóa/quota được cancel, revoke session và soft archive user/promo; chỉ còn UNPAID/CANCELLED, immutable history giữ có nhãn QA8. Original payment/promo/settings và migration checksum được so sánh không đổi. Không DROP/reset/migration mới.

## VNPay/MoMo — chưa nghiệm thu

`.env` hiện cả hai ENABLED=false và thiếu credentials/URLs. Backend không cung cấp thao tác online thành công; request online bị 503 và UI báo chờ sandbox. `payment.providers.ts` có phần chuẩn bị adapter; ngoài kiểm trạng thái cấu hình, start/verify/query **NOT_RUN trong phạm vi CASH-first**, chưa mount IPN/return endpoints và không được tính integration PASS. Chỉ thêm credentials không tự mở cổng cho khách trước nghiệm thu.

Khi có sandbox: cấu hình trực tiếp `.env`, không gửi secret qua chat. VNPay: `VNPAY_ENABLED`, `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`, `VNPAY_PAYMENT_URL`, `VNPAY_QUERY_URL`, `VNPAY_RETURN_URL`, `VNPAY_IPN_URL`. MoMo: `MOMO_ENABLED`, `MOMO_PARTNER_CODE`, `MOMO_ACCESS_KEY`, `MOMO_SECRET_KEY`, `MOMO_CREATE_URL`, `MOMO_QUERY_URL`, `MOMO_REDIRECT_URL`, `MOMO_IPN_URL`. Cần callback HTTPS công khai và bước triển khai/nghiệm thu IPN, chữ ký, replay, amount/reference, failure/timeout/reconcile, provider redirect thật. REFUND_URL dành cho phạm vi hoàn tiền sau. Tham khảo chuẩn bị: [VNPay PAY 2.1.0](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html), [MoMo captureWallet](https://developers.momo.vn/v3/vi/docs/payment/api/wallet/onetime/). Không dùng callback trình duyệt để cấp PAID.
