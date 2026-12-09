import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { parse } from 'dotenv';
import request from 'supertest';
import { cloudRoot, createCloudClient, loadCloudConfiguration } from '../database/cloud-config.js';
const output = path.join(cloudRoot, 'artifacts/staging-demo'), report: Record<string, unknown> = { databaseAccess: 'SELECT_ONLY', providersCalled: false, workersStarted: false, tests: 0 };
const db = createCloudClient(loadCloudConfiguration()); let disconnect: (() => Promise<void>) | undefined;
function check(ok: unknown, code: string) { if (!ok) throw new Error(code); report.tests = Number(report.tests) + 1; }
try {
  const source = parse(fs.readFileSync(path.join(cloudRoot, '.env.render')));
  Object.assign(process.env, source, { NODE_ENV: 'production', WEB_ORIGIN: 'https://staging-check.example.invalid' });
  const load = (file: string) => import(pathToFileURL(path.join(cloudRoot, 'server/dist', file)).href);
  const { stagingSettings, accountAllowedInEnvironment, requiresLivePolicies } = await load('deployment/staging.js');
  const config = stagingSettings(); check(config.demo, 'DEMO_PROFILE_REQUIRED');
  const { createApp } = await load('app.js'), { ENV_FILE_LOADED } = await load('config/env.js');
  disconnect = (await load('config/prisma.js')).disconnectDatabase;
  check(!ENV_FILE_LOADED, 'LOCAL_DOTENV_LOADED');
  const settings = await db.restaurantSetting.findMany({ orderBy: { key: 'asc' } });
  const history = await db.$queryRaw`SELECT migration_name,checksum,finished_at,rolled_back_at FROM dbo._prisma_migrations ORDER BY migration_name`;
  const users = await db.user.findMany({ select: { id: true, roleCode: true, status: true, emailVerifiedAt: true, phoneVerifiedAt: true, isDemo: true, deletedAt: true } });
  check(users.length === 3 && new Set(users.map(u => u.roleCode)).size === 3, 'THREE_ROLES_REQUIRED');
  const { usableUser } = await load('modules/session/session.service.js');
  for (const user of users) check(usableUser(user), `${user.roleCode}_NOT_USABLE`);
  check(!accountAllowedInEnvironment({ id: randomUUID(), isDemo: false }), 'NON_ALLOWLIST_ACCOUNT_ACCEPTED');
  const { readPolicy } = await load('modules/reservations/reservation.rules.js'), { readOrderPolicy } = await load('modules/orders/order.rules.js');
  const booking = readPolicy(settings, requiresLivePolicies()), order = readOrderPolicy(settings, requiresLivePolicies());
  check(Boolean(booking && order), 'STAGING_POLICIES_FAILED');
  let productionRejectsDemo = false; try { readPolicy(settings, true); } catch { productionRejectsDemo = true; }
  check(productionRejectsDemo, 'NORMAL_PRODUCTION_POLICY_GUARD_LOST');
  const app = createApp({ logging: false });
  check((await request(app).get('/api/v1/health/ready')).status === 200, 'READINESS_FAILED');
  const features = await request(app).get('/api/v1/auth/features'); check(features.body.data?.demo && !features.body.data.registrationEnabled && !features.body.data.emailActionsEnabled, 'FEATURE_FLAGS_FAILED');
  for (const url of ['register', 'resend-otp', 'password/request', 'password/verify', 'password/reset', 'staff-invitation/accept']) check((await request(app).post(`/api/v1/auth/${url}`).send({})).status === 503, 'EMAIL_OR_REGISTRATION_NOT_BLOCKED');
  for (const role of ['admin', 'staff', 'customer']) check((await request(app).get(`/api/v1/auth/${role}`)).status === 401, 'ANONYMOUS_ROLE_ACCESS_ACCEPTED');
  const csrf = await request(app).get('/api/v1/auth/csrf'); check((csrf.headers['set-cookie'] as unknown as string[]).some(c => c.startsWith('md_csrf=') && c.includes('Secure') && c.includes('HttpOnly') && c.includes('SameSite=None')), 'COOKIE_SECURITY_FAILED');
  check(JSON.stringify(settings) === JSON.stringify(await db.restaurantSetting.findMany({ orderBy: { key: 'asc' } })), 'SETTINGS_CHANGED');
  check(JSON.stringify(history) === JSON.stringify(await db.$queryRaw`SELECT migration_name,checksum,finished_at,rolled_back_at FROM dbo._prisma_migrations ORDER BY migration_name`), 'MIGRATIONS_CHANGED');
  report.status = 'PASS'; report.readinessHttp = 200; report.cloudAccounts = 3; report.existingDemoPoliciesValidatedWithoutChanges = true; report.productionStillRejectsDemoPolicies = true; report.passwordLogin = 'SEPARATE_OWNER_PASSWORD_CHECK';
} catch (error) { report.status = 'BLOCKED'; report.error = error instanceof Error && /^[A-Z0-9_]+$/.test(error.message) ? error.message : 'STAGING_READONLY_CHECK_FAILED'; process.exitCode = 2; }
finally { await disconnect?.(); await db.$disconnect(); fs.mkdirSync(output, { recursive: true }); report.finishedAt = new Date().toISOString(); fs.writeFileSync(path.join(output, 'readonly-report.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report)); }
