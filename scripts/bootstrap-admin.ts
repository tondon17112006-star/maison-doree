import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getPrismaClient, disconnectDatabase } from '../server/src/config/prisma.js';
import { bootstrapVerifiedAdministrator } from '../server/src/modules/staff/admin-bootstrap.js';

try {
  const args = process.argv.slice(2);
  if (args.length !== 5 || args[0] !== '--apply' || args[1] !== '--email' || args[3] !== '--confirm') throw new Error('Usage: npm run accounts:bootstrap-admin -- --apply --email <verified-email> --confirm "MaisonDoreeDB:ADMIN:<verified-email>"');
  const email = z.email().max(320).parse(args[2]).trim().toLowerCase();
  console.log(JSON.stringify(await bootstrapVerifiedAdministrator(getPrismaClient(), { email, confirmation: args[4]!, requestId: randomUUID() })));
} catch (error) {
  const code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' ? error.code : 'BOOTSTRAP_INVALID_ARGUMENTS';
  console.error(JSON.stringify({ status: 'BLOCKED', code })); process.exitCode = 1;
} finally { await disconnectDatabase(); }
