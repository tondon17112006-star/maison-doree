import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { accountAllowedInEnvironment, assertEmailActionsEnabled, requiresLivePolicies, stagingSettings } from './staging.js';
import { importedAccountData, maskedIdentity, sameImportedAccount, validateDemoSelection, validateSourceAccount } from '../../../database/demo-accounts.js';
import type { User } from '../generated/prisma/client.js';
import type { SessionService } from '../modules/session/session.service.js';

const ids = [randomUUID(), randomUUID(), randomUUID()];
vi.mock('../config/prisma.js', () => ({ getPrismaClient: () => { throw new Error('SQL_FORBIDDEN_IN_FEATURE_FLAG_TEST'); } }));
const settings = { NODE_ENV: 'production', APP_STAGE: 'staging', STAGING_DEMO_ENABLED: 'true', STAGING_DEMO_USER_IDS: ids.join(','), AUTH_REGISTRATION_ENABLED: 'false', AUTH_EMAIL_ACTIONS_ENABLED: 'false', DB_SERVER: 'sql8010.site4now.net', DB_NAME: 'db_ad1e64_maisondoreedb', MAIL_ENABLED: 'false', SMS_ENABLED: 'false', GOOGLE_ENABLED: 'false', VNPAY_ENABLED: 'false', MOMO_ENABLED: 'false', AUTH_OUTBOX_WORKER_ENABLED: 'false' };
afterEach(() => vi.unstubAllEnvs());
describe('Isolated online staging demo', () => {
  it('retains normal production restrictions and local defaults', () => {
    expect(accountAllowedInEnvironment({ id: ids[0]!, isDemo: true }, { NODE_ENV: 'production' })).toBe(false);
    expect(accountAllowedInEnvironment({ id: ids[0]!, isDemo: true }, { NODE_ENV: 'development' })).toBe(true);
    expect(requiresLivePolicies({ NODE_ENV: 'production' })).toBe(true);
    expect(stagingSettings({}).registrationEnabled).toBe(true);
  });
  it('only allows three IDs in a verified cloud staging configuration', () => {
    for (const id of ids) expect(accountAllowedInEnvironment({ id, isDemo: false }, settings)).toBe(true);
    expect(accountAllowedInEnvironment({ id: ids[0]!, isDemo: true }, settings)).toBe(false);
    expect(accountAllowedInEnvironment({ id: randomUUID(), isDemo: false }, settings)).toBe(false);
    expect(requiresLivePolicies(settings)).toBe(false);
    expect(() => assertEmailActionsEnabled(settings)).toThrow('Bản demo');
  });
  it.each([
    { APP_STAGE: 'production' }, { APP_STAGE: 'local' }, { APP_STAGE: 'wrong' }, { STAGING_DEMO_ENABLED: 'yes' }, { STAGING_DEMO_ENABLED: 'false' },
    { STAGING_DEMO_USER_IDS: '' }, { STAGING_DEMO_USER_IDS: `${ids[0]},${ids[0]},${ids[1]}` },
    { STAGING_DEMO_USER_IDS: `${ids.join(',')},${randomUUID()}` }, { DB_NAME: 'MaisonDoreeDB' }, { DB_SERVER: 'localhost' },
    { AUTH_REGISTRATION_ENABLED: 'true' }, { AUTH_EMAIL_ACTIONS_ENABLED: 'true' },
    ...['MAIL_ENABLED', 'SMS_ENABLED', 'GOOGLE_ENABLED', 'VNPAY_ENABLED', 'MOMO_ENABLED', 'AUTH_OUTBOX_WORKER_ENABLED'].map(key => ({ [key]: 'true' })),
  ])('fails closed on unsafe or incomplete configuration %o', change => expect(() => stagingSettings({ ...settings, ...change })).toThrow('Invalid staging configuration'));
  it('backend blocks direct registration/reset/resend/invite requests without SQL/provider access', async () => {
    // Test env remains test; APP_STAGE is explicit, no runtime/SQL injection bypass in production.
    for (const [key, value] of Object.entries(settings)) if (key !== 'NODE_ENV') vi.stubEnv(key, value);
    const { createApp } = await import('../app.js');
    const app = createApp({ logging: false });
    for (const url of ['/auth/register', '/auth/verify-otp', '/auth/resend-otp', '/auth/password/request', '/auth/password/verify', '/auth/password/reset', '/auth/staff-invitation/accept', '/auth/google/start', '/auth/google/link/start']) {
      const result = await request(app).post(`/api/v1${url}`).send({});
      expect(result.status).toBe(503);
      expect(result.body.error.code).toMatch(/TEMPORARILY_DISABLED$/);
    }
    const features = await request(app).get('/api/v1/auth/features');
    expect(features.status).toBe(200); expect(features.body.data).toEqual({ demo: true, registrationEnabled: false, emailActionsEnabled: false });
    expect(JSON.stringify(features.body)).not.toContain(ids[0]);
    expect((await request(app).get('/api/v1/auth/admin')).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/google/callback').query({ code: 'fixture', state: 'fixture' })).status).toBe(503);
    expect((await request(app).post('/api/v1/auth/register').send({ roleCode: 'ADMIN' })).status).toBe(503);
  });
  it('blocks ADMIN invitation variants and upload before any service or SQL write', async () => {
    for (const [key, value] of Object.entries(settings)) if (key !== 'NODE_ENV') vi.stubEnv(key, value);
    const { createApp } = await import('../app.js');
    const session = { authenticate: async () => ({ user: { id: ids[0], roleCode: 'ADMIN' }, familyId: randomUUID() }) } as unknown as SessionService;
    const app = createApp({ logging: false, sessionService: session });
    for (const path of ['/admin/staff/invitations', '/admin/staff/INVITATIONS/', `/admin/staff/${ids[1]}/invitation`, `/admin/staff/${ids[1]}/INVITATION/`, '/admin/catalog/uploads']) {
      const response = await request(app).post(`/api/v1${path}`).auth('synthetic-fixture', { type: 'bearer' }).send({});
      expect(response.status).toBe(503); expect(response.body.error.code).toMatch(/TEMPORARILY_DISABLED$/);
    }
  });
  it('the selected ID never overrides verification, active status or a deleted account', async () => {
    for (const [key, value] of Object.entries(settings)) if (key !== 'NODE_ENV') vi.stubEnv(key, value);
    const { usableUser } = await import('../modules/session/session.service.js');
    const user = { id: ids[0], isDemo: false, roleCode: 'CUSTOMER', status: 'ACTIVE', deletedAt: null, emailVerifiedAt: new Date(), phoneVerifiedAt: null } as User;
    expect(usableUser(user)).toBe(true);
    expect(usableUser({ ...user, emailVerifiedAt: null })).toBe(false);
    expect(usableUser({ ...user, status: 'SUSPENDED' })).toBe(false);
    expect(usableUser({ ...user, deletedAt: new Date() })).toBe(false);
    expect(usableUser({ ...user, id: randomUUID() })).toBe(false);
  });
});
describe('Owned demo account transfer allowlist (no SQL writes)', () => {
  const user = (): User => ({ id: randomUUID(), roleCode: 'CUSTOMER', fullName: 'Controlled test identity', email: 'owner@example.invalid', phone: null, passwordHash: '$2b$12$' + 'a'.repeat(53), emailVerifiedAt: new Date('2026-11-30T12:00:00Z'), phoneVerifiedAt: null, status: 'ACTIVE', isDemo: false, createdAt: new Date('2026-11-30T11:00:00Z'), updatedAt: new Date(), version: 1, deletedAt: null, lockedUntil: null, failedLoginCount: 0 });
  it('requires exactly three distinct selected owned identities and hides identity in output', () => {
    expect(() => validateDemoSelection({})).toThrow('DEMO_SELECTION_REQUIRED');
    expect(() => validateDemoSelection({ ADMIN_EMAIL: 'same@example.invalid', STAFF_EMAIL: 'same@example.invalid', CUSTOMER_EMAIL: 'customer@example.invalid' })).toThrow('DEMO_SELECTION_MUST_BE_DISTINCT');
    expect(maskedIdentity('owner@example.invalid')).not.toContain('owner');
    expect(validateDemoSelection({ ADMIN_EMAIL: ' Admin@example.invalid ', STAFF_EMAIL: 'staff@example.invalid', CUSTOMER_EMAIL: 'customer@example.invalid' })[0]!.email).toBe('admin@example.invalid');
  });
  it.each([
    { isDemo: true }, { status: 'SUSPENDED' }, { deletedAt: new Date() }, { lockedUntil: new Date(Date.now() + 60000) }, { emailVerifiedAt: null }, { emailVerifiedAt: new Date(Date.now() + 60000) },
    { passwordHash: null }, { passwordHash: 'plaintext-is-forbidden' }, { passwordHash: '$2b$10$' + 'a'.repeat(53) }, { roleCode: 'ADMIN' },
  ])('rejects inactive/unverified/incompatible or incorrectly mapped accounts %o', change => expect(() => validateSourceAccount({ ...user(), ...change }, 'CUSTOMER')).toThrow());
  it('retains hash and real timestamps, maps roleCode FK, does not export identity/security/history relations', () => {
    const local = user(), cloudId = randomUUID(); validateSourceAccount(local, 'CUSTOMER');
    const data = importedAccountData(local, cloudId);
    expect(data.id).toBe(cloudId); expect(data.id).not.toBe(local.id); expect(data.roleCode).toBe('CUSTOMER'); expect(data.passwordHash).toBe(local.passwordHash); expect(data.emailVerifiedAt).toBe(local.emailVerifiedAt); expect(data.phoneVerifiedAt).toBeNull();
    for (const forbidden of ['refreshTokens', 'otpVerifications', 'oauthAccounts', 'orders', 'payments', 'addresses', 'notifications', 'auditLogs']) expect(data).not.toHaveProperty(forbidden);
    expect(sameImportedAccount(local, { ...local, id: cloudId })).toBe(true);
    expect(sameImportedAccount(local, { ...local, roleCode: 'ADMIN' })).toBe(false);
    expect(sameImportedAccount(local, { ...local, passwordHash: 'other' })).toBe(false);
  });
});
