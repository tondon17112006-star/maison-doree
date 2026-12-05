import type { Prisma } from '../../generated/prisma/client.js';
import type { OtpMessaging } from '../messaging/otp-outbox.js';
import type { AuthSettings } from './auth.config.js';
import type { ChallengeInput, RegistrationInput, VerifyOtpInput } from './auth.validators.js';

export interface AuthDatabase {
  $transaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>, options?: { isolationLevel?: Prisma.TransactionIsolationLevel; maxWait?: number; timeout?: number }): Promise<T>;
}
export interface AuthContext { ip: string; requestId: string }
export type DeliveryStatus = 'QUEUED' | 'SENT' | 'FAILED' | 'EXPIRED';
export interface VerificationDto {
  challengeId: string;
  verificationToken?: string;
  channel: 'EMAIL' | 'SMS';
  maskedDestination: string;
  expiresAt: string;
  resendAfter: string;
  deliveryStatus: DeliveryStatus;
  verified: boolean;
  message: string;
}
export interface AuthService {
  register(input: RegistrationInput, context: AuthContext): Promise<VerificationDto>;
  verifyOtp(input: VerifyOtpInput, context: AuthContext): Promise<VerificationDto>;
  resendOtp(input: ChallengeInput, context: AuthContext): Promise<VerificationDto>;
  verificationStatus(input: ChallengeInput, context: AuthContext): Promise<VerificationDto>;
}
export interface AuthServiceOptions {
  db?: AuthDatabase;
  messaging?: OtpMessaging;
  settings?: AuthSettings;
  now?: () => Date;
}
