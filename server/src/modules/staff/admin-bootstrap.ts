import { env } from '../../config/env.js';
import { AppError } from '../../middlewares/error-handler.js';
import { acquireAuthLocks, authTransaction } from '../auth/auth.repository.js';
import type { SessionDatabase } from '../session/session.types.js';

/** CLI-only operator workflow. No HTTP import/route may invoke this function. */
export async function bootstrapVerifiedAdministrator(db: SessionDatabase, input: { email: string; confirmation: string; requestId: string }) {
  if (!['development', 'test'].includes(env.NODE_ENV) || input.confirmation !== `MaisonDoreeDB:ADMIN:${input.email}`) throw new AppError(403, 'BOOTSTRAP_CONFIRM_REQUIRED', 'Bootstrap local cần xác nhận chính xác database và email.');
  const original = await db.user.findFirst({ where: { email: input.email } });
  if (!original) throw new AppError(409, 'BOOTSTRAP_REGISTER_FIRST', 'Đăng ký và xác minh Gmail OTP trước khi bootstrap.');
  return authTransaction(db, async tx => {
    await acquireAuthLocks(tx, ['accounts:bootstrap-real-admin:v1', `session:user:${original.id}`]);
    const target = (await tx.$queryRaw<Array<{ name: string }>>`SELECT DB_NAME() AS name`)[0]?.name;
    if (target !== 'MaisonDoreeDB') throw new AppError(403, 'BOOTSTRAP_DATABASE_MISMATCH', 'Sai database đích.');
    const user = await tx.user.findUniqueOrThrow({ where: { id: original.id } });
    if (user.email !== input.email || user.isDemo || user.status !== 'ACTIVE' || user.deletedAt || (user.lockedUntil && user.lockedUntil > new Date()) || !user.emailVerifiedAt || !user.passwordHash) throw new AppError(409, 'BOOTSTRAP_VERIFICATION_REQUIRED', 'Cần tài khoản thật đang hoạt động, đã xác minh Gmail OTP và có mật khẩu riêng.');
    const prior = await tx.auditLog.findFirst({ where: { action: 'ACCOUNTS.BOOTSTRAP_ADMIN', entityType: 'User', entityId: user.id } });
    if (user.roleCode === 'ADMIN' && prior) return { status: 'ALREADY_APPLIED', email: user.email, roleCode: 'ADMIN' };
    if (user.roleCode !== 'CUSTOMER' || await tx.user.count({ where: { roleCode: 'ADMIN', isDemo: false } })) throw new AppError(409, 'BOOTSTRAP_ALREADY_CLOSED', 'Bootstrap chỉ cấp ADMIN thật đầu tiên, không thay đổi quyền quản trị hiện có.');
    const otp = await tx.oTPVerification.findFirst({ where: { userId: user.id, channel: 'EMAIL', purpose: 'REGISTER', destinationNormalized: user.email, consumedAt: user.emailVerifiedAt } });
    const audit = await tx.auditLog.findFirst({ where: { actorId: user.id, entityId: user.id, action: 'AUTH.VERIFY_CONTACT', afterJson: { contains: '"channel":"EMAIL"' } } });
    const sent = otp ? await tx.outboxEvent.findFirst({ where: { aggregateType: 'OTPVerification', aggregateId: otp.id, eventType: 'AUTH_OTP', dispatchedAt: { not: null }, lastErrorCode: null, attempts: { gt: 0 } } }) : null;
    if (!otp || !audit || !sent || otp.attempts < 1) throw new AppError(409, 'BOOTSTRAP_GMAIL_OTP_REQUIRED', 'Chưa có bằng chứng xác minh Gmail OTP thật trong SQL. Không bootstrap bằng cờ xác minh tự đặt hoặc chỉ Google OAuth.');
    const at = new Date();
    await tx.user.update({ where: { id: user.id }, data: { roleCode: 'ADMIN', version: { increment: 1 } } });
    await tx.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: at } });
    await tx.auditLog.create({ data: { actorId: user.id, action: 'ACCOUNTS.BOOTSTRAP_ADMIN', entityType: 'User', entityId: user.id, beforeJson: JSON.stringify({ roleCode: 'CUSTOMER', version: user.version }), afterJson: JSON.stringify({ roleCode: 'ADMIN', emailVerified: true, version: user.version + 1 }), reason: 'Manual local operator bootstrap after Gmail OTP; existing password retained; all sessions revoked', correlationId: input.requestId.slice(0, 100) } });
    return { status: 'APPLIED', email: user.email, roleCode: 'ADMIN', message: 'Đăng xuất rồi đăng nhập lại để sử dụng quyền ADMIN.' };
  });
}
