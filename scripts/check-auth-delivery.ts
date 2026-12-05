import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import '../server/src/config/env.js';
import { AppError } from '../server/src/middlewares/error-handler.js';
import { readSmtpConfig, readSmsConfig } from '../server/src/modules/messaging/messaging.config.js';

// This optional probe never registers a user and never produces a usable OTP.
// Actual registration/OTP delivery must still be checked through the React UI.
const options = process.argv.slice(2);
const sendEmail = options.includes('--send-email');
if (options.some(option => option !== '--send-email')) {
  console.error('DELIVERY_CHECK_INVALID_ARGUMENT');
  process.exitCode = 1;
} else {
  const results: Record<string, unknown> = {};
  let failed = false;
  let blocked = false;
  try {
    const config = readSmtpConfig(process.env);
    const recipient = process.env.AUTH_TEST_EMAIL?.trim();
    if (sendEmail && (!recipient || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(recipient) || /[\r\n]/.test(recipient))) {
      throw new AppError(503, 'INTEGRATION_NOT_CONFIGURED', 'Cần địa chỉ nhận thử nghiệm do bạn kiểm soát.', { missingVariables: ['AUTH_TEST_EMAIL'] });
    }
    const transport = nodemailer.createTransport({
      host: config.host, port: config.port, secure: config.secure,
      auth: { user: config.user, pass: config.password }, requireTLS: !config.secure,
      tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000, dnsTimeout: 5000,
      logger: false, debug: false, disableFileAccess: true, disableUrlAccess: true,
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const operation = async () => {
        await transport.verify();
        results.smtpConnectivity = { status: 'PASS', recipientAcceptance: 'NOT_RUN' };
        if (sendEmail && recipient) {
          const info = await transport.sendMail({
            from: { name: 'Maison Dorée', address: config.from }, to: recipient,
            messageId: `<smtp-probe-${randomUUID()}@${config.from.split('@')[1]}>`,
            subject: 'Maison Dorée — Kiểm tra kết nối email',
            text: 'Đây là email kiểm tra SMTP theo yêu cầu của bạn. Email này không chứa mã OTP và không kích hoạt tài khoản. Hãy đăng ký trên giao diện Maison Dorée để kiểm tra luồng OTP thực tế.',
            disableFileAccess: true, disableUrlAccess: true,
          });
          if (!info.accepted.some(address => String(address).toLowerCase() === recipient.toLowerCase()) || info.rejected.length) throw new Error('SMTP_RECIPIENT_NOT_ACCEPTED');
          results.smtpRecipientAcceptance = { status: 'PASS', acceptedRecipients: 1, messageType: 'NON_OTP_CONNECTIVITY_PROBE', inboxReceipt: 'NOT_RUN', reactOtpVerification: 'NOT_RUN' };
        }
      };
      await Promise.race([
        operation(),
        new Promise<never>((_resolve, reject) => { timer = setTimeout(() => { transport.close(); reject(new Error('SMTP_PROBE_TIMEOUT')); }, 50000); }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
      transport.close();
    }
  } catch (error: unknown) {
    if (error instanceof AppError && error.code === 'INTEGRATION_NOT_CONFIGURED') {
      blocked = true;
      results.smtp = { status: 'BLOCKED_EXTERNAL_CREDENTIALS', missingVariables: error.diagnostics?.missingVariables ?? [] };
    } else {
      failed = true;
      const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
      results.smtp = { status: 'FAIL', code: 'SMTP_PROBE_FAILED', ...(typeof code === 'string' && ['EAUTH','ETIMEDOUT','ESOCKET','ECONNECTION','EDNS'].includes(code) ? { driverCode: code } : {}) };
    }
  }
  try {
    readSmsConfig(process.env);
    results.sms = { configuration: 'PASS', externalDelivery: 'NOT_RUN' };
  } catch (error: unknown) {
    blocked = true;
    results.sms = { status: 'BLOCKED_EXTERNAL_CREDENTIALS', ...(error instanceof AppError ? { missingVariables: error.diagnostics?.missingVariables ?? [] } : {}) };
  }
  console.log(JSON.stringify({ check: 'external-auth-delivery', ...results, containsSecrets: false }));
  process.exitCode = failed ? 1 : blocked ? 2 : 0;
}
