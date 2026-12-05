import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

// Load the actual frontend service through Vite's module transformer. This is
// a real HTTP integration check, not a browser-rendering or SQL-success claim.
const vite = await createServer({
  root: fileURLToPath(new URL('../client', import.meta.url)),
  configFile: fileURLToPath(new URL('../client/vite.config.ts', import.meta.url)),
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { fetchHealth, fetchReadiness } = await vite.ssrLoadModule('/src/services/health.ts');
  const { describeApiError } = await vite.ssrLoadModule('/src/services/api.ts');
  const health = await fetchHealth();
  assert.equal(health.data.status, 'ok');
  assert.equal(health.data.service, 'maison-doree-api');
  console.log('PASS: Actual frontend Axios service received and validated the live Express health response.');

  let readiness;
  try {
    readiness = await fetchReadiness();
  } catch (error) {
    const details = describeApiError(error);
    assert.ok(['DATABASE_NOT_CONFIGURED', 'DATABASE_UNAVAILABLE'].includes(details.code));
    console.log(`BLOCKED: Actual frontend service preserves database error ${details.code}.`);
    if (process.argv.includes('--require-db')) process.exitCode = 2;
  }
  if (readiness) {
    assert.equal(readiness.data.database, 'connected');
    console.log('PASS: Actual frontend service received verified database readiness.');
  }
  console.log('Browser rendering and responsive visual QA are not covered by this check.');
} catch {
  console.error('FAIL: Frontend service could not verify the live API. Check the configured API URL and backend process.');
  process.exitCode = 1;
} finally {
  await vite.close();
}
