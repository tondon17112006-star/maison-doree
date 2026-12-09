import { AppError } from '../middlewares/error-handler.js';

type Source = Record<string, string | undefined>;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function stagingSettings(source: Source = process.env) {
  const stage = source.APP_STAGE || (source.NODE_ENV === 'production' ? 'production' : 'local');
  const invalid = (field: string): never => { throw new Error(`Invalid staging configuration: ${field}.`); };
  if (!['local', 'staging', 'production'].includes(stage)) invalid('APP_STAGE');
  if (source.NODE_ENV === 'production' && stage === 'local') invalid('APP_STAGE');
  for (const name of ['STAGING_DEMO_ENABLED', 'AUTH_REGISTRATION_ENABLED', 'AUTH_EMAIL_ACTIONS_ENABLED']) {
    if (source[name] !== undefined && !['true', 'false'].includes(source[name]!)) invalid(name);
  }
  const demo = source.STAGING_DEMO_ENABLED === 'true';
  if (stage === 'staging' && !demo) invalid('STAGING_DEMO_ENABLED');
  const registrationEnabled = source.AUTH_REGISTRATION_ENABLED !== 'false';
  const emailActionsEnabled = source.AUTH_EMAIL_ACTIONS_ENABLED !== 'false';
  const userIds = (source.STAGING_DEMO_USER_IDS || '').split(',').map(v => v.trim().toLowerCase()).filter(Boolean);
  if (demo) {
    if (stage !== 'staging') invalid('APP_STAGE');
    if (source.DB_SERVER !== 'sql8010.site4now.net' || source.DB_NAME !== 'db_ad1e64_maisondoreedb') invalid('DB_SERVER/DB_NAME');
    if (userIds.length !== 3 || new Set(userIds).size !== 3 || !userIds.every(v => uuid.test(v))) invalid('STAGING_DEMO_USER_IDS');
    if (registrationEnabled) invalid('AUTH_REGISTRATION_ENABLED');
    if (emailActionsEnabled) invalid('AUTH_EMAIL_ACTIONS_ENABLED');
    for (const name of ['MAIL_ENABLED', 'SMS_ENABLED', 'GOOGLE_ENABLED', 'VNPAY_ENABLED', 'MOMO_ENABLED', 'AUTH_OUTBOX_WORKER_ENABLED']) {
      if (source[name] !== 'false') invalid(name);
    }
  }
  return { stage, demo, registrationEnabled, emailActionsEnabled, userIds };
}
export function accountAllowedInEnvironment(user: { id: string; isDemo: boolean }, source: Source = process.env) {
  const config = stagingSettings(source);
  if (config.demo) return !user.isDemo && config.userIds.includes(user.id.toLowerCase());
  return !(source.NODE_ENV === 'production' && user.isDemo);
}
export function requiresLivePolicies(source: Source = process.env) {
  return source.NODE_ENV === 'production' && !stagingSettings(source).demo;
}
export function assertRegistrationEnabled() {
  if (!stagingSettings().registrationEnabled) throw new AppError(503, 'REGISTRATION_TEMPORARILY_DISABLED', 'Bản demo tạm ngừng đăng ký mới. Vui lòng dùng tài khoản đã được chuẩn bị.');
}
export function assertEmailActionsEnabled(source: Source = process.env) {
  if (!stagingSettings(source).emailActionsEnabled) throw new AppError(503, 'EMAIL_ACTIONS_TEMPORARILY_DISABLED', 'Bản demo tạm ngừng gửi mã, khôi phục mật khẩu và lời mời qua email. Đăng nhập bằng mật khẩu hiện có vẫn hoạt động.');
}
