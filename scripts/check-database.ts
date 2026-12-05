import { disconnectDatabase } from '../server/src/config/prisma.js';
import { AppError } from '../server/src/middlewares/error-handler.js';
import { probeDatabase } from '../server/src/services/health.service.js';
import { ENV_FILE_LOADED, ENV_FILE_PATH } from '../server/src/config/env.js';

// Read-only connection check through the same Prisma singleton as HTTP readiness.
// Never print connection strings, driver messages or credentials.
try {
  await probeDatabase();
  console.log(JSON.stringify({ status: 'PASS', check: 'prisma-sql-server-select-1', envFile: ENV_FILE_PATH, envFileLoaded: ENV_FILE_LOADED }));
} catch (error: unknown) {
  const knownError = error instanceof AppError;
  console.log(JSON.stringify({
    status: 'BLOCKED',
    check: 'prisma-sql-server-select-1',
    code: knownError ? error.code : 'DATABASE_UNAVAILABLE',
    message: knownError ? error.message : 'Không thể xác minh kết nối SQL Server.',
    envFile: ENV_FILE_PATH,
    envFileLoaded: ENV_FILE_LOADED,
    ...(knownError ? error.diagnostics : {}),
  }));
  process.exitCode = 2;
} finally {
  try {
    await disconnectDatabase();
  } catch {
    console.error('Không thể đóng kết nối SQL Server sạch sẽ.');
    process.exitCode = 2;
  }
}
