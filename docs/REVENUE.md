# Doanh thu và Excel — PROMPT 12

ADMIN: `/quan-tri/doanh-thu`, truy cập từ `/quan-tri`. CUSTOMER/STAFF nhận 403; API cần access token hiện có, không có link tải công khai.

- `GET /api/v1/admin/revenue?from=2026-11-01&to=2026-11-30&groupBy=day&page=1&pageSize=20`
- `GET /api/v1/admin/revenue/export` với cùng bộ lọc; xuất **tất cả trang**, tối đa 20.000 dòng. Vượt giới hạn trả 413, cần thu hẹp ngày.

Ngày đầu/cuối đều bao gồm, theo Asia/Ho_Chi_Minh (UTC+7), tối đa 366 ngày. Backend chuyển sang `[startUtc,endUtcExclusive)`. `groupBy=day|month`, page ≥1, pageSize 1–100. Không nhận tham số khác. Dữ liệu và tổng trong một transaction Serializable; mỗi lần xem/xuất tạo audit actor/filter/totals. Audit EXPORT ghi việc chuẩn bị snapshot, không chứng minh người dùng mở file.

Tiền đã thu = tổng Payment SUCCEEDED, cùng khoản đã thu sau đó chuyển REFUNDED, theo **paidAt**. Không đếm PaymentEvent, pending/failed/processing/cancelled hay Order UNPAID. Tiền hoàn = Refund SUCCEEDED theo **verifiedAt**, có payment gốc thành công. Khoản hoàn khác kỳ làm giảm kỳ hoàn; ngày chỉ có hoàn có thể âm. Không trừ discount/order total thêm lần nữa. Tiền thuần = thu − hoàn, **không phải lợi nhuận**. Dữ liệu hoàn mâu thuẫn trả 409 `REVENUE_RECONCILIATION_REQUIRED`, không âm thầm dựng kết quả.

Số đơn là distinct order có khoản thu trong kỳ; số giao dịch thu là distinct Payment, số hoàn là distinct Refund. Hai payment độc lập của cùng order vẫn là hai khoản thu, order chỉ đếm một lần; provider/merchant uniqueness cũ giữ nguyên. Không JOIN các dòng món hoặc sự kiện vào ledger tiền.

TOP món lấy số phần và lineTotal snapshot của distinct đơn có khoản thu dương trong kỳ. Không nhân theo số payment. Thành tiền món không phải phân bổ tiền thực thu: chưa trừ số món hoàn vì schema Refund không có dòng món; không suy diễn từ hoàn tiền thành số lượng món.

XLSX gồm `Tong hop` và `Chi tiet`, cùng định nghĩa và nguồn SQL như dashboard. Đây là snapshot, không workbook dự báo/edit drivers. Tổng Decimal(38,0) trả chuỗi nguyên qua API; client dùng BigInt để định dạng. Excel có giới hạn 15 chữ số: tiền bình thường là numeric VND, vượt giới hạn là **text nguyên chính xác** có ghi chú, tránh làm tròn. Text không tin cậy được neutralize `= + - @` và control characters, không xuất formulas/macros/links. Timestamps là typed Excel dates theo wall clock VN; file ghi rõ UTC+7. Không xuất PII người mua, secret hoặc token.

Thử thủ công: đăng nhập ADMIN → chọn tháng 11/2026 hoặc ngày 30/11/2026 → tìm `MD-O-20261130-EE224E18FE` → đối chiếu 776.000đ → tải XLSX và so tổng/chi tiết. Tháng hiện tại có thể chưa có giao dịch. Không nhập payment/refund mẫu vào database thật để thử. Automated SQL fixtures đều rollback, không phải bằng chứng đã thu/hoàn tiền vật lý.

Kiểm thử riêng: `npm run test:revenue:db`, `npm run test:revenue:browser`. Browser cần frontend local đang chạy (`npm run dev`). Báo cáo ở `artifacts/prompt12/revenue-report.json`; file `revenue-2026.xlsx` là snapshot SQL thực tại thời điểm kiểm tra.
