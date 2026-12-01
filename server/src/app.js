import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { createEnforceHttpsMiddleware } from './middleware/enforceHttps.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import { requestId } from './middleware/requestId.js';
import { createCatalogRouter } from './modules/accommodations/accommodations.routes.js';
import { createAdminRouter } from './modules/admin/admin.routes.js';
import { createAvailabilityRouter } from './modules/availability/availability.routes.js';
import { createBookingsRouter } from './modules/bookings/bookings.routes.js';
import { createChatRouter } from './modules/chat/chat.routes.js';
import { createConfigRouter } from './modules/config/config.routes.js';
import { createCronRouter } from './modules/cron/cron.routes.js';
import { createPaymentsRouter } from './modules/payments/payments.routes.js';
import { createPricingRouter } from './modules/pricing/pricing.routes.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(requestId);
  app.use(createEnforceHttpsMiddleware(env));

  const hstsConfig =
    env.FORCE_HTTPS || env.NODE_ENV === 'production'
      ? {
          maxAge: env.HSTS_MAX_AGE,
          includeSubDomains: true,
          preload: true,
        }
      : false;

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          styleSrc: ["'unsafe-inline'"],
          formAction: ["'self'"],
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      hsts: hstsConfig,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          return callback(null, true);
        }
        if (env.CORS_ORIGINS_LIST.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
    })
  );

  app.use(
    express.json({
      limit: '100kb',
      verify(req, _res, buf) {
        req.rawBody = buf;
      },
    })
  );
  app.use('/api/payments/flow', express.urlencoded({ extended: false, limit: '32kb' }));
  app.use('/api/dev/flow', express.urlencoded({ extended: false, limit: '32kb' }));

  const api = express.Router();
  api.use(createConfigRouter());
  api.use(createCatalogRouter());
  api.use(createAvailabilityRouter());
  api.use(createPricingRouter());
  api.use(createBookingsRouter());
  api.use(createPaymentsRouter());
  api.use(createChatRouter());
  api.use(createAdminRouter());
  api.use(createCronRouter());

  app.use('/api', api);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
