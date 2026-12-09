import fs from 'node:fs';
import path from 'node:path';
import { createCipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { parse } from 'dotenv';
import { PrismaMssql } from '@prisma/adapter-mssql';
import { PrismaClient } from '../server/src/generated/prisma/client.js';
import { cloudRoot, cloudConfirmation, loadCloudConfiguration, createCloudClient, CloudError } from '../database/cloud-config.js';
import { demoRoles, DemoAccountError, importedAccountData, maskedIdentity, sameImportedAccount, validateDemoSelection, validateSourceAccount } from '../database/demo-accounts.js';

const mode = process.argv[2] || 'preflight', output = path.join(cloudRoot, 'artifacts/staging-demo');
fs.mkdirSync(output, { recursive: true });
const report: Record<string, unknown> = { mode, startedAt: new Date().toISOString(), localAccess: 'SELECT_ONLY', cloudWrites: false };
const hashes = () => Object.fromEntries(['.env', '.env.cloud', 'database/schema.prisma', 'prisma.config.ts', ...fs.readdirSync(path.join(cloudRoot, 'database/migrations'), { withFileTypes: true }).filter(e => e.isDirectory()).map(e => `database/migrations/${e.name}/migration.sql`)].map(f => [f, createHash('sha256').update(fs.readFileSync(path.join(cloudRoot, f))).digest('hex')]));
const protectedBefore = hashes();
let local: PrismaClient | undefined, cloud: PrismaClient | undefined;
try {
  if (!['preflight', 'apply', 'verify'].includes(mode)) throw new DemoAccountError('DEMO_COMMAND_INVALID');
  if (mode === 'apply' && (!process.argv.includes('--apply') || process.argv[process.argv.indexOf('--confirm') + 1] !== `${cloudConfirmation}:THREE_OWNED_DEMO_ACCOUNTS`)) throw new DemoAccountError('DEMO_TARGET_CONFIRMATION_REQUIRED');
  for (const file of ['.env', '.env.cloud', '.env.render', '.env.demo-accounts']) execFileSync('git', ['check-ignore', '--quiet', file], { cwd: cloudRoot, stdio: 'ignore' });
  const source = parse(fs.readFileSync(path.join(cloudRoot, '.env')));
  if (source.DB_NAME !== 'MaisonDoreeDB' || !['localhost', '127.0.0.1', 'desktop-la2khpi'].includes(source.DB_SERVER?.toLowerCase() || '') || !source.DB_USER || !source.DB_PASSWORD) throw new DemoAccountError('LOCAL_READ_TARGET_MISMATCH');
  local = new PrismaClient({ adapter: new PrismaMssql({ server: source.DB_SERVER!, port: Number(source.DB_PORT || 1433), database: 'MaisonDoreeDB', user: source.DB_USER, password: source.DB_PASSWORD, pool: { min: 0, max: 1 }, options: { encrypt: source.DB_ENCRYPT !== 'false', trustServerCertificate: source.DB_TRUST_SERVER_CERTIFICATE === 'true', readOnlyIntent: true } }), log: [] });
  cloud = createCloudClient(loadCloudConfiguration());
  report.step = 'LOCAL_TARGET_CHECK';
  const [localTarget] = await local.$queryRaw<Array<{ db: string; machine: string }>>`SELECT DB_NAME() AS db, CONVERT(nvarchar(128),SERVERPROPERTY('MachineName')) AS machine`;
  report.step = 'CLOUD_TARGET_TLS_CHECK';
  // Shared hosting denies DMV VIEW SERVER STATE (297). Mandatory TLS + certificate
  // validation is enforced by createCloudClient; a successful SELECT proves the handshake.
  const [cloudTarget] = await cloud.$queryRaw<Array<{ db: string; transport: string }>>`SELECT DB_NAME() AS db, CONVERT(nvarchar(30),CONNECTIONPROPERTY('net_transport')) AS transport`;
  if (localTarget?.db !== 'MaisonDoreeDB' || localTarget.machine.toUpperCase() !== 'DESKTOP-LA2KHPI' || cloudTarget?.db !== 'db_ad1e64_maisondoreedb' || cloudTarget.transport !== 'TCP') throw new DemoAccountError('SQL_TARGET_OR_TLS_MISMATCH');
  report.targets = { local: 'MaisonDoreeDB / SELECT only', cloud: 'db_ad1e64_maisondoreedb', cloudTls: 'mandatory encryption + certificate validation; client handshake PASS', hostingDmv: 'NOT_AVAILABLE_297_NO_PRIVILEGE_CHANGES' };
  report.step = 'READ_ACCOUNT_METADATA';
  report.localAccountCounts = await local.user.groupBy({ by: ['roleCode', 'status', 'isDemo'], _count: true });
  report.cloudAccountCounts = await cloud.user.groupBy({ by: ['roleCode', 'status', 'isDemo'], _count: true });
  const history = await cloud.$queryRaw<Array<{ migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }>>`SELECT migration_name,finished_at,rolled_back_at FROM dbo._prisma_migrations ORDER BY migration_name`;
  if (history.length !== 2 || history.some(h => !h.finished_at || h.rolled_back_at)) throw new DemoAccountError('CLOUD_MIGRATION_HISTORY_UNEXPECTED');
  report.step = 'SELECT_OWNED_ACCOUNTS';
  const selection = validateDemoSelection(parse(fs.readFileSync(path.join(cloudRoot, '.env.demo-accounts'))));
  const users = await local.user.findMany({ where: { email: { in: selection.map(r => r.email) } }, orderBy: { id: 'asc' } });
  const localFingerprint = createHash('sha256').update(JSON.stringify(users)).digest('hex');
  const selected = selection.map(s => { const user = users.find(u => u.email?.toLowerCase() === s.email); validateSourceAccount(user, s.role); return user; });
  for (const user of selected) {
    for (const channel of ['EMAIL', 'SMS'] as const) {
      const verifiedAt = channel === 'EMAIL' ? user.emailVerifiedAt : user.phoneVerifiedAt;
      if (!verifiedAt) continue;
      const challenges = await local.oTPVerification.findMany({ where: { userId: user.id, channel, purpose: { in: ['REGISTER', 'LINK_CONTACT'] }, destinationNormalized: channel === 'EMAIL' ? user.email! : user.phone!, consumedAt: { gte: new Date(+verifiedAt - 2000), lte: new Date(+verifiedAt + 2000) }, attempts: { gt: 0 } }, select: { id: true } });
      const delivered = challenges.length ? await local.outboxEvent.count({ where: { eventType: 'AUTH_OTP', aggregateType: 'OTPVerification', aggregateId: { in: challenges.map(r => r.id) }, dispatchedAt: { not: null }, lastErrorCode: null, attempts: { gt: 0 } } }) : 0;
      const google = channel === 'EMAIL' && await local.oAuthAccount.count({ where: { userId: user.id, provider: 'GOOGLE', createdAt: { gte: new Date(+verifiedAt - 2000), lte: new Date(+verifiedAt + 2000) } } }) > 0 && await local.auditLog.count({ where: { actorId: user.id, action: 'AUTH.GOOGLE_LOGIN', entityId: user.id } }) > 0;
      if (!delivered && !google) throw new DemoAccountError('SOURCE_REAL_VERIFICATION_EVIDENCE_MISSING', user.roleCode);
    }
  }
  report.localVerificationEvidence = 'PASS: consumed matching challenge + accepted delivery, or original verified Google creation; no synthetic seed verification';
  if ((await cloud.role.count({ where: { code: { in: [...demoRoles] }, isSystem: true } })) !== 3) throw new DemoAccountError('CLOUD_SYSTEM_ROLES_MISSING');
  const existing = await cloud.user.findMany({ where: { OR: [{ email: { in: selected.map(u => u.email!) } }, { phone: { in: selected.flatMap(u => u.phone ? [u.phone] : []) } }] }, orderBy: { id: 'asc' } });
  for (const user of selected) {
    const overlap = existing.filter(c => c.email?.toLowerCase() === user.email?.toLowerCase() || (user.phone && c.phone === user.phone));
    if (overlap.length > 1 || (overlap.length === 1 && !sameImportedAccount(user, overlap[0]!))) throw new DemoAccountError('CLOUD_IDENTITY_CONFLICT_NO_OVERWRITE', user.roleCode);
  }
  const plan = selected.map(u => ({ source: u, existing: existing.find(c => c.email?.toLowerCase() === u.email!.toLowerCase()), cloudId: existing.find(c => c.email?.toLowerCase() === u.email!.toLowerCase())?.id ?? randomUUID() }));
  report.accounts = plan.map(p => ({ role: p.source.roleCode, identity: maskedIdentity(p.source.email), password: 'BCRYPT_COMPATIBLE_KEEP_EXISTING', verified: Boolean(p.source.emailVerifiedAt), isDemo: p.source.isDemo, action: p.existing ? 'UNCHANGED' : 'CREATE_NEW_CLOUD_ID' }));
  report.associatedDataCopied = 'NONE: no OTP/OAuth/tokens/addresses/orders/payments';
  if (mode === 'verify' && plan.some(p => !p.existing)) throw new DemoAccountError('CLOUD_DEMO_ACCOUNTS_NOT_IMPORTED');
  if (mode === 'apply' && plan.some(p => !p.existing)) {
    const keyFile = path.join(cloudRoot, '.env.demo-backup');
    if (!fs.existsSync(keyFile)) fs.writeFileSync(keyFile, `DEMO_BACKUP_KEY=${randomBytes(32).toString('base64')}\n`, { flag: 'wx', mode: 0o600 });
    execFileSync('git', ['check-ignore', '--quiet', '.env.demo-backup'], { cwd: cloudRoot, stdio: 'ignore' });
    const rawKey = parse(fs.readFileSync(keyFile)).DEMO_BACKUP_KEY || '';
    if (!/^[A-Za-z0-9+/]{43}=$/.test(rawKey)) throw new DemoAccountError('BACKUP_KEY_INVALID');
    const backupFile = path.join(output, `before-${Date.now()}-${randomUUID()}.json.enc`);
    const key = Buffer.from(rawKey, 'base64'), nonce = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, nonce);
    const payload = Buffer.from(JSON.stringify({ version: 1, target: cloudConfirmation, usersBefore: existing, createdIds: plan.filter(p => !p.existing).map(p => p.cloudId), migrationsBefore: history }));
    const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]);
    fs.writeFileSync(backupFile, JSON.stringify({ version: 1, algorithm: 'aes-256-gcm', nonce: nonce.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: encrypted.toString('base64') }), { flag: 'wx', mode: 0o600 });
    key.fill(0); payload.fill(0); report.backup = { file: path.relative(cloudRoot, backupFile).replaceAll('\\', '/'), encrypted: true, createdBeforeCloudWrites: true };
    await cloud.$transaction(async tx => {
      await tx.$executeRaw`DECLARE @r int; EXEC @r=sp_getapplock @Resource=N'staging:owned-account-transfer',@LockMode=N'Exclusive',@LockOwner=N'Transaction',@LockTimeout=10000; IF @r<0 THROW 51000,'DEMO_ACCOUNT_LOCK_UNAVAILABLE',1;`;
      const current = await tx.user.findMany({ where: { OR: [{ email: { in: selected.map(u => u.email!) } }, { phone: { in: selected.flatMap(u => u.phone ? [u.phone] : []) } }] }, orderBy: { id: 'asc' } });
      if (JSON.stringify(current) !== JSON.stringify(existing)) throw new DemoAccountError('CLOUD_CHANGED_SINCE_BACKUP');
      for (const item of plan.filter(p => !p.existing)) await tx.user.create({ data: importedAccountData(item.source, item.cloudId) });
      const admin = plan.find(p => p.source.roleCode === 'ADMIN')!;
      for (const item of plan.filter(p => !p.existing)) await tx.auditLog.create({ data: { actorId: admin.cloudId, action: 'STAGING.OWNED_ACCOUNT_IMPORT', entityType: 'User', entityId: item.cloudId, afterJson: JSON.stringify({ roleCode: item.source.roleCode, verifiedFromLocal: true, passwordHashRetained: true, isDemo: item.source.isDemo }), reason: 'Owner-authorized isolated staging demonstration; no sessions or transaction data imported.', correlationId: randomUUID() } });
    }, { isolationLevel: 'Serializable', timeout: 30000 });
    report.cloudWrites = true;
  }
  const imported = await cloud.user.findMany({ where: { email: { in: selection.map(s => s.email) } } });
  if (mode !== 'preflight' && selected.some(u => !imported.some(c => c.email?.toLowerCase() === u.email!.toLowerCase() && sameImportedAccount(u, c)))) throw new DemoAccountError('CLOUD_IMPORT_VERIFICATION_FAILED');
  if (mode !== 'preflight') {
    // Private ID-only allowlist for later production configuration. No personal identity/password hash.
    fs.writeFileSync(path.join(output, 'account-map.json'), JSON.stringify(imported.map(u => ({ role: u.roleCode, cloudId: u.id })), null, 2));
    report.cloudRoles = imported.map(u => ({ role: u.roleCode, active: u.status === 'ACTIVE', emailVerified: Boolean(u.emailVerifiedAt), hashMatchesLocal: selected.some(s => s.email?.toLowerCase() === u.email!.toLowerCase() && s.passwordHash === u.passwordHash) }));
  }
  const localAfter = await local.user.findMany({ where: { email: { in: selection.map(s => s.email) } }, orderBy: { id: 'asc' } });
  if (createHash('sha256').update(JSON.stringify(localAfter)).digest('hex') !== localFingerprint) throw new DemoAccountError('LOCAL_ACCOUNTS_CHANGED_DURING_OPERATION');
  report.localSelectedAccountsUnchanged = true;
  const historyAfter = await cloud.$queryRaw`SELECT migration_name,finished_at,rolled_back_at FROM dbo._prisma_migrations ORDER BY migration_name`;
  if (JSON.stringify(historyAfter) !== JSON.stringify(history)) throw new DemoAccountError('CLOUD_MIGRATIONS_CHANGED');
  report.cloudMigrationHistoryUnchanged = true;
  report.cloudSensitiveRowCounts = { otp: await cloud.oTPVerification.count(), refreshTokens: await cloud.refreshToken.count(), oauth: await cloud.oAuthAccount.count(), orders: await cloud.order.count(), payments: await cloud.payment.count(), importedAccountAudit: await cloud.auditLog.count({ where: { action: 'STAGING.OWNED_ACCOUNT_IMPORT', entityId: { in: plan.map(p => p.cloudId) } } }) };
  report.cloudAccountCountsAfter = await cloud.user.groupBy({ by: ['roleCode', 'status', 'isDemo'], _count: true });
  report.status = 'PASS';
} catch (error) {
  const codes: string[] = [], walk = (value: unknown, depth = 0): void => { if (!value || typeof value !== 'object' || depth > 6) return; const r = value as Record<string, unknown>; for (const k of ['code', 'number', 'originalCode']) if ((typeof r[k] === 'string' || typeof r[k] === 'number') && /^[A-Z0-9_-]{1,30}$/.test(String(r[k]))) codes.push(String(r[k])); for (const k of ['meta', 'cause', 'driverAdapterError', 'originalError', 'info']) walk(r[k], depth + 1); };
  walk(error);
  report.status = 'BLOCKED'; report.error = error instanceof DemoAccountError ? { code: error.code, role: error.role } : error instanceof CloudError ? { code: error.code } : { code: 'DEMO_DATABASE_OR_FILESYSTEM_ERROR', driverCodes: [...new Set(codes)] }; process.exitCode = 2;
} finally {
  await Promise.allSettled([local?.$disconnect(), cloud?.$disconnect()]);
  report.protectedFilesUnchanged = JSON.stringify(protectedBefore) === JSON.stringify(hashes());
  if (!report.protectedFilesUnchanged) { report.status = 'BLOCKED'; process.exitCode = 2; }
  report.finishedAt = new Date().toISOString(); fs.writeFileSync(path.join(output, `${mode}-report.json`), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
}
