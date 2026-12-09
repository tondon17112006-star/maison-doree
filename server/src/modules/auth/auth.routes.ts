import { Router } from 'express';
import { assertEmailActionsEnabled, assertRegistrationEnabled, stagingSettings } from '../../deployment/staging.js';
import { env } from '../../config/env.js';
import { createAuthController } from './auth.controller.js';
import { createAuthService } from './auth.service.js';
import type { AuthService } from './auth.types.js';

export interface AuthRouterOptions { service?: AuthService }

export function createAuthRouter(options: AuthRouterOptions = {}): Router {
  if (options.service && env.NODE_ENV !== 'test') throw new Error('Injected auth HTTP services are only permitted with NODE_ENV=test.');
  const router = Router();
  const controller = createAuthController(options.service ?? createAuthService());
  router.use((_request, response, next) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Pragma', 'no-cache');
    response.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  router.get('/features', (_request, response) => {
    const settings = stagingSettings();
    response.json({ data: { demo: settings.demo, registrationEnabled: settings.registrationEnabled, emailActionsEnabled: settings.emailActionsEnabled } });
  });
  router.post('/register', (_request, _response, next) => { assertRegistrationEnabled(); next(); }, controller.register);
  router.post('/verify-otp', (_request, _response, next) => { assertEmailActionsEnabled(); next(); }, controller.verifyOtp);
  router.post('/resend-otp', (_request, _response, next) => { assertEmailActionsEnabled(); next(); }, controller.resendOtp);
  router.get('/verification-status', controller.verificationStatus);
  return router;
}
