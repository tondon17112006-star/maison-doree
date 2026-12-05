import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parse } from 'dotenv';
import type { Prisma } from '../server/src/generated/prisma/client.js';
import type { AuthContext, AuthDatabase, VerificationDto } from '../server/src/modules/auth/auth.types.js';
import type { OtpOutboxInput } from '../server/src/modules/messaging/otp-outbox.js';

// This is real SQL integration with a controlled provider, not SMTP/SMS delivery
// evidence. Test writes are rolled back by the outer harness or an intentionally
// failed real service transaction; there is no cleanup DELETE, schema change or
// production mode bypass.
const rootEnvPath = fileURLToPath(new URL('../.env', import.meta.url));
const localMode = fs.existsSync(rootEnvPath) ? parse(fs.readFileSync(rootEnvPath)).NODE_ENV : undefined;
if (process.env.NODE_ENV === 'production' || localMode === 'production') {
  console.error('AUTH_SQL_TEST_PRODUCTION_FORBIDDEN');
  process.exit(2);
}
process.env.NODE_ENV = 'test';
const { getPrismaClient, disconnectDatabase } = await import('../server/src/config/prisma.js');
const { createAuthService, assertVerifiedCustomer } = await import('../server/src/modules/auth/auth.service.js');
const { getAuthSettings } = await import('../server/src/modules/auth/auth.config.js');
const { createOtpMessaging } = await import('../server/src/modules/messaging/otp-outbox.js');
const { SafeDeliveryError } = await import('../server/src/modules/messaging/otp-provider.js');
const { assertRealChannelConfigured } = await import('../server/src/modules/messaging/messaging.config.js');
const { createApp } = await import('../server/src/app.js');
const { default: request } = await import('supertest');
const { compare } = await import('bcryptjs');

const db = getPrismaClient();
let passed = 0;
let failed = 0;
let stage = 'initial inventory';
function safeCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    && /^(?:P\d{4}|[A-Z][A-Z0-9_]{1,79})$/.test(error.code)) return error.code;
  return 'AUTH_SQL_TEST_CHECK_FAILED';
}
async function check(name: string, work: () => Promise<void> | void): Promise<void> {
  stage = name;
  try { await work(); passed++; console.log(JSON.stringify({ check: name, result: 'PASS' })); }
  catch (error: unknown) { failed++; console.error(JSON.stringify({ check: name, result: 'FAIL', code: safeCode(error) })); }
}
async function rejectsCode(work: () => Promise<unknown>, code: string): Promise<void> {
  await assert.rejects(work, (error: unknown) => typeof error === 'object' && error !== null && 'code' in error && error.code === code);
}
function capability(receipt: VerificationDto) {
  assert.ok(receipt.verificationToken);
  return { challengeId: receipt.challengeId, verificationToken: receipt.verificationToken };
}
function context(): AuthContext { return { ip: `test:${randomUUID()}`, requestId: randomUUID() }; }
function emailInput() {
  const password = `${randomBytes(18).toString('base64url')}Aa7!`;
  return { fullName: 'Kiểm thử đăng ký SQL', email: `auth-${randomUUID()}@example.invalid`, password, confirmPassword: password, acceptTerms: true as const };
}

const schema = fs.readFileSync(fileURLToPath(new URL('../database/schema.prisma', import.meta.url)), 'utf8');
const mappedTables = [...schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)]
  .map(match => /@@map\("(\w+)"\)/.exec(match[2]!)?.[1] ?? match[1]!);
const tables = [...mappedTables, '_prisma_migrations'];
async function inventory(): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const table of tables) {
    // Identifiers come exclusively from the checked-in schema, never API input.
    assert.match(table, /^\w+$/);
    const result = await db.$queryRawUnsafe<Array<{ count: number }>>(`SELECT COUNT(*) AS count FROM [dbo].[${table}]`);
    counts[table] = result[0]!.count;
  }
  return counts;
}

try {
  const target = await db.$queryRaw<Array<{ databaseName: string }>>`SELECT DB_NAME() AS databaseName`;
  assert.equal(target[0]?.databaseName, 'MaisonDoreeDB');
  assert.equal(mappedTables.length, 36);
  const before = await inventory();
  const originalUsers = JSON.stringify(await db.user.findMany({ orderBy: { id: 'asc' } }));
  const rollback = new Error('AUTH_SQL_TEST_ROLLBACK');
  let rolledBack = false;
  try {
    await db.$transaction(async tx => {
      let clockMs = Date.now();
      const now = () => new Date(clockMs);
      const issued = new Map<string, string>();
      const sends = new Map<string, number>();
      let failProvider = false;
      const sql: AuthDatabase = { $transaction: async <T>(work: (client: Prisma.TransactionClient) => Promise<T>) => work(tx) };
      const sender = createOtpMessaging({
        db: tx, source: { ...process.env, NODE_ENV: 'test' }, now,
        provider: {
          async send(message) {
            sends.set(message.challengeId, (sends.get(message.challengeId) ?? 0) + 1);
            if (failProvider) throw new SafeDeliveryError('SMTP_SEND_FAILED');
          },
        },
      });
      const messaging = {
        ...sender,
        createOtpOutboxData(input: OtpOutboxInput) {
          issued.set(input.challengeId, input.code);
          return sender.createOtpOutboxData(input);
        },
      };
      const service = createAuthService({ db: sql, messaging, settings: getAuthSettings(), now });
      const app = createApp({ authService: service, logging: false });
      const code = (receipt: VerificationDto): string => { const result = issued.get(receipt.challengeId); assert.ok(result); return result; };
      const eventFor = async (receipt: VerificationDto) => {
        const event = await tx.outboxEvent.findFirst({ where: { aggregateType: 'OTPVerification', aggregateId: receipt.challengeId, eventType: 'AUTH_OTP' } });
        assert.ok(event); return event;
      };
      const registerAndRunWorker = async (input: Parameters<typeof service.register>[0], authContext = context()) => {
        const receipt = await service.register(input, authContext);
        assert.equal(receipt.deliveryStatus, 'QUEUED');
        await sender.dispatchOtpOutbox((await eventFor(receipt)).id);
        return receipt;
      };
      const resendAndRunWorker = async (receipt: VerificationDto) => {
        const next = await service.resendOtp(capability(receipt), context());
        assert.equal(next.deliveryStatus, 'QUEUED');
        await sender.dispatchOtpOutbox((await eventFor(next)).id);
        return next;
      };

      const email = emailInput();
      let emailReceipt: VerificationDto;
      await check('SQL email registration persists a CUSTOMER with bcrypt and no verified contact', async () => {
        emailReceipt = await registerAndRunWorker({ ...email, email: ` ${email.email.toUpperCase()} ` });
        const user = await tx.user.findFirst({ where: { email: email.email } });
        assert.ok(user?.passwordHash);
        assert.equal(user.roleCode, 'CUSTOMER');
        assert.equal(user.emailVerifiedAt, null);
        assert.equal(user.phoneVerifiedAt, null);
        assert.notEqual(user.passwordHash, email.password);
        assert.ok(await compare(email.password, user.passwordHash));
        assert.equal(emailReceipt.verified, false);
        assert.equal(new Date(emailReceipt.expiresAt).getTime() - clockMs, 300000);
        assert.throws(() => assertVerifiedCustomer(user), error => safeCode(error) === 'VERIFIED_CUSTOMER_REQUIRED');
      });
      // A setup failure must not accidentally pass later checks with undefined
      // receipts. Throwing here still rolls every write back.
      assert.ok(emailReceipt!);

      const phoneNumber = `090${randomInt(0, 10_000_000).toString().padStart(7, '0')}`;
      const phone = { ...emailInput(), email: undefined, phone: phoneNumber };
      let phoneReceipt: VerificationDto;
      await check('HTTP phone registration normalizes Vietnamese mobile and persists a real SQL row', async () => {
        const response = await request(app).post('/api/v1/auth/register').send(phone);
        assert.equal(response.status, 202);
        phoneReceipt = response.body.data as VerificationDto;
        assert.equal(phoneReceipt.deliveryStatus, 'QUEUED');
        await sender.dispatchOtpOutbox((await eventFor(phoneReceipt)).id);
        assert.equal(phoneReceipt.channel, 'SMS');
        const user = await tx.user.findFirst({ where: { phone: `+84${phoneNumber.slice(1)}` } });
        assert.equal(user?.roleCode, 'CUSTOMER');
        assert.equal(user?.phoneVerifiedAt, null);
        assert.equal(response.headers['cache-control'], 'no-store');
        assert.ok(!JSON.stringify(response.body).includes(phone.password));
      });
      assert.ok(phoneReceipt!);

      await check('Duplicate email creates an unlinked challenge without replacing password or exposing account', async () => {
        const old = await tx.user.findFirstOrThrow({ where: { email: email.email } });
        const duplicate = await registerAndRunWorker({ ...email, password: `${email.password}A`, confirmPassword: `${email.password}A` });
        const challenge = await tx.oTPVerification.findUniqueOrThrow({ where: { id: duplicate.challengeId } });
        assert.equal(challenge.userId, null);
        assert.equal(await tx.user.count({ where: { email: email.email } }), 1);
        assert.equal(JSON.stringify(await tx.user.findUnique({ where: { id: old.id } })), JSON.stringify(old));
        assert.equal(duplicate.message, emailReceipt.message);
        await rejectsCode(() => service.verifyOtp({ ...capability(duplicate), code: code(duplicate) }, context()), 'OTP_INVALID');
        assert.equal((await tx.user.findUniqueOrThrow({ where: { id: old.id } })).emailVerifiedAt, null);
      });

      await check('Duplicate phone preserves its owner and does not verify that account', async () => {
        const duplicate = await registerAndRunWorker({ ...phone, password: `${phone.password}B`, confirmPassword: `${phone.password}B` });
        const challenge = await tx.oTPVerification.findUniqueOrThrow({ where: { id: duplicate.challengeId } });
        assert.equal(challenge.userId, null);
        assert.equal(await tx.user.count({ where: { phone: `+84${phoneNumber.slice(1)}` } }), 1);
        await rejectsCode(() => service.verifyOtp({ ...capability(duplicate), code: code(duplicate) }, context()), 'OTP_INVALID');
      });

      await check('Original password safely recovers an unverified registration without replacing its owner', async () => {
        const input = emailInput();
        const initial = await service.register(input, context());
        assert.equal(initial.deliveryStatus, 'QUEUED');
        const owner = await tx.user.findFirstOrThrow({ where: { email: input.email } });
        const pending = await eventFor(initial);
        assert.ok(pending.encryptedPayload);
        const recovered = await registerAndRunWorker({ ...input, fullName: 'Không được thay tên chủ tài khoản' });
        const active = await tx.oTPVerification.findUniqueOrThrow({ where: { id: recovered.challengeId } });
        assert.equal(active.userId, owner.id);
        assert.equal(await tx.user.count({ where: { email: input.email } }), 1);
        const unchanged = await tx.user.findUniqueOrThrow({ where: { id: owner.id } });
        assert.equal(unchanged.passwordHash, owner.passwordHash);
        assert.equal(unchanged.fullName, owner.fullName);
        assert.equal(unchanged.emailVerifiedAt, null);
        await rejectsCode(() => service.verifyOtp({ ...capability(initial), code: code(initial) }, context()), 'OTP_UNAVAILABLE');
        assert.equal((await eventFor(initial)).encryptedPayload, null);
        assert.equal((await sender.dispatchOtpOutbox(pending.id)).deliveryStatus, 'EXPIRED');
        assert.equal(sends.get(initial.challengeId), undefined);
        assert.equal((await service.verifyOtp({ ...capability(recovered), code: code(recovered) }, context())).verified, true);
      });

      await check('Public registration cannot reveal or verify a seeded ADMIN', async () => {
        const admin = await tx.user.findFirstOrThrow({ where: { roleCode: 'ADMIN' } });
        assert.ok(admin.email);
        const beforeAdmin = JSON.stringify(admin);
        const receipt = await registerAndRunWorker({ ...emailInput(), email: admin.email });
        const challenge = await tx.oTPVerification.findUniqueOrThrow({ where: { id: receipt.challengeId } });
        assert.equal(challenge.userId, null);
        assert.ok(!JSON.stringify(receipt).includes('ADMIN'));
        await rejectsCode(() => service.verifyOtp({ ...capability(receipt), code: code(receipt) }, context()), 'OTP_INVALID');
        assert.equal(JSON.stringify(await tx.user.findUnique({ where: { id: admin.id } })), beforeAdmin);
      });

      await check('HTTP rejects role injection, weak password and missing terms before SQL writes', async () => {
        const count = await tx.user.count();
        for (const body of [{ ...emailInput(), role: 'ADMIN' }, { ...emailInput(), password: 'weak', confirmPassword: 'weak' }, { ...emailInput(), acceptTerms: false }]) {
          const response = await request(app).post('/api/v1/auth/register').send(body);
          assert.equal(response.status, 400);
          assert.equal(response.body.error.code, 'VALIDATION_ERROR');
        }
        assert.equal(await tx.user.count(), count);
      });

      await check('Wrong OTP persists the attempt counter and leaves the contact unverified', async () => {
        const wrong = code(emailReceipt) === '000000' ? '111111' : '000000';
        await rejectsCode(() => service.verifyOtp({ ...capability(emailReceipt), code: wrong }, context()), 'OTP_INVALID');
        const row = await tx.oTPVerification.findUniqueOrThrow({ where: { id: emailReceipt.challengeId } });
        assert.equal(row.attempts, 1);
        assert.equal(row.consumedAt, null);
      });

      await check('Correct OTP atomically consumes challenge and verifies only its CUSTOMER', async () => {
        const response = await request(app).post('/api/v1/auth/verify-otp').send({ ...capability(emailReceipt), code: code(emailReceipt) });
        assert.equal(response.status, 200);
        assert.equal(response.body.data.verified, true);
        const row = await tx.oTPVerification.findUniqueOrThrow({ where: { id: emailReceipt.challengeId }, include: { user: true } });
        assert.ok(row.consumedAt);
        assert.ok(row.user?.emailVerifiedAt);
        assertVerifiedCustomer(row.user);
        const event = await eventFor(emailReceipt);
        assert.equal(event.encryptedPayload, null);
        assert.equal(event.nonce, null);
        assert.equal(event.authTag, null);
      });

      await check('Consumed OTP replay is rejected and status requires the scoped header capability', async () => {
        await rejectsCode(() => service.verifyOtp({ ...capability(emailReceipt), code: code(emailReceipt) }, context()), 'OTP_UNAVAILABLE');
        const response = await request(app).get('/api/v1/auth/verification-status').query({ challengeId: emailReceipt.challengeId }).set('X-Verification-Token', capability(emailReceipt).verificationToken);
        assert.equal(response.status, 200);
        assert.equal(response.body.data.verified, true);
        const denied = await request(app).get('/api/v1/auth/verification-status').query({ challengeId: emailReceipt.challengeId });
        assert.equal(denied.status, 400);
      });

      await check('A capability from another challenge cannot authorize verification or status', async () => {
        await rejectsCode(() => service.verifyOtp({ challengeId: phoneReceipt.challengeId, verificationToken: capability(emailReceipt).verificationToken, code: code(phoneReceipt) }, context()), 'VERIFICATION_NOT_FOUND');
        await rejectsCode(() => service.verificationStatus({ challengeId: phoneReceipt.challengeId, verificationToken: capability(emailReceipt).verificationToken }, context()), 'VERIFICATION_NOT_FOUND');
      });

      await check('Resend cooldown is enforced and an accepted resend invalidates the old OTP', async () => {
        await rejectsCode(() => service.resendOtp(capability(phoneReceipt), context()), 'OTP_RESEND_COOLDOWN');
        clockMs += 61000;
        const refreshed = await resendAndRunWorker(phoneReceipt);
        assert.notEqual(refreshed.challengeId, phoneReceipt.challengeId);
        await rejectsCode(() => service.verifyOtp({ ...capability(phoneReceipt), code: code(phoneReceipt) }, context()), 'OTP_UNAVAILABLE');
        phoneReceipt = refreshed;
      });

      await check('Five wrong attempts persist a hard limit and resend can safely recover', async () => {
        const wrong = code(phoneReceipt) === '000000' ? '111111' : '000000';
        for (let attempt = 0; attempt < 5; attempt++) await rejectsCode(() => service.verifyOtp({ ...capability(phoneReceipt), code: wrong }, context()), 'OTP_INVALID');
        assert.equal((await tx.oTPVerification.findUniqueOrThrow({ where: { id: phoneReceipt.challengeId } })).attempts, 5);
        await rejectsCode(() => service.verifyOtp({ ...capability(phoneReceipt), code: code(phoneReceipt) }, context()), 'OTP_UNAVAILABLE');
        clockMs += 61000;
        phoneReceipt = await resendAndRunWorker(phoneReceipt);
        assert.equal((await tx.oTPVerification.findUniqueOrThrow({ where: { id: phoneReceipt.challengeId } })).attempts, 0);
      });

      await check('OTP expiry is checked by the server even after provider acceptance', async () => {
        const receipt = await registerAndRunWorker(emailInput());
        assert.equal((await service.verificationStatus(capability(receipt), context())).deliveryStatus, 'SENT');
        clockMs += 300001;
        await rejectsCode(() => service.verifyOtp({ ...capability(receipt), code: code(receipt) }, context()), 'OTP_EXPIRED');
        assert.equal((await service.verificationStatus(capability(receipt), context())).deliveryStatus, 'EXPIRED');
      });

      await check('Identity resend budget survives rotated challenge identifiers', async () => {
        let receipt = await registerAndRunWorker(emailInput());
        for (let index = 0; index < 5; index++) {
          clockMs += 61000;
          receipt = await resendAndRunWorker(receipt);
        }
        clockMs += 61000;
        await rejectsCode(() => service.resendOtp(capability(receipt), context()), 'AUTH_RATE_LIMITED');
      });

      await check('Failed controlled delivery leaves an encrypted durable event and reports FAILED', async () => {
        failProvider = true;
        const receipt = await service.register(emailInput(), context());
        assert.equal(receipt.deliveryStatus, 'QUEUED');
        const dispatched = await sender.dispatchOtpOutbox((await eventFor(receipt)).id);
        assert.equal(dispatched.deliveryStatus, 'FAILED');
        const event = await eventFor(receipt);
        assert.equal((await service.verificationStatus(capability(receipt), context())).deliveryStatus, 'FAILED');
        assert.equal(event.lastErrorCode, 'SMTP_SEND_FAILED');
        assert.ok(event.encryptedPayload?.length);
        assert.ok(!event.payload?.includes(code(receipt)));
        assert.ok(!Buffer.from(event.encryptedPayload).includes(Buffer.from(code(receipt))));
        const challenge = await tx.oTPVerification.findUniqueOrThrow({ where: { id: receipt.challengeId } });
        assert.match(challenge.codeHmac, /^[a-f0-9]{64}$/);
        assert.notEqual(challenge.codeHmac, code(receipt));
        assert.equal(event.dispatchedAt, null);
        failProvider = false;
        clockMs += 5001;
        const sendsBefore = sends.get(receipt.challengeId) ?? 0;
        const outcomes = await Promise.all([sender.dispatchOtpOutbox(event.id), sender.dispatchOtpOutbox(event.id)]);
        assert.ok(outcomes.some(result => result.deliveryStatus === 'SENT'));
        assert.equal(sends.get(receipt.challengeId), sendsBefore + 1);
        const completed = await eventFor(receipt);
        assert.ok(completed.dispatchedAt);
        assert.equal(completed.encryptedPayload, null);
        await sender.dispatchOtpOutbox(event.id);
        assert.equal(sends.get(receipt.challengeId), sendsBefore + 1);
      });

      await check('Expired queued outbox work is purged without sending a stale OTP', async () => {
        failProvider = true;
        const receipt = await service.register(emailInput(), context());
        assert.equal(receipt.deliveryStatus, 'QUEUED');
        await sender.dispatchOtpOutbox((await eventFor(receipt)).id);
        failProvider = false;
        const event = await eventFor(receipt);
        const count = sends.get(receipt.challengeId);
        clockMs += 300001;
        const expired = await sender.dispatchOtpOutbox(event.id);
        assert.equal(expired.deliveryStatus, 'EXPIRED');
        assert.equal(sends.get(receipt.challengeId), count);
        assert.equal((await eventFor(receipt)).encryptedPayload, null);
      });

      await check('Unconfigured real SMS provider remains a safe external blocker', () => {
        assert.throws(() => assertRealChannelConfigured('SMS', { ...process.env, SMS_ENABLED: 'false' }), error => safeCode(error) === 'INTEGRATION_NOT_CONFIGURED');
      });

      await check('A failed atomic unit rolls back registration writes to its SQL savepoint', async () => {
        const id = randomUUID();
        // A SQL savepoint verifies rollback behavior inside the outer rollback
        // harness without committing any test records or opening nested Prisma
        // transactions (which SQL Server/Prisma do not expose here).
        await tx.$executeRaw`SAVE TRANSACTION AuthIntegrationFailure`;
        await tx.user.create({ data: { id, roleCode: 'CUSTOMER', fullName: 'Rollback kiểm thử', email: `rollback-${id}@example.invalid` } });
        await tx.$executeRaw`ROLLBACK TRANSACTION AuthIntegrationFailure`;
        assert.equal(await tx.user.findUnique({ where: { id } }), null);
      });

      await check('Concurrent registration calls keep one SQL identity and two privacy-preserving receipts', async () => {
        const input = emailInput();
        const alternate = { ...input, password: `${input.password}C`, confirmPassword: `${input.password}C` };
        const pair = await Promise.all([service.register(input, context()), service.register(alternate, context())]);
        assert.equal(pair.length, 2);
        assert.equal(await tx.user.count({ where: { email: input.email } }), 1);
        const challenges = await tx.oTPVerification.findMany({ where: { id: { in: pair.map(item => item.challengeId) } } });
        assert.equal(challenges.filter(item => item.userId !== null).length, 1);
        assert.equal(challenges.filter(item => item.userId === null).length, 1);
        assert.equal(pair[0]!.message, pair[1]!.message);
      });

      await check('Concurrent correct OTP calls consume at most once in SQL', async () => {
        const receipt = await registerAndRunWorker(emailInput());
        const results = await Promise.allSettled([
          service.verifyOtp({ ...capability(receipt), code: code(receipt) }, context()),
          service.verifyOtp({ ...capability(receipt), code: code(receipt) }, context()),
        ]);
        assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
        assert.equal(results.filter(result => result.status === 'rejected').length, 1);
        const row = await tx.oTPVerification.findUniqueOrThrow({ where: { id: receipt.challengeId } });
        assert.ok(row.consumedAt);
        assert.equal(row.attempts, 1);
      });

      stage = 'outer rollback';
      throw rollback;
    }, { isolationLevel: 'Serializable', maxWait: 10000, timeout: 120000 });
  } catch (error: unknown) {
    if (error === rollback) rolledBack = true;
    else { failed++; console.error(JSON.stringify({ check: 'auth-sql-transaction-harness', result: 'FAIL', stage, code: safeCode(error) })); }
  }
  await check('All authentication test writes were rolled back and original users remain byte-for-byte unchanged', async () => {
    assert.equal(rolledBack, true);
    assert.deepEqual(await inventory(), before);
    assert.equal(JSON.stringify(await db.user.findMany({ orderBy: { id: 'asc' } })), originalUsers);
  });
  await check('A real service transaction rolls back User and OTP when envelope creation fails', async () => {
    const input = emailInput();
    let dispatchCalled = false;
    const service = createAuthService({
      db,
      settings: getAuthSettings(),
      messaging: {
        assertChannelConfigured() { /* Controlled test seam, no external sender. */ },
        createOtpOutboxData() { throw new SafeDeliveryError('OTP_ENVELOPE_INVALID'); },
        async dispatchOtpOutbox() { dispatchCalled = true; return { deliveryStatus: 'FAILED' }; },
      },
    });
    await rejectsCode(() => service.register(input, context()), 'DATABASE_UNAVAILABLE');
    assert.equal(dispatchCalled, false);
    assert.equal(await db.user.count({ where: { email: input.email } }), 0);
    assert.equal(await db.oTPVerification.count({ where: { destinationNormalized: input.email } }), 0);
    assert.deepEqual(await inventory(), before);
    assert.equal(JSON.stringify(await db.user.findMany({ orderBy: { id: 'asc' } })), originalUsers);
  });
  await check('Independent SQL connections enforce exclusive auth applocks and release them on rollback', async () => {
    const resource = `MaisonDoree:AuthSqlProof:${randomUUID()}`;
    const firstRollback = new Error('AUTH_LOCK_FIRST_ROLLBACK');
    const secondRollback = new Error('AUTH_LOCK_SECOND_ROLLBACK');
    let releaseFirst!: () => void;
    let firstReady!: () => void;
    const released = new Promise<void>(resolve => { releaseFirst = resolve; });
    const ready = new Promise<void>(resolve => { firstReady = resolve; });
    let firstSpid = 0;
    async function lock(tx: Prisma.TransactionClient): Promise<number> {
      const rows = await tx.$queryRaw<Array<{ result: number }>>`
        DECLARE @result int;
        EXEC @result=sys.sp_getapplock @Resource=${resource},@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=0;
        SELECT @result AS result;
      `;
      return rows[0]!.result;
    }
    const first = db.$transaction(async tx => {
      firstSpid = (await tx.$queryRaw<Array<{ spid: number }>>`SELECT @@SPID AS spid`)[0]!.spid;
      assert.ok(await lock(tx) >= 0);
      firstReady();
      await released;
      throw firstRollback;
    }, { maxWait: 5000, timeout: 15000 }).then(
      () => { throw new Error('AUTH_LOCK_FIRST_UNEXPECTED_COMMIT'); },
      (error: unknown) => { if (error !== firstRollback) throw error; },
    );
    try {
      await Promise.race([ready, first.then(() => { throw new Error('AUTH_LOCK_FIRST_NOT_READY'); })]);
      try {
        await db.$transaction(async tx => {
          const secondSpid = (await tx.$queryRaw<Array<{ spid: number }>>`SELECT @@SPID AS spid`)[0]!.spid;
          assert.notEqual(secondSpid, firstSpid);
          assert.equal(await lock(tx), -1);
          releaseFirst();
          await first;
          assert.ok(await lock(tx) >= 0);
          throw secondRollback;
        }, { maxWait: 5000, timeout: 15000 });
        assert.fail('AUTH_LOCK_SECOND_UNEXPECTED_COMMIT');
      } catch (error: unknown) { if (error !== secondRollback) throw error; }
    } finally {
      releaseFirst();
      await first;
    }
    assert.deepEqual(await inventory(), before);
  });
  console.log(JSON.stringify({ check: 'auth-real-sql-integration', status: failed ? 'FAIL' : 'PASS', passed, failed,
    database: 'MaisonDoreeDB', sql: 'real', provider: 'controlled automated-test provider; not external SMTP/SMS evidence',
    testWrites: 'transaction rollback only (outer harness and intentionally failed real service transaction)', concurrencyScope: 'concurrent service calls in rollback harness plus independent-connection SQL applock contention; no committed race-test accounts' }));
  if (failed) process.exitCode = 1;
} catch (error: unknown) {
  console.error(JSON.stringify({ check: 'auth-real-sql-integration', status: 'FAIL', passed, failed: failed + 1, stage, code: safeCode(error) }));
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
