import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getPrismaClient, disconnectDatabase } from '../server/src/config/prisma.js';

let stage = 'connect';
try {
  const db = getPrismaClient();
  stage = 'table inventory';
  const tables = await db.$queryRaw<Array<{ name: string }>>`SELECT name FROM sys.tables WHERE is_ms_shipped=0`;
  const schema = fs.readFileSync(fileURLToPath(new URL('../database/schema.prisma', import.meta.url)), 'utf8');
  const expected = [...schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)].map(match => /@@map\("(\w+)"\)/.exec(match[2]!)?.[1] || match[1]!);
  const missing = expected.filter(name => !tables.some(table => table.name === name));
  if (missing.length) throw new Error('Missing model tables.');
  stage = 'constraint metadata';
  const invalidForeignKeys = await db.$queryRaw<Array<{ count: number }>>`SELECT COUNT(*) AS count FROM sys.foreign_keys WHERE is_disabled=1 OR is_not_trusted=1 OR delete_referential_action<>0 OR update_referential_action<>0`;
  const invalidChecks = await db.$queryRaw<Array<{ count: number }>>`SELECT COUNT(*) AS count FROM sys.check_constraints WHERE is_disabled=1 OR is_not_trusted=1`;
  if (invalidForeignKeys[0]?.count || invalidChecks[0]?.count) throw new Error('Disabled/untrusted constraints.');
  const metadata = await db.$queryRaw<Array<{ foreignKeys: number; checks: number; uniqueIndexes: number; filteredIndexes: number; primaryKeys: number; triggers: number }>>`SELECT (SELECT COUNT(*) FROM sys.foreign_keys) AS foreignKeys,(SELECT COUNT(*) FROM sys.check_constraints) AS checks,(SELECT COUNT(*) FROM sys.indexes i JOIN sys.tables t ON t.object_id=i.object_id WHERE t.is_ms_shipped=0 AND i.is_unique=1 AND i.index_id>0) AS uniqueIndexes,(SELECT COUNT(*) FROM sys.indexes i JOIN sys.tables t ON t.object_id=i.object_id WHERE t.is_ms_shipped=0 AND i.has_filter=1) AS filteredIndexes,(SELECT COUNT(*) FROM sys.key_constraints WHERE type='PK') AS primaryKeys,(SELECT COUNT(*) FROM sys.triggers WHERE parent_class=1) AS triggers`;
  if (!metadata[0] || metadata[0].foreignKeys < 25 || metadata[0].filteredIndexes < 2 || metadata[0].checks < 20 || metadata[0].primaryKeys < expected.length) throw new Error('Insufficient schema constraints.');
  stage = 'seed counts';
  const names = ['Roles','Users','Categories','MenuItems','MenuItemImages','DiningAreas','RestaurantTables','RestaurantHours','RestaurantSettings','Orders','Payments','Reviews'];
  const counts: Record<string, number> = {};
  for (const name of names) {
    if (!expected.includes(name)) throw new Error('Unexpected mapped table name.');
    const rows = await db.$queryRawUnsafe<Array<{ count: number }>>(`SELECT COUNT(*) AS count FROM [dbo].[${name}]`);
    counts[name] = rows[0]?.count || 0;
  }
  if (counts.Roles! < 3 || counts.Users! < 3 || counts.Categories! < 6 || counts.MenuItems! < 30 || counts.DiningAreas! < 3 || counts.RestaurantTables! < 20 || counts.RestaurantHours! < 7) throw new Error('Missing seed records.');
  stage = 'migration history';
  const migrations = await db.$queryRaw<Array<{ migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }>>`SELECT migration_name,finished_at,rolled_back_at FROM dbo._prisma_migrations ORDER BY started_at`;
  if (migrations.length === 0 || migrations.some(row => !row.finished_at && !row.rolled_back_at)) throw new Error('Migration incomplete.');
  console.log(JSON.stringify({ status: 'PASS', applicationTables: expected.length, totalTables: tables.length, metadata: metadata[0], counts, migrations: migrations.filter(row => row.finished_at && !row.rolled_back_at).map(row => row.migration_name) }));
} catch {
  console.error(`DATABASE_VERIFICATION_FAILED at ${stage}. No secrets or row data displayed.`);
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
