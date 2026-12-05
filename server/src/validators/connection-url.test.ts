import { describe, expect, it } from 'vitest';
import { resolveDatabaseUrl } from '../../../database/connection-url.js';

describe('SQL Server CLI URL configuration (synthetic values only)', () => {
  it('preserves explicitly supplied migration configuration', () => {
    expect(resolveDatabaseUrl({ DATABASE_URL: 'sqlserver://test-host:1433;database=test' })).toBe('sqlserver://test-host:1433;database=test');
  });
  it('can generate without credentials and does not invent a password', () => {
    expect(resolveDatabaseUrl({})).toBeUndefined();
  });
  it('braces delimiter characters while preserving significant password whitespace', () => {
    const url = resolveDatabaseUrl({ DB_USER: 'test-user', DB_PASSWORD: ' fixture; # value ', DB_NAME: 'fixture' });
    expect(url).toContain('password={ fixture; # value }');
    expect(url).toContain('database={fixture}');
  });
  it('rejects embedded braces with a safe message instead of disclosing input', () => {
    expect(() => resolveDatabaseUrl({ DB_USER: 'fixture', DB_PASSWORD: 'private-fixture}' })).toThrow('Configure DATABASE_URL explicitly');
  });
});
