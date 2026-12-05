import { env } from '../config/env.js';
import { drainOtpOutboxBatch } from '../modules/messaging/otp-outbox.js';

export function startAuthOutboxWorker(): () => Promise<void> {
  let stopped = false;
  let inflight: Promise<void> | undefined;
  if (!env.AUTH_OUTBOX_WORKER_ENABLED) return async () => {};
  const tick = () => {
    if (stopped || inflight) return;
    inflight = drainOtpOutboxBatch(1).then(() => {}).catch(() => {
      // Never log an exception, payload, destination, OTP, or provider response.
      process.stderr.write('OTP_OUTBOX_BATCH_FAILED: sẽ thử lại ở lượt kế tiếp.\n');
    }).finally(() => { inflight = undefined; });
  };
  const timer = setInterval(tick, env.AUTH_OUTBOX_POLL_MS);
  timer.unref();
  tick();
  return async () => {
    stopped = true;
    clearInterval(timer);
    await inflight;
  };
}
