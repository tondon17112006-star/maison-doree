export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
}

export function staffInvitationTemplate(code: string, expiresAt: Date, url: string) {
  const expiry = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }).format(expiresAt);
  return {
    subject: 'Maison Dorée — Lời mời tài khoản nhân viên',
    text: `MAISON DORÉE\n\nQuản trị viên đã mời bạn tham gia đội ngũ Maison Dorée.\nMở ${url}\nNhập mã ${code} và tự thiết lập mật khẩu. Lời mời dùng một lần, hết hạn lúc ${expiry} (giờ Việt Nam). Không chia sẻ mã hoặc liên kết. Nếu không mong đợi lời mời này, hãy bỏ qua email.`,
    html: `<!doctype html><html lang="vi"><head><meta charset="utf-8"></head><body style="background:#F7F1E8;color:#38261F;font-family:Arial,sans-serif"><main style="max-width:560px;margin:32px auto;padding:32px;border:1px solid #C6A667"><p>MAISON DORÉE</p><h1>Lời mời tham gia đội ngũ</h1><p>Quản trị viên đã mời bạn tạo tài khoản nhân viên. Xác minh email và tự thiết lập mật khẩu qua liên kết:</p><p><a href="${escapeHtml(url)}" style="color:#722F37">Chấp nhận lời mời &amp; đặt mật khẩu</a></p><p>Mã xác minh:</p><p style="font-size:36px;letter-spacing:8px;color:#722F37">${escapeHtml(code)}</p><p>Lời mời dùng một lần, hết hạn lúc ${escapeHtml(expiry)} (giờ Việt Nam). Không chia sẻ mã hoặc liên kết. Nếu không mong đợi lời mời này, hãy bỏ qua email.</p></main></body></html>`,
  };
}

export function otpEmailTemplate(code: string, expiresAt: Date, purpose?: 'RESET_PASSWORD') {
  const expiry = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }).format(expiresAt);
  const safeCode = escapeHtml(code);
  const safeExpiry = escapeHtml(expiry);
  if (purpose === 'RESET_PASSWORD') return {
    subject: 'Maison Dorée — Đặt lại mật khẩu',
    text: `MAISON DORÉE\n\nMã đặt lại mật khẩu: ${code}\nMã dùng một lần, hết hạn lúc ${expiry} (giờ Việt Nam). Nhập mã trực tiếp trên trang quên mật khẩu. Không chia sẻ mã. Nếu không yêu cầu, hãy bỏ qua email này.`,
    html: `<!doctype html><html lang="vi"><head><meta charset="utf-8"></head><body style="background:#F7F1E8;color:#38261F;font-family:Arial,sans-serif"><main style="max-width:560px;margin:32px auto;padding:32px;border:1px solid #C6A667"><p>MAISON DORÉE</p><h1>Đặt lại mật khẩu</h1><p>Nhập mã trên trang quên mật khẩu Maison Dorée:</p><p style="font-size:36px;letter-spacing:8px;color:#722F37">${safeCode}</p><p>Mã dùng một lần, hết hạn lúc ${safeExpiry} (giờ Việt Nam).</p><p>Không chia sẻ mã. Nếu không yêu cầu, hãy bỏ qua email này.</p></main></body></html>`,
  };
  return {
    subject: 'Maison Dorée — Mã xác thực đăng ký',
    text: `MAISON DORÉE\n\nMã xác thực đăng ký của bạn: ${code}\nMã có hiệu lực đến ${expiry} (giờ Việt Nam) và chỉ dùng một lần.\nKhông chia sẻ mã này. Nếu không yêu cầu đăng ký, bạn có thể bỏ qua thư.\n\nMaison Dorée`,
    html: `<!doctype html><html lang="vi"><head><meta charset="utf-8"></head><body style="margin:0;background:#F7F1E8;color:#38261F;font-family:Arial,sans-serif"><main style="max-width:560px;margin:32px auto;padding:32px;border:1px solid #C6A667"><p style="letter-spacing:4px;font-size:13px">MAISON DORÉE</p><h1 style="font-family:Georgia,serif;font-weight:400;font-size:30px">Chào mừng đến Maison</h1><p>Vui lòng dùng mã dưới đây để xác thực yêu cầu đăng ký của bạn.</p><p style="font-size:36px;letter-spacing:8px;font-weight:bold;color:#722F37">${safeCode}</p><p>Mã dùng một lần, có hiệu lực đến <strong>${safeExpiry}</strong> (giờ Việt Nam).</p><p>Không chia sẻ mã này với bất kỳ ai. Nếu không yêu cầu đăng ký, bạn có thể bỏ qua thư.</p><hr style="border:0;border-top:1px solid #C6A667"><p style="font-size:12px">Maison Dorée · Trải nghiệm Á–Âu</p></main></body></html>`,
  };
}

export function otpSmsTemplate(code: string, expiresAt: Date): string {
  const expiry = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }).format(expiresAt);
  return `Maison Doree: Ma xac thuc dang ky ${code}. Het han luc ${expiry} (gio VN). Khong chia se ma nay.`;
}
