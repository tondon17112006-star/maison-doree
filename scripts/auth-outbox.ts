import { disconnectDatabase } from '../server/src/config/prisma.js';
import { drainOtpOutboxBatch } from '../server/src/modules/messaging/otp-outbox.js';

try {
  const counts = await drainOtpOutboxBatch(10);
  console.log(JSON.stringify({ check: 'otp-outbox-batch', ...counts, status: counts.failed ? 'DELIVERY_FAILED' : 'PASS' }));
  if (counts.failed) process.exitCode = 1;
} catch {
  console.error('OTP_OUTBOX_BATCH_FAILED');
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
