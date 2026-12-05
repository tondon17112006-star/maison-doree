import { AppError, type SafeErrorDiagnostics } from '../middlewares/error-handler.js';

const driverCodes = new Set(['ELOGIN', 'ETIMEOUT', 'ETIMEDOUT', 'ECONNREFUSED', 'ENOTFOUND', 'ESOCKET', 'EREQUEST', 'ECONNCLOSED', 'EINSTLOOKUP']);
const containerKeys = ['cause', 'originalError', 'info', 'meta', 'driverAdapterError', 'errors', 'precedingErrors'];

// Inspect only known error containers and numeric/coded metadata. Raw messages,
// stack traces and connection objects are never serialized or logged.
export function databaseUnavailableError(error: unknown): AppError {
  const diagnostics: SafeErrorDiagnostics = {};
  const visited = new Set<object>();
  const queue: unknown[] = [error];
  let failureKind: 'AuthenticationFailed' | 'DatabaseDoesNotExist' | undefined;
  while (queue.length > 0 && visited.size < 40) {
    const current = queue.shift();
    if (typeof current !== 'object' || current === null || visited.has(current)) continue;
    visited.add(current);
    if (Array.isArray(current)) {
      queue.push(...current.slice(0, 10));
      continue;
    }
    const record = current as Record<string, unknown>;
    for (const key of ['code', 'originalCode']) {
      const code = record[key];
      if (typeof code === 'string' && driverCodes.has(code)) {
        if (!diagnostics.driverCode || code !== 'ESOCKET') diagnostics.driverCode = code;
      }
    }
    if (record.kind === 'DatabaseDoesNotExist') failureKind = 'DatabaseDoesNotExist';
    else if (record.kind === 'AuthenticationFailed' && !failureKind) failureKind = 'AuthenticationFailed';
    const numericKeys = record.kind === 'mssql' ? ['number', 'originalCode', 'code'] : ['number', 'originalCode'];
    for (const key of numericKeys) {
      const raw = record[key];
      const number = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\d{1,5}$/.test(raw) ? Number(raw) : undefined;
      if (number !== undefined && Number.isInteger(number) && number > 0 && number < 100000) {
        // Keep specific database-access errors instead of a generic login error.
        if (!diagnostics.sqlErrorNumber || [4060, 916, 229].includes(number)) diagnostics.sqlErrorNumber = number;
      }
    }
    for (const key of containerKeys) if (record[key] !== undefined) queue.push(record[key]);
  }

  let message = 'Chưa thể kết nối cơ sở dữ liệu. Kiểm tra SQL Server và cấu hình kết nối.';
  if ([4060, 916].includes(diagnostics.sqlErrorNumber ?? 0) || failureKind === 'DatabaseDoesNotExist') {
    message = 'SQL Server không mở được database hoặc login chưa có quyền truy cập. Kiểm tra DB_NAME và quyền của login.';
  } else if (diagnostics.sqlErrorNumber === 229) {
    message = 'SQL Server từ chối quyền thực hiện truy vấn. Kiểm tra quyền của login trên database.';
  } else if (diagnostics.sqlErrorNumber === 18456 || diagnostics.driverCode === 'ELOGIN' || failureKind === 'AuthenticationFailed') {
    message = 'SQL Server từ chối đăng nhập. Kiểm tra DB_USER, DB_PASSWORD và SQL Server Authentication.';
  } else if (['ETIMEOUT', 'ETIMEDOUT', 'ECONNREFUSED', 'ENOTFOUND', 'ESOCKET', 'EINSTLOOKUP'].includes(diagnostics.driverCode ?? '')) {
    message = 'Driver không kết nối được SQL Server. Kiểm tra DB_SERVER, DB_PORT, TCP/IP và chứng chỉ.';
  }
  return new AppError(503, 'DATABASE_UNAVAILABLE', message, diagnostics);
}
