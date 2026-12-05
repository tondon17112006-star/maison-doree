import assert from 'node:assert/strict';
import net from 'node:net';
import { randomBytes } from 'node:crypto';

// A separate process exercises the real adapter's network-failure path. It does
// not stop SQL Server, alter the live connection or inject a fake repository.
const reserved = net.createServer();
await new Promise<void>(resolve => reserved.listen(0, '127.0.0.1', resolve));
const address = reserved.address();
assert.ok(address && typeof address !== 'string');
await new Promise<void>((resolve, reject) => reserved.close(error => error ? reject(error) : resolve()));
process.env.DB_SERVER = '127.0.0.1';
process.env.DB_PORT = String(address.port);
process.env.DB_NAME = 'MaisonDoreeDB';
process.env.DB_USER = 'transport-probe-only';
process.env.DB_PASSWORD = randomBytes(32).toString('base64url');
const { createApp } = await import('../server/src/app.js');
const { disconnectDatabase } = await import('../server/src/config/prisma.js');
const server = createApp({ logging: false }).listen(0, '127.0.0.1');
await new Promise<void>(resolve => server.once('listening', resolve));
const endpoint = server.address();
assert.ok(endpoint && typeof endpoint !== 'string');
let passed = 0;
try {
  for (const route of ['/health/ready', '/categories', '/menu-items', '/menu-items/khong-ton-tai', '/dining-areas', '/restaurant-tables']) {
    const response: Response = await fetch(`http://127.0.0.1:${endpoint.port}/api/v1${route}`, { signal: AbortSignal.timeout(15000) });
    const body = await response.json() as { error?: { code: string }; data?: unknown };
    assert.equal(response.status, 503);
    assert.equal(body.error?.code, 'DATABASE_UNAVAILABLE');
    assert.equal(body.data, undefined);
    assert.ok(!JSON.stringify(body).includes(process.env.DB_PASSWORD!));
    passed++;
  }
  console.log(JSON.stringify({ check: 'real-adapter-network-failure-safe-api-errors', status: 'PASS', passed, failed: 0, fakeRepository: false }));
} catch {
  console.error(JSON.stringify({ check: 'real-adapter-network-failure-safe-api-errors', status: 'FAIL', passed }));
  process.exitCode = 1;
} finally {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  await disconnectDatabase();
}
