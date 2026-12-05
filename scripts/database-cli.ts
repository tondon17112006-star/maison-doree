import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PrismaMssql } from '@prisma/adapter-mssql';
import { PrismaClient } from '../server/src/generated/prisma/client.js';
import { env } from '../server/src/config/env.js';
import { resolveDatabaseUrl } from '../database/connection-url.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const command = process.argv[2];
let probe: PrismaClient | undefined;
let reviewRowsBefore: Array<{ id: string; json: string }> | undefined;
try {
  if (!['deploy', 'status'].includes(command || '')) throw new Error('Use deploy or status.');
  const url = resolveDatabaseUrl(process.env);
  if (!url) throw new Error('Missing database configuration.');
  probe = new PrismaClient({ adapter: new PrismaMssql(url), log: [] });
  const target = await probe.$queryRaw<Array<{ name: string }>>`SELECT DB_NAME() AS name`;
  if (target[0]?.name !== 'MaisonDoreeDB' || env.DB_NAME !== 'MaisonDoreeDB') throw new Error('Database target mismatch.');
  const tables = await probe.$queryRaw<Array<{ name: string }>>`SELECT name FROM sys.tables WHERE is_ms_shipped=0`;
  const hasHistory = tables.some(table => table.name === '_prisma_migrations');
  const history = hasHistory ? await probe.$queryRawUnsafe<Array<{ migration_name: string; checksum: string; finished_at: Date | null; rolled_back_at: Date | null }>>('SELECT migration_name,checksum,finished_at,rolled_back_at FROM dbo._prisma_migrations') : [];
  if (command === 'deploy' && !hasHistory && tables.length > 0) throw new Error('Existing unmanaged tables require a reviewed baseline; deployment refused.');
  const migrationsRoot = path.join(root, 'database/migrations');
  const directories = fs.existsSync(migrationsRoot) ? fs.readdirSync(migrationsRoot, { withFileTypes: true }).filter(entry => entry.isDirectory()) : [];
  for (const directory of directories) {
    const sql = fs.readFileSync(path.join(migrationsRoot, directory.name, 'migration.sql'), 'utf8');
    const sqlHash = createHash('sha256').update(sql).digest('hex');
    const applied = history.find(row => row.migration_name === directory.name && row.finished_at && !row.rolled_back_at);
    if (applied && applied.checksum !== createHash('sha256').update(sql).digest('hex')) throw new Error('Applied migration checksum mismatch; history must not be rewritten.');
    // Reviewed exception: replace only Reviews' status CHECK/default. The exact
    // SQL hash is pinned; this is not a general-purpose destructive override.
    const reviewedReviewPolicy = directory.name === '202612010001_review_moderation' && sqlHash === '9e7e2f2120de358721da9a6726a61de28f6eaf233043271f16d7c4ecd571d26f';
    if (command === 'deploy' && !applied && reviewedReviewPolicy) {
      const constraints = await probe.$queryRaw<Array<{ name: string; definition: string }>>`SELECT name,definition FROM sys.check_constraints WHERE parent_object_id=OBJECT_ID('dbo.Reviews') AND name='CK_Reviews_Moderation'`;
      const defaults = await probe.$queryRaw<Array<{ name: string; definition: string }>>`SELECT name,definition FROM sys.default_constraints WHERE parent_object_id=OBJECT_ID('dbo.Reviews') AND name='Reviews_moderationStatus_df'`;
      if (constraints.length !== 1 || defaults.length !== 1 || !constraints[0]!.definition.includes('PUBLISHED') || !constraints[0]!.definition.includes('HIDDEN') || constraints[0]!.definition.includes('PENDING') || !defaults[0]!.definition.includes('PUBLISHED')) throw new Error('Review policy preflight mismatch.');
      const rows = await probe.review.findMany({ orderBy: { id: 'asc' } });
      if (rows.some(row => !['PUBLISHED', 'HIDDEN'].includes(row.moderationStatus))) throw new Error('Unexpected existing review state.');
      reviewRowsBefore = rows.map(row => ({ id: row.id, json: JSON.stringify(row) }));
      fs.mkdirSync(path.join(root, 'artifacts/prompt11'), { recursive: true });
      fs.writeFileSync(path.join(root, 'artifacts/prompt11/review-migration-before.json'), JSON.stringify({ history, rows }, null, 2));
    }
    if (command === 'deploy' && !applied && !reviewedReviewPolicy && /\b(?:DROP\s+(?:TABLE|DATABASE|COLUMN|INDEX|CONSTRAINT)|TRUNCATE\s+TABLE|DELETE\s+FROM|ALTER\s+COLUMN)\b/i.test(sql)) {
      throw new Error('Potential destructive migration requires separate review; deployment refused.');
    }
  }
  await probe.$disconnect();
  probe = undefined;
  const result = spawnSync(process.execPath, [path.join(root, 'node_modules/prisma/build/index.js'), 'migrate', command!, '--config', 'prisma.config.ts'], { cwd: root, encoding: 'utf8', env: { ...process.env, DATABASE_URL: url } });
  let output = `${result.stdout || ''}${result.stderr || ''}`;
  output = output.replaceAll(url, '[REDACTED SQL URL]').replace(/sqlserver:\/\/[^\r\n]+/gi, '[REDACTED SQL URL]');
  if (env.DB_PASSWORD) output = output.replaceAll(env.DB_PASSWORD, '[REDACTED]');
  process.stdout.write(output);
  process.exitCode = result.status ?? 1;
  if (result.status === 0 && reviewRowsBefore) {
    probe = new PrismaClient({ adapter: new PrismaMssql(url), log: [] });
    const rows = await probe.review.findMany();
    if (reviewRowsBefore.some(before => !rows.some(row => row.id === before.id && JSON.stringify(row) === before.json))) throw new Error('Original review preservation failed.');
    const afterHistory = await probe.$queryRaw<Array<{ migration_name: string; checksum: string; finished_at: Date | null; rolled_back_at: Date | null }>>`SELECT migration_name,checksum,finished_at,rolled_back_at FROM dbo._prisma_migrations`;
    if (history.some(before => !afterHistory.some(after => after.migration_name === before.migration_name && after.checksum === before.checksum && String(after.finished_at) === String(before.finished_at) && String(after.rolled_back_at) === String(before.rolled_back_at)))) throw new Error('Old migration history changed.');
    fs.writeFileSync(path.join(root, 'artifacts/prompt11/review-migration-result.json'), JSON.stringify({ status: 'PASS', migration: '202612010001_review_moderation', originalRowsPreserved: reviewRowsBefore.length, rowsAfter: rows.length, oldMigrationHistoryUnchanged: true, scope: 'Only CHECK/default; no row update/delete or table reset' }, null, 2));
    console.log('REVIEW_POLICY_MIGRATION: PASS; original rows and old history preserved.');
  }
} catch {
  console.error('DATABASE_MIGRATION_BLOCKED: verify target, privileges, migration SQL/history and configuration. No secrets displayed.');
  process.exitCode = 2;
} finally {
  await probe?.$disconnect();
}
