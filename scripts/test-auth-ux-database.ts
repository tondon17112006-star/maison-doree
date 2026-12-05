import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { parse } from 'dotenv';
import type { Prisma } from '../server/src/generated/prisma/client.js';
import type { SessionDatabase } from '../server/src/modules/session/session.types.js';

const local = parse(fs.readFileSync(new URL('../.env', import.meta.url)));
if (local.NODE_ENV === 'production' || process.env.NODE_ENV === 'production') { console.error('AUTH_UX_SQL_TEST_PRODUCTION_FORBIDDEN'); process.exit(2); }
process.env.NODE_ENV = 'test';
const { getPrismaClient, disconnectDatabase } = await import('../server/src/config/prisma.js');
const { createSessionService } = await import('../server/src/modules/session/session.service.js');
const { createGoogleService } = await import('../server/src/modules/session/google.service.js');
const { createApp } = await import('../server/src/app.js');
const { default: request } = await import('supertest');
const { hash } = await import('bcryptjs');
const db = getPrismaClient();
const context = () => ({ ip: randomUUID(), requestId: randomUUID() });
let passed = 0;
const rollback = new Error('AUTH_UX_TEST_ROLLBACK');
async function inventory() { return { users: await db.user.count(), accounts: await db.oAuthAccount.count(), tokens: await db.refreshToken.count(), flows: await db.oAuthFlow.count(), attempts: await db.authAttempt.count(), audits: await db.auditLog.count(), migrations: await db.$queryRaw<Array<{ n: number }>>`SELECT COUNT(*) AS n FROM dbo._prisma_migrations` }; }
function pass(name: string) { passed++; console.log(JSON.stringify({ check: name, result: 'PASS' })); }
try {
  const before = await inventory();
  const originalUsers = JSON.stringify(await db.user.findMany({ orderBy: { id: 'asc' } }));
  try { await db.$transaction(async tx => {
    const sql: SessionDatabase = { $transaction: async <T>(work: (client: Prisma.TransactionClient) => Promise<T>) => work(tx), user: tx.user, refreshToken: tx.refreshToken, oTPVerification: tx.oTPVerification, passwordResetGrant: tx.passwordResetGrant, oAuthFlow: tx.oAuthFlow };
    const service = createSessionService({ db: sql });
    const password = `AuthUx${randomBytes(16).toString('hex')}Aa7!`;
    const user = await tx.user.create({ data: { fullName: 'Auth UX SQL fixture', email: `ux-${randomUUID()}@example.invalid`, passwordHash: await hash(password, 12), emailVerifiedAt: new Date(), roleCode: 'CUSTOMER' } });
    const session = await service.login({ identifier: user.email, password }, context());
    assert.equal(session.user.googleLinked, false); assert.equal(session.user.hasPassword, true); assert.equal('passwordHash' in session.user, false); pass('SQL login returns safe account-link metadata');
    const googleSource = { ...process.env, GOOGLE_ENABLED: 'true', GOOGLE_CLIENT_ID: 'controlled-client', GOOGLE_CLIENT_SECRET: 'controlled-test-fixture', GOOGLE_CALLBACK_URL: 'http://localhost:3000/api/v1/auth/google/callback' };
    let nonce = '', email = user.email!, subject = randomUUID();
    const google = createGoogleService({ db: sql, source: googleSource, exchange: async () => ({ sub: subject, email, email_verified: true, nonce, name: 'Auth UX Google fixture' }) });
    async function start(link?: { actor: Awaited<ReturnType<typeof service.authenticate>>; password: string }) { const flow = await google.start(context(), link); const url = new URL(flow.authorizationUrl); nonce = url.searchParams.get('nonce')!; return { ...flow, state: url.searchParams.get('state')! }; }
    let flow = await start();
    await assert.rejects(() => google.callback('controlled-code', flow.state, flow.binding, context()), (e: unknown) => typeof e === 'object' && e !== null && 'code' in e && e.code === 'GOOGLE_LINK_REQUIRED');
    assert.equal(await tx.oAuthAccount.count({ where: { userId: user.id } }), 0); pass('Google existing-email collision never auto-links or duplicates user');
    flow = await start({ actor: await service.authenticate(session.accessToken), password });
    assert.equal((await google.callback('controlled-code', flow.state, flow.binding, context())).linked, true); pass('Explicit password-proven Google link persists in SQL');
    const actor = await service.authenticate(session.accessToken);
    assert.equal(actor.user.googleLinked, true); assert.equal(actor.user.hasPassword, true); pass('SQL current actor reads linked state without changing JWT');
    const me = await request(createApp({ sessionService: service, logging: false })).get('/api/v1/auth/me').set('Authorization', `Bearer ${session.accessToken}`);
    assert.equal(me.status, 200); assert.equal(me.body.data.googleLinked, true); assert.equal(me.body.data.hasPassword, true); assert.equal('passwordHash' in me.body.data, false); pass('HTTP me exposes only safe linked/password flags');
    const rotated = await service.refresh(session.refreshToken, context()); assert.equal(rotated.user.googleLinked, true); pass('Refresh keeps verified SQL Google-link metadata');
    subject = randomUUID(); email = `new-google-${randomUUID()}@example.invalid`; flow = await start();
    const fresh = await google.callback('controlled-code', flow.state, flow.binding, context());
    assert.equal(fresh.session?.user.roleCode, 'CUSTOMER'); assert.equal(fresh.session?.user.googleLinked, true); assert.equal(fresh.session?.user.hasPassword, false); pass('New Google identity creates only CUSTOMER with linked/no-password metadata');
    await service.logout(rotated.refreshToken, context()); await assert.rejects(() => service.authenticate(rotated.accessToken)); pass('Existing logout still revokes SQL family');
    throw rollback;
  }, { timeout: 60000, maxWait: 10000 }); } catch (error) { if (error !== rollback) throw error; }
  assert.deepEqual(await inventory(), before); assert.equal(JSON.stringify(await db.user.findMany({ orderBy: { id: 'asc' } })), originalUsers); pass('All fixture writes rolled back; existing users/accounts/migration unchanged');
  console.log(JSON.stringify({ status: 'PASS', passed, failed: 0, sql: 'REAL_SQL_SERVER', googleProvider: 'CONTROLLED_LOGIC_FIXTURE_NOT_EXTERNAL_GOOGLE', secretsPrinted: false }));
} catch { console.error(JSON.stringify({ status: 'FAIL', passed, failed: 1, secretsPrinted: false })); process.exitCode = 1; }
finally { await disconnectDatabase(); }
