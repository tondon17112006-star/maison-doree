import { describe, expect, it } from 'vitest';
import { challengeSchema, normalizeVietnamesePhone, registrationSchema, verifyOtpSchema } from './auth.validators.js';

const emailRegistration = { fullName: '  Nguyễn An  ', email: ' AN@EXAMPLE.INVALID ', password: 'MaisonDemo12345', confirmPassword: 'MaisonDemo12345', acceptTerms: true };

describe('Registration and OTP input boundaries', () => {
  it('normalizes email/name while preserving password bytes', () => {
    const result = registrationSchema.parse(emailRegistration);
    expect(result.email).toBe('an@example.invalid');
    expect(result.fullName).toBe('Nguyễn An');
    const password = ' Abcdefgh123456 ';
    expect(registrationSchema.parse({ ...emailRegistration, password, confirmPassword: password }).password).toBe(password);
  });
  it('normalizes local Vietnamese mobile numbers to E.164', () => {
    const result = registrationSchema.parse({ fullName: 'Nguyễn An', phone: '0912 345 678', password: 'MaisonDemo12345', confirmPassword: 'MaisonDemo12345', acceptTerms: true });
    expect(result.phone).toBe('+84912345678');
    expect(normalizeVietnamesePhone('+84 (912)-345.678')).toBe('+84912345678');
  });
  it.each(['ADMIN', 'STAFF', 'CUSTOMER'])('rejects client role assignment %s', roleCode => {
    expect(registrationSchema.safeParse({ ...emailRegistration, roleCode }).success).toBe(false);
  });
  it.each([
    { password: 'short', confirmPassword: 'short' },
    { password: 'alllowercase123', confirmPassword: 'alllowercase123' },
    { password: 'ALLUPPERCASE123', confirmPassword: 'ALLUPPERCASE123' },
    { password: 'NoDigitsInThisPassword', confirmPassword: 'NoDigitsInThisPassword' },
    { confirmPassword: 'DifferentPassword12' },
    { acceptTerms: false },
    { email: 'invalid-email' },
    { phone: '0912345678' },
    { fullName: '<script>alert(1)</script>' },
  ])('rejects invalid registration boundaries %j', change => {
    expect(registrationSchema.safeParse({ ...emailRegistration, ...change }).success).toBe(false);
  });
  it('enforces bcrypt byte limits for multibyte Unicode passwords', () => {
    const password = `Aa1${'ế'.repeat(24)}`;
    expect(password.length).toBeLessThan(72);
    expect(registrationSchema.safeParse({ ...emailRegistration, password, confirmPassword: password }).success).toBe(false);
  });
  it('requires exactly one contact and actual consent', () => {
    expect(registrationSchema.safeParse({ fullName: 'Nguyễn An', password: 'MaisonDemo12345', confirmPassword: 'MaisonDemo12345', acceptTerms: true }).success).toBe(false);
    const withoutConsent: Record<string, unknown> = { ...emailRegistration };
    delete withoutConsent.acceptTerms;
    expect(registrationSchema.safeParse(withoutConsent).success).toBe(false);
  });
  it('bounds capability requests and requires six OTP digits', () => {
    const input = { challengeId: 'a51bb66f-cbc6-4c70-b4d3-47e849ee87e4', verificationToken: 'a'.repeat(100) };
    expect(verifyOtpSchema.parse({ ...input, code: '000123' }).code).toBe('000123');
    expect(verifyOtpSchema.safeParse({ ...input, code: '12345' }).success).toBe(false);
    expect(verifyOtpSchema.safeParse({ ...input, code: 'abc123' }).success).toBe(false);
    expect(challengeSchema.safeParse({ ...input, userId: 'privileged-target' }).success).toBe(false);
  });
});
