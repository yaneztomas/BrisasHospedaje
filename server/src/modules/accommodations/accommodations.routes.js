import { Router } from 'express';
import { z } from 'zod';
import { notFound } from '../../lib/errors.js';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { getBusinessSettings } from '../settings/settings.repository.js';
import {
  getActiveAccommodationBySlug,
  listActiveAccommodations,
  listActiveExtras,
  listActiveLocationsWithAccommodations,
  listVisibleReviews,
} from './accommodations.repository.js';

const slugParamsSchema = z.object({
  slug: z.string().trim().regex(/^[a-z0-9-]+$/),
});

export function createCatalogRouter() {
  const router = Router();

  router.get(
    '/locations',
    asyncHandler(async (_req, res) => {
      const items = await listActiveLocationsWithAccommodations();
      res.json({ items });
    })
  );

  router.get(
    '/accommodations',
    asyncHandler(async (_req, res) => {
      const items = await listActiveAccommodations();
      res.json({ items });
    })
  );

  router.get(
    '/accommodations/:slug',
    validate({ params: slugParamsSchema }),
    asyncHandler(async (req, res) => {
      const accommodation = await getActiveAccommodationBySlug(req.params.slug);
      if (!accommodation) {
        throw notFound('Alojamiento no encontrado.');
      }
      res.json(accommodation);
    })
  );

  router.get(
    '/extras',
    asyncHandler(async (_req, res) => {
      const items = await listActiveExtras();
      res.json({ items });
    })
  );

  router.get(
    '/reviews',
    asyncHandler(async (_req, res) => {
      const [settings, items] = await Promise.all([
        getBusinessSettings(),
        listVisibleReviews(),
      ]);

      res.json({
        summary: {
          rating: settings.googleRating,
          count: settings.googleReviewsCount,
          mapsUrl: settings.googleMapsReviewsUrl,
        },
        items,
      });
    })
  );

  return router;
}
