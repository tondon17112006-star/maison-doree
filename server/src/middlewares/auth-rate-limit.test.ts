import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { authRateLimit } from './auth-rate-limit.js';
import { errorHandler } from './error-handler.js';

describe('auth preflight rate limiter (HTTP logic, not SQL integration)', () => {
  it('bounds requests, ignores spoofed forwarding headers and exposes Retry-After', async () => {
    let at = 1000;
    const app = express();
    app.use(authRateLimit(() => at));
    app.get('/', (_req, res) => res.json({ accepted: true }));
    app.use(errorHandler);
    for (let index = 0; index < 30; index++) {
      const response = await request(app).get('/').set('X-Forwarded-For', `192.0.2.${index}`);
      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
    }
    const denied = await request(app).get('/').set('X-Forwarded-For', '192.0.2.200');
    expect(denied.status).toBe(429);
    expect(denied.body.error.code).toBe('AUTH_RATE_LIMITED');
    expect(denied.headers['retry-after']).toBe('60');
    at += 60_000;
    expect((await request(app).get('/')).status).toBe(200);
  });
});
