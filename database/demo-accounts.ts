import { getRounds } from 'bcryptjs';
import type { User } from '../server/src/generated/prisma/client.js';

export const demoRoles = ['ADMIN', 'STAFF', 'CUSTOMER'] as const;
export class DemoAccountError extends Error {
  constructor(readonly code: string, readonly role?: string) { super(code); }
}
export function maskedIdentity(value: string | null) {
  if (!value) return null;
  const at = value.indexOf('@');
  return at > 0 ? `${value[0]}***@${value.slice(at + 1).replace(/^[^.]+/, '***')}` : `***${value.slice(-3)}`;
}
export function validateDemoSelection(source: Record<string, string | undefined>) {
  const rows = demoRoles.map(role => ({ role, email: (source[`${role}_EMAIL`] || '').trim().toLowerCase() }));
  for (const row of rows) if (!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(row.email)) throw new DemoAccountError('DEMO_SELECTION_REQUIRED', row.role);
  if (new Set(rows.map(r => r.email)).size !== 3) throw new DemoAccountError('DEMO_SELECTION_MUST_BE_DISTINCT');
  return rows;
}
export function validateSourceAccount(user: User | undefined, role: string, at = new Date()): asserts user is User {
  if (!user || user.roleCode !== role) throw new DemoAccountError('SOURCE_ACCOUNT_OR_ROLE_MISMATCH', role);
  if (user.isDemo) throw new DemoAccountError('SOURCE_SYNTHETIC_DEMO_NOT_ALLOWED', role);
  if (user.status !== 'ACTIVE' || user.deletedAt || (user.lockedUntil && user.lockedUntil > at)) throw new DemoAccountError('SOURCE_ACCOUNT_NOT_ACTIVE', role);
  if (!user.emailVerifiedAt || !user.email || user.emailVerifiedAt > at || (user.phoneVerifiedAt && (!user.phone || user.phoneVerifiedAt > at))) throw new DemoAccountError('SOURCE_REAL_EMAIL_VERIFICATION_REQUIRED', role);
  if (!user.passwordHash || !/^\$2[ab]\$\d\d\$[./A-Za-z0-9]{53}$/.test(user.passwordHash) || getRounds(user.passwordHash) < 12 || getRounds(user.passwordHash) > 15) throw new DemoAccountError('SOURCE_PASSWORD_NOT_COMPATIBLE', role);
}
export function sameImportedAccount(local: User, cloud: User) {
  return ['roleCode', 'fullName', 'email', 'phone', 'passwordHash', 'status', 'isDemo'].every(k => local[k as keyof User] === cloud[k as keyof User])
    && ['emailVerifiedAt', 'phoneVerifiedAt'].every(k => (local[k as keyof User] as Date | null)?.getTime() === (cloud[k as keyof User] as Date | null)?.getTime()) && !cloud.deletedAt;
}
export function importedAccountData(user: User, cloudId: string) {
  // Deliberate allowlist: no sessions, OAuth, OTP, addresses, financial/history records or local IDs.
  return { id: cloudId, roleCode: user.roleCode, fullName: user.fullName, email: user.email, phone: user.phone,
    passwordHash: user.passwordHash, status: user.status, emailVerifiedAt: user.emailVerifiedAt, phoneVerifiedAt: user.phoneVerifiedAt,
    isDemo: user.isDemo, failedLoginCount: user.failedLoginCount, lockedUntil: user.lockedUntil, createdAt: user.createdAt };
}
