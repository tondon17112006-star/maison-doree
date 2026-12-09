import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { parse } from 'dotenv';
import { cloudRoot, loadCloudConfiguration, createCloudClient } from '../database/cloud-config.js';
import { stagingSettings } from '../server/src/deployment/staging.js';

const output = path.join(cloudRoot, 'artifacts/staging-demo'), report: Record<string, unknown> = { databaseAccess: 'READ_ONLY', status: 'BLOCKED' };
const cloud = createCloudClient(loadCloudConfiguration());
try {
  execFileSync('git', ['check-ignore', '--quiet', '.env.render'], { cwd: cloudRoot, stdio: 'ignore' });
  const map = JSON.parse(fs.readFileSync(path.join(output, 'account-map.json'), 'utf8')) as Array<{ role: string; cloudId: string }>;
  if (map.length !== 3 || new Set(map.map(r => r.role)).size !== 3 || !['ADMIN', 'STAFF', 'CUSTOMER'].every(role => map.some(r => r.role === role))) throw new Error('DEMO_ACCOUNT_MAP_REQUIRED');
  const users = await cloud.user.findMany({ where: { id: { in: map.map(r => r.cloudId) } }, select: { id: true, roleCode: true, status: true, emailVerifiedAt: true, passwordHash: true, deletedAt: true, isDemo: true } });
  if (users.length !== 3 || users.some(u => u.isDemo || !u.emailVerifiedAt || !u.passwordHash || u.status !== 'ACTIVE' || u.deletedAt || !map.some(r => r.cloudId.toLowerCase() === u.id.toLowerCase() && r.role === u.roleCode))) throw new Error('DEMO_CLOUD_ACCOUNTS_NOT_READY');
  const file = path.join(cloudRoot, '.env.render'), before = fs.readFileSync(file, 'utf8'), source = parse(before), config = loadCloudConfiguration();
  const values: Record<string, string> = { NODE_ENV: 'production', APP_STAGE: 'staging', STAGING_DEMO_ENABLED: 'true', STAGING_DEMO_USER_IDS: map.map(r => r.cloudId).join(','), AUTH_REGISTRATION_ENABLED: 'false', AUTH_EMAIL_ACTIONS_ENABLED: 'false', AUTH_OUTBOX_WORKER_ENABLED: 'false', MAIL_ENABLED: 'false', SMS_ENABLED: 'false', GOOGLE_ENABLED: 'false', VNPAY_ENABLED: 'false', MOMO_ENABLED: 'false', DB_SERVER: config.server, DB_PORT: String(config.port), DB_NAME: config.database, DB_USER: config.user, DB_PASSWORD: config.password, DB_ENCRYPT: 'true', DB_TRUST_SERVER_CERTIFICATE: 'false' };
  // The previous staging JWT key appeared in IDE context. Rotate only this private,
  // not-yet-deployed configuration; local .env/session keys are never modified.
  if (source.STAGING_DEMO_KEY_ROTATED !== 'true') { values.JWT_ACCESS_SECRET = randomBytes(32).toString('base64'); values.STAGING_DEMO_KEY_ROTATED = 'true'; report.stagingJwtKeyRotated = true; }
  else report.stagingJwtKeyRotated = false;
  const quote = (value: string) => { if (/[\r\n]/.test(value)) throw new Error('DEMO_ENV_NEWLINES_FORBIDDEN'); for (const q of ["'", '"', '`']) if (!value.includes(q)) return `${q}${value}${q}`; throw new Error('DEMO_ENV_QUOTING_UNSUPPORTED'); };
  let content = before.replace(/\r\n/g, '\n');
  for (const [key, value] of Object.entries(values)) { const pattern = new RegExp(`^${key}=.*$`, 'm'); content = pattern.test(content) ? content.replace(pattern, () => `${key}=${quote(value)}`) : `${content.trimEnd()}\n${key}=${quote(value)}\n`; }
  const parsed = parse(content); if (parsed.DB_USER !== config.user || parsed.DB_PASSWORD !== config.password) throw new Error('DEMO_ENV_ROUNDTRIP_FAILED');
  stagingSettings(parsed);
  fs.writeFileSync(file, content, { mode: 0o600 });
  report.status = 'PASS'; report.mailjetDeferred = true; report.selectedAccounts = 3; report.secretsPrinted = false; report.localEnvironmentModified = false; report.missingRenderVariables = ['WEB_ORIGIN'].filter(k => !parsed[k]?.trim());
} catch { report.error = 'STAGING_RENDER_PREPARATION_BLOCKED_CHECK_PRIVATE_CONFIG_AND_ACCOUNT_MAP'; process.exitCode = 2; }
finally { await cloud.$disconnect(); fs.mkdirSync(output, { recursive: true }); fs.writeFileSync(path.join(output, 'prepare-render-report.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report)); }
