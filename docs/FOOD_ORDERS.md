# PROMPT 07 — Cart & Food Ordering, 30/11/2026

**PROMPT_07=PASS local.** Người dùng đã chọn cấu hình development, các khóa SQL thật đã lưu và có 10/10 checks bổ sung PASS không override namespace. MASTER_SPEC §2.1 vẫn được bảo đảm: thiếu/không hợp lệ thì backend từ chối, demo policy không được dùng trong production. Đây không phải phê duyệt chính sách vận hành thật.

- CUSTOMER: `/gio-hang`, `/dat-mon`, `/tai-khoan/don-hang` và `/:id`. STAFF/ADMIN: `/nhan-vien/don-hang` và `/:id`. Thêm món từ danh sách/chi tiết Menu; giỏ theo tài khoản trong sessionStorage chỉ lưu ID/số lượng/ghi chú, không giá/token; giữ ý định giỏ khách sau login. Xóa/sửa/đổi số lượng, loading/error/empty states, đọc lại giá SQL và yêu cầu báo giá mới khi thay đổi checkout.
- API `/api/v1`: `GET /orders/options`; `POST /cart/quote`, `/orders/quote`, `/orders`; `GET /me/orders`, `/orders/:id`, `/staff/orders`; `POST /orders/:id/cancel`; `PATCH /staff/orders/:id/status`. POST/PATCH cần bearer + CSRF. Create cần UUID `Idempotency-Key` và `quoteHash` trả bởi báo giá; không nhận giá/tổng/thuế/quyền/paymentStatus từ client. Status cần version/expectedStatus; hủy cần lý do/version. Owner-only, STAFF/ADMIN RBAC, filter/type/status/search/pagination.
- TAKEAWAY cần contact/giờ nhận; DELIVERY thêm `{zoneId,ward,line}` thuộc allowlist SQL và snapshot địa chỉ, ghi chú. Giờ nhận/giao đề nghị dùng `+07:00`, phải trong giờ/không closure, đủ lead và thời gian chuẩn bị món. Đây không phải tích hợp đội vận chuyển hoặc xác nhận thời điểm giao thực tế. DINE_IN cần reservation của chính customer đã SEATED, trong thời gian phục vụ, bàn được phân còn hợp lệ; đoán table ID không đủ quyền. Staff tạo đơn vãng lai/tài chính/manual payment không thuộc yêu cầu PROMPT 07 lần này.
- Mọi order mutation/expiry dùng SERIALIZABLE + SQL transaction-owned `reservation:write` **trước** `order:write`. Cùng giao thức Reservation ngăn tạo đơn đua với kết thúc lượt; bổ sung guard ngăn SEATED→COMPLETED khi còn đơn mở. Catalog reads ở cùng transaction, không dùng giá cache. Writer khuyến mãi/thanh toán tương lai phải dùng cùng thứ tự khóa; chưa benchmark multi-process/load production.
- Tiền VND là chuỗi số nguyên 18 chữ số. SQL CAST/varchar tránh adapter làm tròn Number; tính BigInt chính xác (đơn vị VND), half-up tại 0,5đ. Phần trăm theo basis points; giảm trên subtotal của danh mục đủ điều kiện, xét minimum trên phần đủ điều kiện, cap không vượt giá trị đó. Phân bổ giảm theo largest remainder ổn định; thuế từng dòng trên net, phí phục vụ trên net subtotal, phí giao hàng cộng sau. Tổng header = tổng dòng + phí; snapshot không đổi theo giá Menu/Promotion về sau. Hash báo giá chỉ đối chiếu thay đổi, không thay kiểm giá/quyền/khả dụng/quota trong transaction.
- Promo: kiểm active/UTC/category/min/cap/global và per-customer quota. Preview không giữ quota. Create giữ RESERVED 15 phút theo config; worker 15 giây/batch 100 hủy đơn PENDING chưa có thanh toán khi hết hạn và release đúng một lần. STAFF confirm pin reservation ưu đãi (`expiresAt=null`), không âm thầm bỏ discount của đơn đã nhận; cancel chưa thu release, hoàn tất đủ tiền chuyển REDEEMED. Payment handler tương lai cần tái sử dụng giao thức để redeem/reconcile; không nhả quota của payment thành công/chưa rõ kết quả. History/audit/ORDER_CHANGED outbox cùng transaction; consumer thông báo đơn là giai đoạn sau, không tuyên bố đã gửi.
- Idempotency actor/route/key/hash lưu cùng order/items trong 48 giờ; nội dung khác/khóa hết hạn lỗi 409. Client giữ checkout intent key qua reload/retry, chỉ xóa khi biết create thành công; timeout không tự gửi lại vô hạn. CSRF cache 5 phút **chỉ trong orders**, refresh một lần khi CSRF_INVALID xảy ra trước controller; không đổi module Auth. Rate guard riêng từng tài khoản và thao tác, không gộp khách/nhân viên theo IP; process guard không được gọi là rate limit phân tán.
- Không tạo payment thành công. Checkout `UNPAID`, không tạo Payment khi chưa chọn/triển khai phương thức. Fulfillment theo ba state machines MASTER_SPEC; COMPLETED yêu cầu thu đủ tiền thật (hoặc tổng bằng 0, NOT_REQUIRED). Hủy khi có tiền hoặc giao dịch chưa rõ bị chặn để đối soát, không giả hoàn tiền. SQL tests dùng **payment fixture** riêng chỉ để kiểm guard/transition; không chứng minh đã nhận tiền hoặc tích hợp provider.

## Cấu hình development đã được chấp nhận và lưu

SQL đã bổ sung `order.taxBasisPoints`, `serviceFeeBasisPoints`, `maxQuantity`, `maxLines`, `minLeadMinutes`, `maxAdvanceDays`, `idempotencyHours`, `promotionHoldMinutes`, `customerCancelStatus`, `deliveryZones` và giữ `delivery.baseFeeVnd=0` demo hiện có. Mỗi key trong nhóm đặt món bắt đầu `order.`, JSON `{ "value": ..., "source": ... }`.

Người dùng đã chọn: thuế/phí phục vụ 0%, giữ phí giao hiện có; tối đa 20 phần/món, 30 món/đơn; lead 30 phút/max 7 ngày; CUSTOMER chỉ hủy PENDING; idempotency 48 giờ; promo hold 15 phút; vùng thử TP.HCM Quận 1/Quận 3. Đã chạy thành công:

```powershell
npx tsx scripts/configure-order-development.ts --user-approved
npm run check:order-config
npx tsx scripts/verify-order-policy.ts
```

Script chỉ thêm key còn thiếu, không ghi đè; chặn production. Các config demo bị backend chặn khi production. Vùng hiện là allowlist hành chính khai báo, không geocoding/định tuyến; cần chính sách thật và xác nhận vận hành trước production.

Policy acceptance mới đọc đúng các khóa SQL đang dùng, không namespace override; 10 checks PASS, fixture user/reservation/orders chỉ ở transaction rollback. DINE_IN sử dụng clock có kiểm soát cho fixture SEATED. Giữ các kết quả unit/SQL/browser đã PASS, không chạy lại suite cũ. [Bằng chứng](../artifacts/prompt07/policy-acceptance.json).

## Chạy kiểm thử

```powershell
npm run test:order:db
# Frontend đang chạy tại 5173:
npm run test:order:browser
npm run test --workspace @maison-doree/server -- src/modules/orders/order.rules.test.ts src/modules/orders/order.rate-limit.test.ts
npm run test --workspace @maison-doree/client -- src/pages/OrderPages.test.tsx src/services/orders.transport.test.ts
```

Tests từ chối production; dùng **các policy fixture trong namespace QA7 riêng tại SQL thật**, không thay chính sách checkout đang thiếu. Main transaction/browser rollback. Hai SQL session/SPID độc lập cần commit fixture QA7 riêng để kiểm HTTP idempotency và quota cuối; sau đó cancel đơn/thu hồi phiên/archive mềm user/menu/category/area/table/promo, xóa đúng settings fixture namespace; immutable order history/audit/outbox được giữ có nhãn QA7. Không xóa dữ liệu thật. Original orders/menu/settings và checksum migration được so sánh sau cleanup. Test clock có kiểm soát dùng cho giờ phục vụ/SEATED/expiry; không gọi đó là giao nhận hoặc thanh toán thật.
