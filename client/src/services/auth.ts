import { z } from 'zod';
import { apiClient } from './api';

const deliveryStatusSchema = z.enum(['QUEUED', 'SENT', 'FAILED', 'EXPIRED']);
const verificationDetailsSchema = z.object({
  challengeId: z.uuid(),
  channel: z.enum(['EMAIL', 'SMS']),
  maskedDestination: z.string().max(320),
  expiresAt: z.iso.datetime(),
  resendAfter: z.iso.datetime(),
  deliveryStatus: deliveryStatusSchema,
  verified: z.boolean(),
  message: z.string().max(1000),
});
const registrationReceiptSchema = verificationDetailsSchema.extend({ verificationToken: z.string().min(20).max(2048) });
const detailsEnvelope = z.object({ data: verificationDetailsSchema });
const receiptEnvelope = z.object({ data: registrationReceiptSchema });
const storageKey = 'maison-doree.registration-challenge.v1';

export type VerificationDetails = z.infer<typeof verificationDetailsSchema>;
export type RegistrationReceipt = z.infer<typeof registrationReceiptSchema>;
export interface VerificationCapability { challengeId: string; verificationToken: string }
export interface RegistrationInput {
  fullName: string;
  email?: string;
  phone?: string;
  password: string;
  confirmPassword: string;
  acceptTerms: true;
}

export async function registerCustomer(input: RegistrationInput): Promise<RegistrationReceipt> {
  const response = await apiClient.post<unknown>('/auth/register', input);
  return receiptEnvelope.parse(response.data).data;
}

export async function verifyOtp(capability: VerificationCapability, code: string): Promise<VerificationDetails> {
  const response = await apiClient.post<unknown>('/auth/verify-otp', { challengeId: capability.challengeId, verificationToken: capability.verificationToken, code });
  return detailsEnvelope.parse(response.data).data;
}

export async function resendOtp(capability: VerificationCapability): Promise<RegistrationReceipt> {
  const response = await apiClient.post<unknown>('/auth/resend-otp', { challengeId: capability.challengeId, verificationToken: capability.verificationToken });
  return receiptEnvelope.parse(response.data).data;
}

export async function getVerificationStatus(capability: VerificationCapability, signal?: AbortSignal): Promise<VerificationDetails> {
  const response = await apiClient.get<unknown>('/auth/verification-status', {
    params: { challengeId: capability.challengeId },
    headers: { 'X-Verification-Token': capability.verificationToken },
    ...(signal ? { signal } : {}),
  });
  return detailsEnvelope.parse(response.data).data;
}

// This bearer capability is scoped to a verification challenge. It is never an
// authenticated session. Do not put it in a URL or persist passwords/OTP codes.
export function saveRegistrationReceipt(receipt: RegistrationReceipt): void {
  sessionStorage.setItem(storageKey, JSON.stringify(registrationReceiptSchema.parse(receipt)));
}

export function readRegistrationReceipt(): RegistrationReceipt | null {
  try {
    const stored = sessionStorage.getItem(storageKey);
    if (!stored) return null;
    const parsed = registrationReceiptSchema.safeParse(JSON.parse(stored) as unknown);
    if (parsed.success) return parsed.data;
    sessionStorage.removeItem(storageKey);
  } catch { /* Storage may be disabled, or a stale receipt may be malformed. */ }
  return null;
}

export function clearRegistrationReceipt(): void {
  sessionStorage.removeItem(storageKey);
}
