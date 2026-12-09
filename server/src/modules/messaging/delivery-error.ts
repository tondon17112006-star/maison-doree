export type DeliveryErrorCode='SMTP_SEND_FAILED'|'SMS_SEND_FAILED'|'OTP_ENVELOPE_INVALID'|'OUTBOX_KEY_UNAVAILABLE'|'MAILJET_SEND_FAILED'|'MAILJET_TIMEOUT'|'MAILJET_AUTH_FAILED'|'MAILJET_SEND_FORBIDDEN'|'MAILJET_RATE_LIMITED'|'MAILJET_REJECTED'|'MAILJET_RESPONSE_INVALID';
// Never retain provider body, request, recipient, OTP, credentials or error cause.
export class SafeDeliveryError extends Error {
  constructor(readonly safeCode:DeliveryErrorCode,readonly httpStatus?:number){super(safeCode);}
}
