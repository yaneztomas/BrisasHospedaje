import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { quoteAvailabilityLimiter } from '../../middleware/rateLimits.js';
import { validate } from '../../middleware/validate.js';
import { quoteBodySchema } from './pricing.schemas.js';
import { quoteStay } from './pricing.service.js';

export function createPricingRouter() {
  const router = Router();

  router.post(
    '/quote',
    quoteAvailabilityLimiter,
    validate({ body: quoteBodySchema }),
    asyncHandler(async (req, res) => {
      const { quote } = await quoteStay(req.body);
      res.json(quote);
    })
  );

  return router;
}
