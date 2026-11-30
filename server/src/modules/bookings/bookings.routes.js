import { Router } from 'express';
import {
  extractBookingTokenFromCookie,
  setBookingSessionCookie,
} from '../../lib/bookingCookie.js';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { bookingAccessLimiter, bookingsLimiter } from '../../middleware/rateLimits.js';
import { validate } from '../../middleware/validate.js';
import {
  bookingCodeParamsSchema,
  bookingSessionBodySchema,
  createBookingBodySchema,
} from './bookings.schemas.js';
import {
  createBooking,
  getBookingByCodeAndToken,
  retryBookingPayment,
  verifyBookingAccessToken,
} from './bookings.service.js';

function extractBookingToken(req) {
  const cookieToken = extractBookingTokenFromCookie(req, req.params?.code);
  if (cookieToken) {
    return cookieToken;
  }
  const headerToken = req.headers['x-booking-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  return '';
}

function setPrivateNoStoreHeaders(res) {
  res.set('Cache-Control', 'no-store, private');
  res.set('Vary', 'Cookie');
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
      setPrivateNoStoreHeaders(res);
      setBookingSessionCookie(req, res, {
        code: result.booking.code,
        accessToken: result.accessToken,
      });
      res.status(201).json(result);
    })
  );

  router.post(
    '/bookings/:code/session',
    bookingAccessLimiter,
    validate({ params: bookingCodeParamsSchema, body: bookingSessionBodySchema }),
    asyncHandler(async (req, res) => {
      await verifyBookingAccessToken(req.params.code, req.body.token);
      setPrivateNoStoreHeaders(res);
      setBookingSessionCookie(req, res, {
        code: req.params.code,
        accessToken: req.body.token,
      });
      res.status(200).json({ ok: true, code: req.params.code });
    })
  );

  router.get(
    '/bookings/:code',
    bookingAccessLimiter,
    validate({ params: bookingCodeParamsSchema }),
    asyncHandler(async (req, res) => {
      const token = extractBookingToken(req);
      const detail = await getBookingByCodeAndToken(req.params.code, token);
      setPrivateNoStoreHeaders(res);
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
      setPrivateNoStoreHeaders(res);
      res.json(result);
    })
  );

  return router;
}
