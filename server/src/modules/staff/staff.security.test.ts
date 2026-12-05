import { describe, expect, it } from 'vitest';
import { acceptInvitationSchema, staffInviteSchema, staffUpdateSchema } from './staff.validators.js';
import { staffInvitationTemplate } from '../messaging/otp-template.js';
import { usableUser } from '../session/session.service.js';
import { env } from '../../config/env.js';
import type { User } from '../../generated/prisma/client.js';

const password = 'FixtureOnlyCorrect72A';
describe('internal account validation and invitation template', () => {
  it('blocks demo identities in production without bypassing verification for real users', () => { const previous = env.NODE_ENV; try { env.NODE_ENV = 'production'; const row = { isDemo: true, status: 'ACTIVE', deletedAt: null, roleCode: 'ADMIN', emailVerifiedAt: new Date(), phoneVerifiedAt: null } as User; expect(usableUser(row)).toBe(false); expect(usableUser({ ...row, isDemo: false })).toBe(true); expect(usableUser({ ...row, isDemo: false, emailVerifiedAt: null })).toBe(false); } finally { env.NODE_ENV = previous; } });
  it('normalizes email and accepts STAFF invitation without a client role', () => { expect(staffInviteSchema.parse({ email: ' Someone@Example.com ', fullName: 'Staff Example', adminPassword: password }).email).toBe('someone@example.com'); });
  it.each(['ADMIN', 'STAFF', 'CUSTOMER'])('rejects role injection %s on invite', roleCode => { expect(staffInviteSchema.safeParse({ email: 'staff@example.com', fullName: 'Staff Example', adminPassword: password, roleCode }).success).toBe(false); });
  it('rejects demo email, HTML names and invalid email', () => { for (const input of [{ email: 'staff@demo.invalid', fullName: 'Staff Example' }, { email: 'bad', fullName: 'Staff Example' }, { email: 'staff@example.com', fullName: '<script>x</script>' }]) expect(staffInviteSchema.safeParse({ ...input, adminPassword: password }).success).toBe(false); });
  it('allows only CUSTOMER/STAFF and requires version, admin reauthentication and reason', () => { const data = { version: 1, adminPassword: password, reason: 'Operator approved', roleCode: 'STAFF' }; expect(staffUpdateSchema.safeParse(data).success).toBe(true); for (const patch of [{ roleCode: 'ADMIN' }, { adminPassword: '' }, { version: 0 }, { reason: '' }, { emailVerifiedAt: new Date() }]) expect(staffUpdateSchema.safeParse({ ...data, ...patch }).success).toBe(false); });
  it('requires OTP/capability/password policy and confirmation, rejecting target and privilege overrides', () => { const data = { challengeId: 'a1111111-1111-4111-8111-111111111111', verificationToken: 'x'.repeat(60), code: '123456', password, confirmPassword: password }; expect(acceptInvitationSchema.safeParse(data).success).toBe(true); for (const patch of [{ code: '12' }, { password: 'short' }, { confirmPassword: 'different' }, { roleCode: 'ADMIN' }, { userId: data.challengeId }]) expect(acceptInvitationSchema.safeParse({ ...data, ...patch }).success).toBe(false); });
  it('escapes the invitation link and clearly labels setup, expiry and one-time OTP', () => { const message = staffInvitationTemplate('123456', new Date('2026-11-30T10:00:00Z'), 'https://example.com/nhan-loi-moi#token="&x=<script>'); expect(message.html).not.toContain('<script>'); expect(message.html).toContain('&quot;&amp;x=&lt;script&gt;'); expect(message.text).toContain('dùng một lần'); expect(message.subject).toContain('Lời mời'); });
});
