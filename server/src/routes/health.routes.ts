import { Router } from 'express';
import { createReadinessHandler, getHealth } from '../controllers/health.controller.js';
import type { ReadinessProbe } from '../services/health.service.js';

export function createHealthRouter(probe: ReadinessProbe): Router {
  const router = Router();
  router.get('/', getHealth);
  router.get('/ready', createReadinessHandler(probe));
  return router;
}
