import type { AxiosResponse } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './api';
import { clearRegistrationReceipt, getVerificationStatus, readRegistrationReceipt, registerCustomer, resendOtp, saveRegistrationReceipt, verifyOtp, type RegistrationReceipt } from './auth';
import { normalizeVietnamesePhone, registrationFormSchema, toRegistrationInput } from './registration-validation';

const receipt: RegistrationReceipt = {
  challengeId: '11111111-1111-4111-8111-111111111111', verificationToken: 'fixture-capability-not-a-real-secret',
  channel: 'EMAIL', maskedDestination: 'n***@example.com', expiresAt: '2026-11-26T12:05:00.000Z', resendAfter: '2026-11-26T12:01:00.000Z',
  deliveryStatus: 'QUEUED', verified: false, message: 'Yêu cầu đang chờ gửi.',
};
const validForm = { channel: 'EMAIL' as const, fullName: '  Nguyễn Mai  ', identifier: '  MAI@example.com  ', password: 'MaisonCustomer2026!', confirmPassword: 'MaisonCustomer2026!', acceptTerms: true };
afterEach(() => { sessionStorage.clear(); localStorage.clear(); vi.restoreAllMocks(); });

describe('Registration client validation — no provider delivery evidence', () => {
  it('normalizes email and emits only the strict CUSTOMER registration fields', () => {
    expect(toRegistrationInput(validForm)).toEqual({ fullName: 'Nguyễn Mai', email: 'mai@example.com', password: validForm.password, confirmPassword: validForm.confirmPassword, acceptTerms: true });
  });
  it.each(['0912 345 678', '+84 912-345-678', '(0912)345678'])('normalizes Vietnamese mobile %s', (phone) => {
    expect(normalizeVietnamesePhone(phone)).toBe('+84912345678');
    expect(toRegistrationInput({ ...validForm, channel: 'SMS', identifier: phone }).phone).toBe('+84912345678');
  });
  it.each([
    { identifier: 'khong-phai-email' },
    { channel: 'SMS', identifier: '+123456' },
    { password: 'short', confirmPassword: 'short' },
    { password: 'onlylowercaseletters', confirmPassword: 'onlylowercaseletters' },
    { password: `Aa1${'ệ'.repeat(24)}`, confirmPassword: `Aa1${'ệ'.repeat(24)}` },
    { password: `MaisonCustomer2026!${String.fromCharCode(0)}`, confirmPassword: `MaisonCustomer2026!${String.fromCharCode(0)}` },
    { confirmPassword: 'MaisonOther2026!' },
    { acceptTerms: false },
    { fullName: '<script>alert(1)</script>' },
  ])('rejects invalid registration fields %#', (change) => {
    expect(registrationFormSchema.safeParse({ ...validForm, ...change }).success).toBe(false);
  });
  it('accepts Unicode case and number classes consistently with the backend', () => {
    const password = 'ẮằẾềỨựỶỷỐồĐđ١٢٣٤';
    expect(registrationFormSchema.safeParse({ ...validForm, password, confirmPassword: password }).success).toBe(true);
  });
});

describe('Auth Axios contract — automated HTTP fixtures only', () => {
  it('parses a genuine response shape instead of inventing registration success', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { data: receipt } } as AxiosResponse);
    expect(await registerCustomer(toRegistrationInput(validForm))).toEqual(receipt);
    expect(post).toHaveBeenCalledWith('/auth/register', toRegistrationInput(validForm));
  });
  it('rejects malformed or invented delivery states from the API', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { data: { ...receipt, deliveryStatus: 'DELIVERED_WITHOUT_PROVIDER' } } } as AxiosResponse);
    await expect(registerCustomer(toRegistrationInput(validForm))).rejects.toThrow();
  });
  it('propagates backend delivery failure without producing a success response', async () => {
    vi.spyOn(apiClient, 'post').mockRejectedValue(new Error('fixture transport failure'));
    await expect(registerCustomer(toRegistrationInput(validForm))).rejects.toThrow('fixture transport failure');
  });
  it('uses a token header for status and puts only challengeId in URL parameters', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { data: receipt } } as AxiosResponse);
    const result = await getVerificationStatus(receipt);
    expect(result).not.toHaveProperty('verificationToken');
    expect(get).toHaveBeenCalledWith('/auth/verification-status', { params: { challengeId: receipt.challengeId }, headers: { 'X-Verification-Token': receipt.verificationToken } });
  });
  it('sends only capability and code for verification, and capability for resend', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { data: receipt } } as AxiosResponse);
    const capability = { challengeId: receipt.challengeId, verificationToken: receipt.verificationToken };
    await verifyOtp(capability, '123456');
    await resendOtp(capability);
    expect(post).toHaveBeenNthCalledWith(1, '/auth/verify-otp', { ...capability, code: '123456' });
    expect(post).toHaveBeenNthCalledWith(2, '/auth/resend-otp', capability);
  });
  it('stores only a validated receipt in sessionStorage and drops unknown password/OTP fields', () => {
    saveRegistrationReceipt({ ...receipt, password: 'must-not-persist', code: '123456' } as RegistrationReceipt);
    expect(readRegistrationReceipt()).toEqual(receipt);
    expect(sessionStorage.getItem('maison-doree.registration-challenge.v1')).not.toContain('must-not-persist');
    expect(sessionStorage.getItem('maison-doree.registration-challenge.v1')).not.toContain('123456');
    expect(localStorage.length).toBe(0);
    clearRegistrationReceipt();
    expect(readRegistrationReceipt()).toBeNull();
  });
  it('ignores malformed stored capabilities', () => {
    sessionStorage.setItem('maison-doree.registration-challenge.v1', '{invalid-json');
    expect(readRegistrationReceipt()).toBeNull();
  });
});
