import { describe, expect, it } from 'vitest';
import { parseEnvironment } from './environment.js';

describe('environment validation', () => {
  it('allows development to start with missing database credentials and explicit database target', () => {
    const config = parseEnvironment({ DB_USER: '', DB_PASSWORD: '', DATABASE_URL: '' });
    expect(config.API_PORT).toBe(3000);
    expect(config.DB_NAME).toBe('MaisonDoreeDB');
    expect(config.DB_USER).toBeUndefined();
    expect(config.DB_PASSWORD).toBeUndefined();
    expect(config.DATABASE_URL).toBeUndefined();
  });

  it.each(['0', '65536', '3000oops', '3.5', ''])('rejects invalid API port %s', (port) => {
    expect(() => parseEnvironment({ API_PORT: port })).toThrow('API_PORT');
  });

  it('does not parse a false string as a truthy TLS flag', () => {
    const config = parseEnvironment({ DB_TRUST_SERVER_CERTIFICATE: 'false' });
    expect(config.DB_TRUST_SERVER_CERTIFICATE).toBe(false);
  });

  it('requires encrypted and validated database TLS in production', () => {
    expect(() => parseEnvironment({ NODE_ENV: 'production', DB_TRUST_SERVER_CERTIFICATE: 'true' })).toThrow('DB_TRUST_SERVER_CERTIFICATE');
    expect(() => parseEnvironment({ NODE_ENV: 'production', DB_TRUST_SERVER_CERTIFICATE: 'false', DB_ENCRYPT: 'false' })).toThrow('DB_ENCRYPT');
    expect(parseEnvironment({ NODE_ENV: 'production', WEB_ORIGIN: 'https://frontend.example.invalid', DB_TRUST_SERVER_CERTIFICATE: 'false' }).DB_ENCRYPT).toBe(true);
  });

  it.each([undefined, 'http://frontend.example.invalid', 'https://localhost:5173', 'https://127.0.0.2', 'https://[::1]'])('rejects missing/insecure/loopback production origin %s', WEB_ORIGIN => {
    expect(() => parseEnvironment({ NODE_ENV: 'production', DB_TRUST_SERVER_CERTIFICATE: 'false', ...(WEB_ORIGIN ? { WEB_ORIGIN } : {}) })).toThrow('WEB_ORIGIN');
  });
  it('does not leak malformed production origin through URL parser errors', () => {
    try { parseEnvironment({ NODE_ENV: 'production', WEB_ORIGIN: 'malformed-sensitive-origin', DB_TRUST_SERVER_CERTIFICATE: 'false' }); expect.fail('origin accepted'); }
    catch (error) { expect(String(error)).toContain('WEB_ORIGIN'); expect(String(error)).not.toContain('malformed-sensitive-origin'); }
  });

  it('rejects non-SQL Server URLs and invalid origins without leaking their values', () => {
    const source = { DATABASE_URL: 'sqlite://private-password', WEB_ORIGIN: 'https://example.com/extra-path' };
    expect(() => parseEnvironment(source)).toThrow('DATABASE_URL');
    try {
      parseEnvironment(source);
    } catch (error) {
      expect(String(error)).not.toContain('private-password');
      expect(String(error)).not.toContain('extra-path');
    }
  });
});
