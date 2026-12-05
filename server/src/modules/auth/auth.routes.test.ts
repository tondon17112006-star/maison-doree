import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { AppError, errorHandler } from '../../middlewares/error-handler.js';
import { requestContext } from '../../middlewares/request-context.js';
import { createAuthRouter } from './auth.routes.js';
import type { AuthService, VerificationDto } from './auth.types.js';

const receipt: VerificationDto = { challengeId: 'a51bb66f-cbc6-4c70-b4d3-47e849ee87e4', verificationToken: 'fixture-capability-'.repeat(5), channel: 'EMAIL', maskedDestination: 'a•••@example.invalid', expiresAt: '2026-11-26T00:05:00.000Z', resendAfter: '2026-11-26T00:01:00.000Z', deliveryStatus: 'QUEUED', verified: false, message: 'Yêu cầu đã được tiếp nhận.' };
const registration = { fullName: 'Nguyễn An', email: 'AN@EXAMPLE.INVALID', password: 'MaisonDemo12345', confirmPassword: 'MaisonDemo12345', acceptTerms: true };
function service(): AuthService {
  return { register: vi.fn(async () => receipt), verifyOtp: vi.fn(async () => ({ ...receipt, verified: true })), resendOtp: vi.fn(async () => receipt), verificationStatus: vi.fn(async () => receipt) };
}
function app(auth: AuthService) {
  const application = express();
  application.use(requestContext);
  application.use(express.json());
  application.use('/api/v1/auth', createAuthRouter({ service: auth }));
  application.use(errorHandler);
  return application;
}

describe('Auth HTTP contracts (injected service, not SQL/provider evidence)', () => {
  it('accepts normalized CUSTOMER registration and protects capability responses from caching', async () => {
    const auth = service();
    const result = await request(app(auth)).post('/api/v1/auth/register').send(registration);
    expect(result.status).toBe(202);
    expect(auth.register).toHaveBeenCalledWith(expect.objectContaining({ email: 'an@example.invalid' }), expect.objectContaining({ requestId: expect.any(String), ip: expect.any(String) }));
    expect(result.body.data).toMatchObject({ verified: false, deliveryStatus: 'QUEUED' });
    expect(result.headers['cache-control']).toBe('no-store');
    expect(result.headers['referrer-policy']).toBe('no-referrer');
  });
  it('rejects role injection before invoking the service', async () => {
    const auth = service();
    const result = await request(app(auth)).post('/api/v1/auth/register').send({ ...registration, role: 'ADMIN' });
    expect(result.status).toBe(400);
    expect(auth.register).not.toHaveBeenCalled();
  });
  it('reads the verification capability from a header, not a URL token', async () => {
    const auth = service();
    const result = await request(app(auth)).get('/api/v1/auth/verification-status').query({ challengeId: receipt.challengeId }).set('X-Verification-Token', receipt.verificationToken!);
    expect(result.status).toBe(200);
    expect(auth.verificationStatus).toHaveBeenCalledWith({ challengeId: receipt.challengeId, verificationToken: receipt.verificationToken }, expect.any(Object));
    const unsafe = await request(app(auth)).get('/api/v1/auth/verification-status').query({ challengeId: receipt.challengeId, verificationToken: receipt.verificationToken });
    expect(unsafe.status).toBe(400);
  });
  it('requires the capability even when a challenge UUID is known', async () => {
    const auth = service();
    const result = await request(app(auth)).get('/api/v1/auth/verification-status').query({ challengeId: receipt.challengeId });
    expect(result.status).toBe(400);
    expect(auth.verificationStatus).not.toHaveBeenCalled();
  });
  it('validates OTP formatting and resend body scope', async () => {
    const auth = service();
    const body = { challengeId: receipt.challengeId, verificationToken: receipt.verificationToken };
    expect((await request(app(auth)).post('/api/v1/auth/verify-otp').send({ ...body, code: '12345' })).status).toBe(400);
    expect((await request(app(auth)).post('/api/v1/auth/resend-otp').send({ ...body, userId: 'other-user' })).status).toBe(400);
    expect(auth.verifyOtp).not.toHaveBeenCalled();
    expect(auth.resendOtp).not.toHaveBeenCalled();
  });
  it('reports a real sending failure as FAILED rather than SENT', async () => {
    const auth = service();
    vi.mocked(auth.register).mockResolvedValue({ ...receipt, deliveryStatus: 'FAILED', message: 'Chưa gửi được mã xác thực.' });
    const result = await request(app(auth)).post('/api/v1/auth/register').send(registration);
    expect(result.status).toBe(202);
    expect(result.body.data.deliveryStatus).toBe('FAILED');
    expect(result.body.data.verificationToken).toBe(receipt.verificationToken);
  });
  it('returns an honest unavailable integration response', async () => {
    const auth = service();
    vi.mocked(auth.register).mockRejectedValue(new AppError(503, 'SMS_NOT_CONFIGURED', 'Chưa cấu hình nhà cung cấp SMS.'));
    const result = await request(app(auth)).post('/api/v1/auth/register').send(registration);
    expect(result.status).toBe(503);
    expect(result.body.error.code).toBe('SMS_NOT_CONFIGURED');
    expect(result.body.data).toBeUndefined();
  });
  it('preserves safe status codes for authorization and brute-force limits', async () => {
    const auth = service();
    const body = { challengeId: receipt.challengeId, verificationToken: receipt.verificationToken, code: '123456' };
    vi.mocked(auth.verifyOtp).mockRejectedValue(new AppError(429, 'AUTH_RATE_LIMITED', 'Vui lòng thử lại sau.'));
    expect((await request(app(auth)).post('/api/v1/auth/verify-otp').send(body)).status).toBe(429);
    vi.mocked(auth.verifyOtp).mockRejectedValue(new AppError(404, 'VERIFICATION_NOT_FOUND', 'Không tìm thấy phiên xác thực.'));
    expect((await request(app(auth)).post('/api/v1/auth/verify-otp').send(body)).status).toBe(404);
  });
});
