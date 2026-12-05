import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from './app.js';
import { AppError } from './middlewares/error-handler.js';
import { databaseUnavailableError } from './services/database-error.js';

// HTTP contract tests use an injected probe. They do not prove a SQL connection.
describe('API HTTP contracts (database probe injected)', () => {
  it('keeps liveness independent from database configuration', async () => {
    const probe = vi.fn(async () => { throw new Error('Database offline'); });
    const response = await request(createApp({ readinessProbe: probe, logging: false }))
      .get('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({ status: 'ok', service: 'maison-doree-api' });
    expect(new Date(response.body.data.timestamp).toISOString()).toBe(response.body.data.timestamp);
    expect(response.body.meta.requestId).toBe(response.headers['x-request-id']);
    expect(probe).not.toHaveBeenCalled();
    expect(response.headers['x-powered-by']).toBeUndefined();
    expect(response.headers['x-content-type-options']).toBe('nosniff');
  });

  it('reports ready only after the readiness probe resolves', async () => {
    const probe = vi.fn(async () => undefined);
    const response = await request(createApp({ readinessProbe: probe, logging: false }))
      .get('/api/v1/health/ready');

    expect(response.status).toBe(200);
    expect(probe).toHaveBeenCalledOnce();
    expect(response.body.data).toEqual({ status: 'ready', database: 'connected' });
  });

  it('returns an explicit unconfigured state without treating liveness as a failure', async () => {
    const response = await request(createApp({
      logging: false,
      readinessProbe: async () => { throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Cơ sở dữ liệu chưa được cấu hình.'); },
    })).get('/api/v1/health/ready');

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('DATABASE_NOT_CONFIGURED');
    expect(response.body.data).toBeUndefined();
  });

  it('turns unexpected database errors into 503 and redacts SQL/credential details', async () => {
    const secretDetail = 'Login failed; password=private-value; SELECT secret FROM users';
    const response = await request(createApp({
      logging: false,
      readinessProbe: async () => { throw new Error(secretDetail); },
    })).get('/api/v1/health/ready');

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('DATABASE_UNAVAILABLE');
    expect(response.text).not.toContain(secretDetail);
    expect(response.text).not.toContain('private-value');
    expect(response.body.error.stack).toBeUndefined();
  });

  it('exposes only safe driver codes and missing-variable names on readiness failures', async () => {
    const missing = await request(createApp({ logging: false, readinessProbe: async () => {
      throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Thiếu DB_PASSWORD.', { missingVariables: ['DB_PASSWORD'] });
    } })).get('/api/v1/health/ready');
    expect(missing.status).toBe(503);
    expect(missing.body.error.missingVariables).toEqual(['DB_PASSWORD']);
    const failed = await request(createApp({ logging: false, readinessProbe: async () => {
      throw databaseUnavailableError({ code: 'ELOGIN', message: 'password=private-test-value', originalError: { number: 18456 } });
    } })).get('/api/v1/health/ready');
    expect(failed.status).toBe(503);
    expect(failed.body.error.driverCode).toBe('ELOGIN');
    expect(failed.body.error.sqlErrorNumber).toBe(18456);
    expect(failed.text).not.toContain('private-test-value');
  });

  it('allows the configured frontend origin and rejects a different browser origin', async () => {
    const app = createApp({ webOrigin: 'http://localhost:5173', logging: false });
    const allowed = await request(app).get('/api/v1/health').set('Origin', 'http://localhost:5173');
    const denied = await request(app).get('/api/v1/health').set('Origin', 'https://untrusted.example');

    expect(allowed.status).toBe(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns a structured 404 and safe errors for malformed or oversized JSON', async () => {
    const app = createApp({ logging: false });
    const missing = await request(app).get('/api/v1/not-a-route?password=private-value');
    const malformed = await request(app).post('/api/v1/not-a-route').set('Content-Type', 'application/json').send('{"bad":');
    const oversized = await request(app).post('/api/v1/not-a-route').send({ value: 'a'.repeat(70000) });

    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
    expect(missing.text).not.toContain('private-value');
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe('INVALID_JSON');
    expect(oversized.status).toBe(413);
    expect(oversized.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});
