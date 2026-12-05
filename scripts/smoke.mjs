import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';

loadDotenv({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
const apiUrl = (process.env.VITE_API_URL || 'http://localhost:3000/api/v1').replace(/\/$/, '');
const webUrl = process.env.SMOKE_WEB_URL || 'http://localhost:5173';

try {
  const web = await fetch(webUrl, { signal: AbortSignal.timeout(10_000) });
  assert.equal(web.status, 200, 'Frontend must return HTTP 200');
  assert.match(await web.text(), /<div\s+id="root"/);
  console.log('PASS: Vite frontend serves the React entry page.');

  const health = await fetch(`${apiUrl}/health`, {
    headers: { Origin: new URL(webUrl).origin },
    signal: AbortSignal.timeout(10_000),
  });
  assert.equal(health.status, 200, 'Real API health must return HTTP 200');
  assert.equal(health.headers.get('access-control-allow-origin'), new URL(webUrl).origin);
  const body = await health.json();
  assert.equal(body.data.status, 'ok');
  assert.equal(body.data.service, 'maison-doree-api');
  assert.equal(typeof body.meta.requestId, 'string');
  console.log('PASS: Real Express health API and frontend CORS origin.');

  const ready = await fetch(`${apiUrl}/health/ready`, { signal: AbortSignal.timeout(15_000) });
  const readinessBody = await ready.json();
  if (ready.status === 200) {
    assert.equal(readinessBody.data.status, 'ready');
    assert.equal(readinessBody.data.database, 'connected');
    console.log('PASS: SQL Server connection readiness. Schema migrations are a separate gate.');
  } else {
    assert.equal(ready.status, 503);
    assert.ok(['DATABASE_NOT_CONFIGURED', 'DATABASE_UNAVAILABLE'].includes(readinessBody.error.code));
    console.log(`BLOCKED: SQL Server readiness (${readinessBody.error.code}). No database PASS recorded.`);
    if (process.argv.includes('--require-db')) process.exitCode = 2;
  }
  console.log('Browser rendering and frontend Axios calls must also be checked in the browser.');
} catch {
  console.error('FAIL: Smoke check failed. Check frontend/API startup and their configured URLs.');
  process.exitCode = 1;
}
