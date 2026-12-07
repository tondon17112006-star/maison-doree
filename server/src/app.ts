import { createRestaurantConfigRouter } from './modules/restaurant-config/config.routes.js';
import type { RestaurantConfigService } from './modules/restaurant-config/config.service.js';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { AppError, errorHandler } from './middlewares/error-handler.js';
import { requestContext, requestLogger } from './middlewares/request-context.js';
import { createHealthRouter } from './routes/health.routes.js';
import { probeDatabase, type ReadinessProbe } from './services/health.service.js';
import { createCatalogRouter } from './modules/catalog/catalog.routes.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import type { AuthService } from './modules/auth/auth.types.js';
import { authRateLimit } from './middlewares/auth-rate-limit.js';
import { createSessionRouter } from './modules/session/session.routes.js';
import type { SessionService } from './modules/session/session.service.js';
import type { GoogleService } from './modules/session/google.service.js';
import { createCatalogAdminRouter, createCatalogMediaRouter } from './modules/catalog/catalog.admin.routes.js';
import type { CatalogAdminService } from './modules/catalog/catalog.admin.service.js';
import type { CatalogUploads } from './modules/catalog/catalog.uploads.js';
import type { CatalogRepository } from './modules/catalog/catalog.types.js';
import { createReservationRouter } from './modules/reservations/reservation.routes.js';
import type { ReservationService } from './modules/reservations/reservation.service.js';
import { createOrderRouter } from './modules/orders/order.routes.js';
import type { OrderService } from './modules/orders/order.service.js';
import { createCashRouter } from './modules/payments/cash.routes.js';
import type { CashService } from './modules/payments/cash.service.js';
import { createPromotionRouter } from './modules/promotions/promotion.routes.js';
import type { PromotionService } from './modules/promotions/promotion.service.js';
import { createStaffRouter } from './modules/staff/staff.routes.js';
import type { StaffService } from './modules/staff/staff.service.js';
import { createReviewRouter } from './modules/reviews/review.routes.js';
import type { ReviewService } from './modules/reviews/review.service.js';
import { createRevenueRouter } from './modules/revenue/revenue.routes.js';
import type { RevenueService } from './modules/revenue/revenue.service.js';

interface AppOptions {
  restaurantConfigService?: RestaurantConfigService;
  readinessProbe?: ReadinessProbe;
  webOrigin?: string;
  logging?: boolean;
  authService?: AuthService;
  sessionService?: SessionService;
  googleService?: GoogleService;
  catalogAdminService?: CatalogAdminService;
  catalogUploads?: CatalogUploads;
  catalogRepository?: CatalogRepository;
  reservationService?: ReservationService;
  orderService?: OrderService;
  cashService?: CashService;
  promotionService?: PromotionService;
  staffService?: StaffService;
  reviewService?: ReviewService;
  revenueService?: RevenueService;
}

export function createApp(options: AppOptions = {}) {
  const app = express();
  const allowedOrigin = options.webOrigin ?? env.WEB_ORIGIN;
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY_HOPS || false);
  app.use(requestContext);
  app.use(requestLogger(options.logging ?? env.NODE_ENV !== 'test'));
  app.use(helmet());
  app.use(cors({
    origin(origin, callback) {
      if (!origin || origin === allowedOrigin) {
        callback(null, true);
        return;
      }
      callback(new AppError(403, 'ORIGIN_NOT_ALLOWED', 'Nguồn truy cập chưa được cho phép.'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  }));
  app.use(express.json({ limit: '64kb' }));
  app.use('/api/v1/health', createHealthRouter(options.readinessProbe ?? probeDatabase));
  app.use('/api/v1/auth', authRateLimit(), createSessionRouter({ ...(options.sessionService ? { service: options.sessionService } : {}), ...(options.googleService ? { google: options.googleService } : {}) }), createAuthRouter(options.authService ? { service: options.authService } : {}));
  app.use('/api/v1/admin/catalog', createCatalogAdminRouter({ ...(options.sessionService ? { session: options.sessionService } : {}), ...(options.catalogAdminService ? { service: options.catalogAdminService } : {}), ...(options.catalogUploads ? { uploads: options.catalogUploads } : {}) }));
  app.use('/api/v1/media/menu', createCatalogMediaRouter(options.catalogUploads));
  app.use('/api/v1', createReservationRouter({ ...(options.sessionService ? {session:options.sessionService} : {}), ...(options.reservationService ? {service:options.reservationService} : {}) }));
  app.use('/api/v1', createOrderRouter({ ...(options.sessionService ? {session:options.sessionService} : {}), ...(options.orderService ? {service:options.orderService} : {}) }));
  app.use('/api/v1', createCashRouter({ ...(options.sessionService ? {session:options.sessionService} : {}), ...(options.cashService ? {service:options.cashService} : {}) }));
  app.use('/api/v1', createPromotionRouter({ ...(options.sessionService ? {session:options.sessionService} : {}), ...(options.promotionService ? {service:options.promotionService} : {}) }));
  app.use('/api/v1', createCatalogRouter(options.catalogRepository ? { repository: options.catalogRepository } : {}));
  app.use('/api/v1', createStaffRouter({ ...(options.sessionService ? { session: options.sessionService } : {}), ...(options.staffService ? { service: options.staffService } : {}) }));
  app.use('/api/v1', createReviewRouter({ ...(options.sessionService ? { session: options.sessionService } : {}), ...(options.reviewService ? { service: options.reviewService } : {}) }));
  app.use('/api/v1/restaurant-config', createRestaurantConfigRouter({ ...(options.sessionService ? { session: options.sessionService } : {}), ...(options.restaurantConfigService ? { service: options.restaurantConfigService } : {}) }));
  app.use('/api/v1/admin/revenue', createRevenueRouter({ ...(options.sessionService ? { session: options.sessionService } : {}), ...(options.revenueService ? { service: options.revenueService } : {}) }));
  app.use((_request, _response, next) => {
    next(new AppError(404, 'NOT_FOUND', 'Không tìm thấy đường dẫn được yêu cầu.'));
  });
  app.use(errorHandler);
  return app;
}
