import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { quoteAvailabilityLimiter } from '../../middleware/rateLimits.js';
import { validate } from '../../middleware/validate.js';
import {
  accommodationAvailabilityQuerySchema,
  globalAvailabilityQuerySchema,
  slugParamsSchema,
} from './availability.schemas.js';
import {
  getAccommodationAvailability,
  searchGlobalAvailability,
} from './availability.service.js';

export function createAvailabilityRouter() {
  const router = Router();

  router.get(
    '/accommodations/:slug/availability',
    quoteAvailabilityLimiter,
    validate({
      params: slugParamsSchema,
      query: accommodationAvailabilityQuerySchema,
    }),
    asyncHandler(async (req, res) => {
      const result = await getAccommodationAvailability(req.params.slug, req.query);
      res.set('Cache-Control', 'no-store');
      res.json(result);
    })
  );

  router.get(
    '/availability',
    quoteAvailabilityLimiter,
    validate({ query: globalAvailabilityQuerySchema }),
    asyncHandler(async (req, res) => {
      const result = await searchGlobalAvailability(req.query);
      res.set('Cache-Control', 'no-store');
      res.json(result);
    })
  );

  return router;
}
