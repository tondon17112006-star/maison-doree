# Maison Dorée — Checklist nghiệm thu visual thủ công PROMPT 03

Cập nhật: 29/11/2026. Checklist này bổ sung kiểm thử Playwright/axe; không tự coi các ô chưa có bằng chứng là PASS. Chỉ kiểm tra UI, không đổi SMTP, dữ liệu hay migration. SMS giữ `BLOCKED_EXTERNAL_CREDENTIALS`.

## Môi trường và phạm vi

| Nhóm | Viewport CSS tối thiểu | Bổ sung khi có thiết bị thật |
| --- | --- | --- |
| Mobile | 375 × 812, zoom 100% | Bàn phím ảo, xoay ngang, Safari/iOS hoặc Chrome Android |
| Tablet | 768 × 1024, zoom 100% | Touch, xoay màn hình, keyboard ngoài |
| Desktop | 1440 × 900, zoom 100% | Chuột, chỉ bàn phím, zoom 200% và chế độ reduced motion |

Ghi OS/browser/version, viewport, DPR, zoom và ngày kiểm tra. Dùng `/dang-ky` và `/xac-thuc`; để kiểm tra trạng thái an toàn có thể dùng `/qa/auth-preview.html?screen=verify&state=queued`. Preview có nhãn UI FIXTURE, dùng component thật với response minh họa và không gửi email/ghi SQL. Không dùng fixture để báo SMS hoặc SMTP PASS.

## Ma trận thao tác

Mỗi mục được kiểm ở cả ba kích thước; trạng thái mặc định của **nghiệm thu thủ công** là `NOT_RUN` cho đến khi người kiểm bổ sung bằng chứng.

| ID | Thao tác và điều kiện đạt | 375px | 768px | 1440px |
| --- | --- | --- | --- | --- |
| V01 | Trang đăng ký: logo/header, intro, form và footer rõ; không cắt chữ, tràn ngang hoặc đè nhau. | NOT_RUN | NOT_RUN | NOT_RUN |
| V02 | Email/SĐT chuyển đúng label/type; các nút hiện/ẩn mật khẩu hoạt động và có focus rõ. | NOT_RUN | NOT_RUN | NOT_RUN |
| V03 | Submit form trống/sai: lỗi tiếng Việt gắn đúng trường, không mất nhãn hoặc bố cục; không gọi đăng ký thật. | NOT_RUN | NOT_RUN | NOT_RUN |
| V04 | Fixture đăng ký loading/error: submit/loading đúng trạng thái, không double-submit; lỗi có cách thử lại. | NOT_RUN | NOT_RUN | NOT_RUN |
| V05 | Điều khoản: dialog không vượt màn hình, có thể cuộn; Tab/Shift+Tab giữ focus, Escape/close trả focus đúng nút mở. | NOT_RUN | NOT_RUN | NOT_RUN |
| V06 | Trang xác thực không có capability: hướng dẫn và link về đăng ký hoạt động; không lộ tài khoản khác. | NOT_RUN | NOT_RUN | NOT_RUN |
| V07 | OTP fixture QUEUED/loading/FAILED/EXPIRED/success/api-error hiển thị thông điệp đúng; không báo SENT/delivered khi chưa có dữ liệu tương ứng. | NOT_RUN | NOT_RUN | NOT_RUN |
| V08 | OTP 6 chữ số: input/label/hint/error không đè nhau; countdown rõ; resend bị chặn khi còn cooldown và có loading. | NOT_RUN | NOT_RUN | NOT_RUN |
| V09 | Tab/Shift+Tab đi theo thứ tự hợp lý, thấy focus, không rơi vào nội dung bị ẩn; menu mobile đóng bằng Escape trả focus về nút menu. | NOT_RUN | NOT_RUN | NOT_RUN |
| V10 | Đọc được chữ/hint/placeholder; kiểm tra cả focus, lỗi và trạng thái disabled. Contrast tự động không thay đánh giá trên thiết bị thật. | NOT_RUN | NOT_RUN | NOT_RUN |
| V11 | Không có horizontal scrollbar; các input/nút nằm trong viewport, body không bị khóa cuộn ngoài dialog; text dài không phá grid. | NOT_RUN | NOT_RUN | NOT_RUN |
| V12 | Zoom 200%, reduced motion và bàn phím ảo: vẫn thấy trường đang nhập và có thể hoàn tất thao tác. | NOT_RUN | NOT_RUN | NOT_RUN |

Không cần đăng ký tài khoản/email mới để kiểm visual fixture. Nếu kiểm lại email end-to-end, chỉ dùng địa chỉ do bạn kiểm soát, nhập OTP trực tiếp trên React; không chụp/lưu password, OTP hoặc capability. Bằng chứng email thật đã có trong TEST_REPORT được giữ riêng.

## Cách bổ sung bằng chứng thủ công

Sao chép một dòng cho mỗi mục/viewport, điền vào bảng sau hoặc một báo cáo được liên kết từ TEST_REPORT. Chỉ người kiểm đã thực hiện thao tác mới chuyển NOT_RUN thành PASS/FAIL. Nếu thiếu thiết bị hoặc browser, ghi BLOCKED cùng lý do cụ thể.

| Ngày / người kiểm | ID | Trang / trạng thái | OS / browser | Viewport / DPR / zoom | Kết quả | Screenshot/video/log liên quan | Ghi chú / lỗi |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Chưa thực hiện | — | — | — | — | NOT_RUN | — | Điền bằng chứng trước khi ký nghiệm thu. |

Ảnh cần thể hiện viewport và trạng thái đang kiểm; dùng tên như `375-register-validation.png`. Giữ dữ liệu minh họa và che thông tin cá nhân nếu có. Ghi lại commit hoặc hash source khi có để biết bằng chứng thuộc phiên bản nào; repo hiện chưa có tracked baseline nên có thể dùng hash trong report Playwright.

## Điều kiện ký nghiệm thu

- Không còn lỗi cắt nội dung, tràn ngang, focus không nhìn thấy hoặc thao tác chính không dùng được trong phạm vi đã kiểm.
- Có bằng chứng tương ứng với từng trang, kích thước và trạng thái được đánh PASS; không suy diễn từ một screenshot cho toàn bộ matrix.
- Kết quả Playwright, DOM/axe, manual device QA và SMTP/SMS là những cổng riêng. Kiểm tự động thành công không tự biến manual NOT_RUN thành PASS.
- PROMPT 04 chỉ được triển khai sau yêu cầu tiếp theo của người dùng; checklist này không cấp phép triển khai hoặc đổi trạng thái SMS.

Tham chiếu contrast: [WCAG 2.2 Contrast Minimum](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html). Báo cáo hiện tại: [TEST_REPORT](TEST_REPORT.md), [PROGRESS](PROGRESS.md).
