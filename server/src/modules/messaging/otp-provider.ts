import nodemailer from 'nodemailer';
import { readEmailConfig, readSmsConfig, type MessagingEnvironment, type OtpChannel } from './messaging.config.js';
import { otpEmailTemplate, otpSmsTemplate, staffInvitationTemplate } from './otp-template.js';
import { env } from '../../config/env.js';
import { SafeDeliveryError } from './delivery-error.js';
import { sendMailjetOtp } from './mailjet.js';
export { SafeDeliveryError } from './delivery-error.js';

export interface OtpDeliveryMessage {
  outboxId: string;
  challengeId: string;
  channel: OtpChannel;
  destination: string;
  code: string;
  expiresAt: Date;
  purpose?: 'RESET_PASSWORD' | 'STAFF_INVITE';
  invitationToken?: string;
}

export interface OtpProvider {
  send(message: OtpDeliveryMessage): Promise<void>;
}

export function createRealOtpProvider(source: MessagingEnvironment = process.env): OtpProvider {
  return {
    async send(message) {
      if (!/^\d{6}$/.test(message.code)) throw new SafeDeliveryError('OTP_ENVELOPE_INVALID');
      if (message.channel === 'EMAIL') {
        if (message.purpose === 'STAFF_INVITE' && (!message.invitationToken || !/^[A-Za-z0-9_.-]{30,512}$/.test(message.invitationToken))) throw new SafeDeliveryError('OTP_ENVELOPE_INVALID');
        const config = readEmailConfig(source);
        if (!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(message.destination) || /[\r\n]/.test(message.destination)) throw new SafeDeliveryError('OTP_ENVELOPE_INVALID');
        const content=message.purpose==='STAFF_INVITE'
          ?staffInvitationTemplate(message.code,message.expiresAt,`${env.WEB_ORIGIN}/nhan-loi-moi#${new URLSearchParams({challengeId:message.challengeId,verificationToken:message.invitationToken!})}`)
          :otpEmailTemplate(message.code,message.expiresAt,message.purpose);
        if(config.provider==='mailjet'){await sendMailjetOtp(config,message,content);return;}
        const transport = nodemailer.createTransport({
          host: config.host, port: config.port, secure: config.secure,
          auth: { user: config.user, pass: config.password },
          requireTLS: !config.secure,
          tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
          connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000, dnsTimeout: 5000,
          logger: false, debug: false,
          disableFileAccess: true, disableUrlAccess: true,
        });
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          const sending = transport.sendMail({
            from: { name: 'Maison Dorée', address: config.from }, to: { address: message.destination, name: '' },
            messageId: `<otp-${message.outboxId}@${config.from.split('@')[1]}>`,
            ...content,
            disableFileAccess: true, disableUrlAccess: true,
          });
          const timeout = new Promise<never>((_resolve, reject) => {
            timer = setTimeout(() => { transport.close(); reject(new SafeDeliveryError('SMTP_SEND_FAILED')); }, 25000);
          });
          const result = await Promise.race([sending, timeout]);
          if (!result.accepted.some(address => String(address).toLowerCase() === message.destination.toLowerCase()) || result.rejected.length > 0) throw new SafeDeliveryError('SMTP_SEND_FAILED');
        } catch { throw new SafeDeliveryError('SMTP_SEND_FAILED'); }
        finally { if (timer) clearTimeout(timer); transport.close(); }
        return;
      }
      const config = readSmsConfig(source);
      if (!/^\+[1-9]\d{7,14}$/.test(message.destination)) throw new SafeDeliveryError('OTP_ENVELOPE_INVALID');
      try {
        const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${config.accountSid}/Messages.json`, {
          method: 'POST', signal: AbortSignal.timeout(20000), redirect: 'error',
          headers: { Authorization: `Basic ${Buffer.from(`${config.accountSid}:${config.token}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
          body: new URLSearchParams({ To: message.destination, From: config.from, Body: otpSmsTemplate(message.code, message.expiresAt) }),
        });
        const result = await response.json() as { sid?: unknown; status?: unknown; error_code?: unknown };
        if (response.status !== 201 || typeof result.sid !== 'string' || !/^SM[0-9a-f]{32}$/i.test(result.sid) || !['accepted','queued','sending','sent','delivered'].includes(String(result.status)) || result.error_code) throw new SafeDeliveryError('SMS_SEND_FAILED');
      } catch { throw new SafeDeliveryError('SMS_SEND_FAILED'); }
    },
  };
}
