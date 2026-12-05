# Maison Dorée — ảnh minh họa

34 ảnh được tạo riêng bằng **built-in imagegen** ngày 30/11/2026: 30 món demo và 4 ảnh concept cho Câu chuyện Maison. Đây là ảnh minh họa, không phải ảnh chụp nhà hàng hoặc món phục vụ thực tế.

- Toàn bộ prompt, SHA-256 và kích thước file: [manifest.json](./manifest.json).
- File dùng trên web: `<slug>-640.webp` / `<slug>-1280.webp`, chất lượng .84, crop giữa 4:3; hero 16:9. Original được giữ tại thư mục generated_images của Codex; không cần original để chạy website.
- SQL giữ URL ảnh chính 1280px; React chỉ thêm `srcSet` cho bộ ảnh đã biết. URL upload/ảnh thật trong SQL luôn được giữ nguyên; ảnh thiếu/lỗi dùng fallback an toàn.
- Deploy cần mang theo toàn bộ `client/public/images/demo-images`; Vite tự copy sang `client/dist/images/demo-images`. Không phụ thuộc image CDN bên ngoài.
- Dữ liệu demo mới dùng các URL này qua seed hiện có. Không cần chạy lại toàn bộ seed trên DB đang hoạt động.

Nâng cấp DB development đã có, chỉ khi còn placeholder gốc:

```powershell
npx tsx scripts/polish-demo-images.ts --apply
```

Script chỉ thay ảnh của ID demo xác định sẵn; bỏ qua ảnh tùy chỉnh, khóa transaction/version, lưu backup image metadata + kết quả trong `artifacts/ui-polish` và audit trong SQL. Không tạo/xóa bản ghi ảnh, không sửa giá/nghiệp vụ/migration. Chạy lại không tạo thêm thay đổi.

Tái tối ưu khi có file original: `node scripts/prepare-demo-images.mjs artifacts/ui-polish/image-sources.json`. Đây chỉ là bước resize/crop/nén xác định, không gọi API hoặc tạo ảnh mới. File ảnh đã tồn tại khác nội dung sẽ bị từ chối ghi đè.
