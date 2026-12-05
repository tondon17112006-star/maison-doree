import type { Request, Response } from 'express';
import type { AuthContext, AuthService } from './auth.types.js';
import { challengeSchema, registrationSchema, verificationStatusQuerySchema, verifyOtpSchema } from './auth.validators.js';

const context = (request: Request, response: Response): AuthContext => ({ ip: request.ip ?? request.socket.remoteAddress ?? 'unknown', requestId: String(response.locals.requestId ?? 'unassigned') });

export function createAuthController(service: AuthService) {
  return {
    register: async (request: Request, response: Response) => {
      const data = await service.register(registrationSchema.parse(request.body), context(request, response));
      response.status(202).json({ data, meta: { requestId: response.locals.requestId as string } });
    },
    verifyOtp: async (request: Request, response: Response) => {
      const data = await service.verifyOtp(verifyOtpSchema.parse(request.body), context(request, response));
      response.json({ data, meta: { requestId: response.locals.requestId as string } });
    },
    resendOtp: async (request: Request, response: Response) => {
      const data = await service.resendOtp(challengeSchema.parse(request.body), context(request, response));
      response.status(202).json({ data, meta: { requestId: response.locals.requestId as string } });
    },
    verificationStatus: async (request: Request, response: Response) => {
      const query = verificationStatusQuerySchema.parse(request.query);
      const input = challengeSchema.parse({ ...query, verificationToken: request.get('X-Verification-Token') });
      const data = await service.verificationStatus(input, context(request, response));
      response.json({ data, meta: { requestId: response.locals.requestId as string } });
    },
  };
}
