import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { bookingsLimiter } from '../../middleware/rateLimits.js';
import { validate } from '../../middleware/validate.js';
import {
  bookingCodeParamsSchema,
  createBookingBodySchema,
} from './bookings.schemas.js';
import {
  createBooking,
  getBookingByCodeAndToken,
  retryBookingPayment,
} from './bookings.service.js';

function extractBookingToken(req) {
  if (typeof req.query?.t === 'string' && req.query.t.trim()) {
    return req.query.t.trim();
  }
  const headerToken = req.headers['x-booking-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  return '';
}

export function createBookingsRouter() {
  const router = Router();

  router.post(
    '/bookings',
    bookingsLimiter,
    validate({ body: createBookingBodySchema }),
    asyncHandler(async (req, res) => {
      const idempotencyKey = req.headers['idempotency-key'];
      const result = await createBooking(req.body, {
        idempotencyKey: typeof idempotencyKey === 'string' ? idempotencyKey : null,
      });
      res.status(201).json(result);
    })
  );

  router.get(
    '/bookings/:code',
    validate({ params: bookingCodeParamsSchema }),
    asyncHandler(async (req, res) => {
      const token = extractBookingToken(req);
      const detail = await getBookingByCodeAndToken(req.params.code, token);
      res.json(detail);
    })
  );

  router.post(
    '/bookings/:code/pay',
    bookingsLimiter,
    validate({ params: bookingCodeParamsSchema }),
    asyncHandler(async (req, res) => {
      const token = extractBookingToken(req);
      const result = await retryBookingPayment(req.params.code, token);
      res.json(result);
    })
  );

  return router;
}
