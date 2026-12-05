import { describe, expect, it } from 'vitest';
import { databaseUnavailableError } from './database-error.js';
import { missingDatabaseVariables } from '../validators/database.js';
import { parseEnvironment } from '../validators/environment.js';

describe('safe database configuration diagnostics', () => {
  it.each([
    [{}, ['DB_USER', 'DB_PASSWORD']],
    [{ DB_USER: 'test-login' }, ['DB_PASSWORD']],
    [{ DB_PASSWORD: 'test-only-value' }, ['DB_USER']],
    [{ DB_USER: 'test-login', DB_PASSWORD: 'test-only-value' }, []],
  ])('lists only the missing credential variable names', (source, expected) => {
    expect(missingDatabaseVariables(source)).toEqual(expected);
  });

  it('does not strip significant characters from a nonblank password', () => {
    const source = { DB_USER: 'test-login', DB_PASSWORD: ' test # value ' };
    expect(parseEnvironment(source).DB_PASSWORD).toBe(source.DB_PASSWORD);
  });

  it('preserves a real SQL error number without returning raw messages', () => {
    const error = { code: 'ELOGIN', message: 'password=private-test-value', originalError: { info: { number: 18456 } } };
    const result = databaseUnavailableError(error);
    expect(result.diagnostics).toEqual({ driverCode: 'ELOGIN', sqlErrorNumber: 18456 });
    expect(result.message).toContain('DB_PASSWORD');
    expect(JSON.stringify(result)).not.toContain('private-test-value');
  });

  it('handles Prisma nested metadata, specific access errors and cycles', () => {
    const error: Record<string, unknown> = { code: 'ELOGIN', originalError: { number: 18456 }, meta: { driverAdapterError: { cause: { originalCode: '4060', originalMessage: 'private-test-value' } } } };
    error.cause = error;
    const result = databaseUnavailableError(error);
    expect(result.diagnostics?.sqlErrorNumber).toBe(4060);
    expect(result.message).toContain('DB_NAME');
    expect(JSON.stringify(result)).not.toContain('private-test-value');
  });

  it('does not pass arbitrary error codes or objects through diagnostics', () => {
    const result = databaseUnavailableError({ code: 'secret-test-value', connection: { password: 'private-test-value' } });
    expect(result.diagnostics).toEqual({});
  });

  it('recognizes the installed adapter originalCode field without serializing originalMessage', () => {
    const result = databaseUnavailableError({ meta: { driverAdapterError: { cause: {
      kind: 'AuthenticationFailed', originalCode: 'ELOGIN', originalMessage: 'password=private-test-value',
    } } } });
    expect(result.diagnostics).toEqual({ driverCode: 'ELOGIN' });
    expect(result.message).toContain('DB_PASSWORD');
    expect(JSON.stringify(result)).not.toContain('private-test-value');
  });

  it('explains a typed database failure without inventing a driver code or SQL number', () => {
    const result = databaseUnavailableError({ cause: { kind: 'DatabaseDoesNotExist', originalMessage: 'private-test-value' } });
    expect(result.message).toContain('DB_NAME');
    expect(result.diagnostics).toEqual({});
  });

  it('preserves the installed adapter numeric mssql code for a permission error', () => {
    const result = databaseUnavailableError({ meta: { driverAdapterError: { cause: {
      kind: 'mssql', code: 229, originalCode: 'EREQUEST', message: 'private-test-value',
    } } } });
    expect(result.diagnostics).toEqual({ driverCode: 'EREQUEST', sqlErrorNumber: 229 });
    expect(result.message).toContain('quyền');
    expect(JSON.stringify(result)).not.toContain('private-test-value');
  });
});
