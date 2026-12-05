import type { RequestHandler } from 'express';
import { AppError } from '../middlewares/error-handler.js';
import type { ReadinessProbe } from '../services/health.service.js';

export const getHealth: RequestHandler = (_request, response) => {
  response.json({
    data: {
      status: 'ok',
      service: 'maison-doree-api',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    },
    meta: { requestId: response.locals.requestId as string },
  });
};

export function createReadinessHandler(probe: ReadinessProbe): RequestHandler {
  return async (_request, response) => {
    try {
      await probe();
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Chưa thể kết nối cơ sở dữ liệu. Vui lòng kiểm tra SQL Server và cấu hình kết nối.');
    }
    response.json({
      data: { status: 'ready', database: 'connected' },
      meta: { requestId: response.locals.requestId as string },
    });
  };
}
