import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createCipheriv, randomBytes, createHash } from 'node:crypto';
import { parse } from 'dotenv';
import request from 'supertest';
import { cloudRoot, loadCloudConfiguration, createCloudClient } from '../database/cloud-config.js';
import { demoRoles, validateDemoSelection } from '../database/demo-accounts.js';
import { stagingSettings } from '../server/src/deployment/staging.js';

const output = path.join(cloudRoot, 'artifacts/staging-demo'), report: Record<string, unknown> = { startedAt: new Date().toISOString(), scope: 'Real compiled API + SQL cloud login/RBAC/rotation/logout; no local DB access or provider calls', tests: 0 };
const protectedFiles = ['.env', '.env.cloud', 'database/schema.prisma', 'prisma.config.ts', 'database/migrations/202611260001_initial_restaurant_core/migration.sql', 'database/migrations/202612010001_review_moderation/migration.sql'];
const fingerprints = () => protectedFiles.map(f => createHash('sha256').update(fs.readFileSync(path.join(cloudRoot, f))).digest('hex'));
const original = fingerprints();
let passwords: Record<string, string> = {}, disconnect: (() => Promise<void>) | undefined;
const cloud = createCloudClient(loadCloudConfiguration());
function check(ok: unknown, code: string) { if (!ok) throw new Error(code); report.tests = Number(report.tests) + 1; }
try {
  if (!process.argv.includes('--stdin') || process.stdin.isTTY) throw new Error('USE_SECURE_POWERSHELL_HELPER');
  passwords = JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, '').trim());
  if (demoRoles.some(r => typeof passwords[r] !== 'string' || !passwords[r])) throw new Error('THREE_PASSWORDS_REQUIRED');
  const source = parse(fs.readFileSync(path.join(cloudRoot, '.env.render'))), settings = stagingSettings(source);
  if (!settings.demo) throw new Error('ISOLATED_STAGING_CONFIG_REQUIRED');
  const selected = validateDemoSelection(parse(fs.readFileSync(path.join(cloudRoot, '.env.demo-accounts'))));
  const before = { users: await cloud.user.findMany({ where: { id: { in: settings.userIds } } }), tokens: await cloud.refreshToken.findMany({ where: { userId: { in: settings.userIds } } }), attempts: await cloud.authAttempt.findMany({ where: { userId: { in: settings.userIds } } }), audit: await cloud.auditLog.findMany({ where: { actorId: { in: settings.userIds } } }) };
  if (before.users.length !== 3 || before.users.some(u => !selected.some(s => s.role === u.roleCode && s.email === u.email?.toLowerCase()))) throw new Error('SELECTED_CLOUD_ACCOUNTS_MISMATCH');
  const key = Buffer.from(parse(fs.readFileSync(path.join(cloudRoot, '.env.demo-backup'))).DEMO_BACKUP_KEY || '', 'base64');
  if (key.length !== 32) throw new Error('BACKUP_KEY_REQUIRED');
  const nonce = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, nonce), plain = Buffer.from(JSON.stringify(before)), encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  fs.mkdirSync(output, { recursive: true }); const backupFile = path.join(output, `before-login-${Date.now()}.json.enc`);
  fs.writeFileSync(backupFile, JSON.stringify({ version: 1, algorithm: 'aes-256-gcm', nonce: nonce.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: encrypted.toString('base64') }), { flag: 'wx', mode: 0o600 }); key.fill(0); plain.fill(0); report.backupEncryptedBeforeWrites = true;
  // Environment is set BEFORE importing the compiled app. Never load .env/local DB.
  Object.assign(process.env, source, { NODE_ENV: 'production', WEB_ORIGIN: 'https://staging-check.example.invalid' });
  const { createApp } = await import(pathToFileURL(path.join(cloudRoot, 'server/dist/app.js')).href);
  const { disconnectDatabase } = await import(pathToFileURL(path.join(cloudRoot, 'server/dist/config/prisma.js')).href); disconnect = disconnectDatabase;
  const { ENV_FILE_LOADED } = await import(pathToFileURL(path.join(cloudRoot, 'server/dist/config/env.js')).href);
  check(!ENV_FILE_LOADED, 'LOCAL_DOTENV_MUST_NOT_LOAD');
  const app = createApp({ logging: false }), origin = process.env.WEB_ORIGIN!;
  check((await request(app).get('/api/v1/health/ready').timeout(20000)).status === 200, 'CLOUD_READINESS_FAILED');
  const results = [];
  for (const role of demoRoles) {
    const entry = selected.find(s => s.role === role)!, csrf = await request(app).get('/api/v1/auth/csrf');
    check(csrf.status === 200, `${role}_CSRF_FAILED`);
    const csrfToken = csrf.body.data.csrfToken as string;
    const csrfCookie = (csrf.headers['set-cookie'] as unknown as string[]).filter(c => c.startsWith('md_csrf=') && !c.startsWith('md_csrf=;')).at(-1)!.split(';')[0]!;
    const headers = { Origin: origin, 'X-CSRF-Token': csrfToken };
    let refreshCookie = '', loggedOut = false;
    try {
      const logged = await request(app).post('/api/v1/auth/login').set(headers).set('Cookie', csrfCookie).send({ identifier: entry.email, password: passwords[role] }).timeout(20000);
      passwords[role] = ''; // Discard as soon as login returns; never print response/body.
      check(logged.status === 200 && logged.body.data?.user?.roleCode === role, `${role}_PASSWORD_LOGIN_HTTP_${logged.status}`);
      refreshCookie = (logged.headers['set-cookie'] as unknown as string[]).find(c => c.startsWith('md_refresh='))!.split(';')[0]!;
      let access = logged.body.data.accessToken as string;
      check((await request(app).get('/api/v1/auth/me').auth(access, { type: 'bearer' })).body.data?.roleCode === role, `${role}_ME_FAILED`);
      for (const target of ['customer', 'staff', 'admin']) {
        const expected = target === 'customer' ? role === 'CUSTOMER' : target === 'staff' ? role !== 'CUSTOMER' : role === 'ADMIN';
        const actual = await request(app).get(`/api/v1/auth/${target}`).auth(access, { type: 'bearer' });
        check(actual.status === (expected ? 200 : 403), `${role}_${target}_RBAC_FAILED`);
      }
      const refreshed = await request(app).post('/api/v1/auth/refresh').set(headers).set('Cookie', `${csrfCookie}; ${refreshCookie}`).send({}).timeout(20000);
      check(refreshed.status === 200 && refreshed.body.data?.user?.roleCode === role, `${role}_REFRESH_FAILED`);
      const nextCookie = (refreshed.headers['set-cookie'] as unknown as string[]).find(c => c.startsWith('md_refresh='))!.split(';')[0]!;
      check(nextCookie !== refreshCookie, `${role}_ROTATION_FAILED`); refreshCookie = nextCookie; access = refreshed.body.data.accessToken;
      const ended = await request(app).post('/api/v1/auth/logout').set(headers).set('Cookie', `${csrfCookie}; ${refreshCookie}`).send({}).timeout(20000);
      check(ended.status === 204, `${role}_LOGOUT_FAILED`); loggedOut = true;
      check((await request(app).get('/api/v1/auth/me').auth(access, { type: 'bearer' })).status === 401, `${role}_REVOKED_ACCESS_STILL_ACCEPTED`);
      results.push({ role, passwordLogin: 'PASS', rbac: 'PASS', refreshRotation: 'PASS', logoutRevocation: 'PASS' });
    } finally { if (refreshCookie && !loggedOut) await request(app).post('/api/v1/auth/logout').set(headers).set('Cookie', `${csrfCookie}; ${refreshCookie}`).send({}); }
  }
  report.roles = results;
  check(await cloud.refreshToken.count({ where: { userId: { in: settings.userIds }, revokedAt: null } }) === 0, 'LIVE_TEST_SESSIONS_LEFT_BEHIND');
  report.cloudHistory = { orders: await cloud.order.count(), payments: await cloud.payment.count(), otp: await cloud.oTPVerification.count() };
  report.status = 'PASS';
} catch (error) { report.status = 'BLOCKED'; report.error = error instanceof Error && /^[A-Z0-9_]+$/.test(error.message) ? error.message : 'STAGING_LOGIN_CHECK_FAILED_REVIEW_PRIVATE_CONFIG'; process.exitCode = 2; }
finally {
  passwords = {}; await disconnect?.(); await cloud.$disconnect(); report.protectedFilesUnchanged = JSON.stringify(original) === JSON.stringify(fingerprints()); if (!report.protectedFilesUnchanged) { report.status = 'BLOCKED'; process.exitCode = 2; }
  fs.mkdirSync(output, { recursive: true }); report.finishedAt = new Date().toISOString(); fs.writeFileSync(path.join(output, 'login-report.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
}
