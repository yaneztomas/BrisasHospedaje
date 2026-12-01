import { Router } from 'express';
import { env } from '../../config/env.js';
import { query as defaultQuery } from '../../db/pool.js';
import {
  clearAdminSessionCookie,
  extractAdminSessionToken,
  setAdminSessionCookie,
  verifyAdminSessionToken,
} from '../../lib/adminAuth.js';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { csrfGuard } from '../../middleware/csrfGuard.js';
import { adminApiLimiter, adminLoginLimiter } from '../../middleware/rateLimits.js';
import { createRequireAdmin, requireOwner } from '../../middleware/requireAdmin.js';
import { validate } from '../../middleware/validate.js';
import {
  changePasswordBodySchema,
  createManualPaymentBodySchema,
  createTeamMemberBodySchema,
  devLoginBodySchema,
  listBookingsQuerySchema,
  listEmailsQuerySchema,
  listPaymentsQuerySchema,
  loginBodySchema,
  paymentReasonBodySchema,
  resendBookingEmailBodySchema,
  retryEmailBodySchema,
  sendCustomEmailBodySchema,
  transitionBookingStatusBodySchema,
  updateBookingNotesBodySchema,
  updateProfileBodySchema,
  updateTeamMemberBodySchema,
  uuidParamsSchema,
} from './admin.schemas.js';
import { adminService as defaultAdminService, createAdminService } from './admin.service.js';

function setAdminCacheHeaders(_req, res, next) {
  res.set('Cache-Control', 'no-store, private');
  res.set('Vary', 'Cookie');
  next();
}

/**
 * Builds the Express router for all /api/admin/* endpoints.
 */
export function createAdminRouter({
  dbQuery = defaultQuery,
  config = env,
  service = null,
} = {}) {
  const adminService =
    service ||
    (dbQuery === defaultQuery && config === env
      ? defaultAdminService
      : createAdminService({ dbQuery, config }));

  const requireAdmin = createRequireAdmin({ dbQuery, config });
  const adminRouter = Router();

  adminRouter.use(setAdminCacheHeaders);
  adminRouter.use(csrfGuard);
  adminRouter.use(adminApiLimiter);

  adminRouter.post(
    '/auth/login',
    adminLoginLimiter,
    validate({ body: loginBodySchema }),
    asyncHandler(async (req, res) => {
      const { user, token } = await adminService.login(req.body);
      setAdminSessionCookie(req, res, token, config);
      res.status(200).json({ user });
    })
  );

  adminRouter.post(
    '/auth/dev-login',
    adminLoginLimiter,
    validate({ body: devLoginBodySchema }),
    asyncHandler(async (req, res) => {
      const { user, token } = await adminService.devLogin(req.body);
      setAdminSessionCookie(req, res, token, config);
      res.status(200).json({ user });
    })
  );

  adminRouter.post(
    '/auth/logout',
    asyncHandler(async (req, res) => {
      const sessionSecret = config.ADMIN_SESSION_SECRET || env.ADMIN_SESSION_SECRET;
      const token = extractAdminSessionToken(req);
      const payload = verifyAdminSessionToken(token, sessionSecret);
      if (payload?.sub && typeof adminService.logoutAdmin === 'function') {
        try {
          await adminService.logoutAdmin(payload.sub);
        } catch {
          // Always clear cookie even if session version bump cannot be persisted.
        }
      }
      clearAdminSessionCookie(req, res, config);
      res.status(204).end();
    })
  );

  adminRouter.use(requireAdmin);

  adminRouter.get('/auth/me', (req, res) => {
    res.status(200).json({ user: req.admin });
  });

  adminRouter.get(
    '/profile',
    asyncHandler(async (req, res) => {
      const result = await adminService.getProfile(req.admin);
      res.status(200).json(result);
    })
  );

  adminRouter.patch(
    '/profile',
    validate({ body: updateProfileBodySchema }),
    asyncHandler(async (req, res) => {
      const result = await adminService.updateProfile(req.admin.id, req.body);
      res.status(200).json(result);
    })
  );

  adminRouter.post(
    '/profile/password',
    validate({ body: changePasswordBodySchema }),
    asyncHandler(async (req, res) => {
      const { ok, user, token } = await adminService.changePassword(req.admin.id, req.body);
      setAdminSessionCookie(req, res, token, config);
      res.status(200).json({ ok, user });
    })
  );

  adminRouter.get(
    '/team',
    requireOwner,
    asyncHandler(async (_req, res) => {
      const result = await adminService.listTeam();
      res.status(200).json(result);
    })
  );

  adminRouter.post(
    '/team',
    requireOwner,
    validate({ body: createTeamMemberBodySchema }),
    asyncHandler(async (req, res) => {
      const result = await adminService.createTeamMember(req.body);
      res.status(201).json(result);
    })
  );

  adminRouter.patch(
    '/team/:id',
    requireOwner,
    validate({ params: uuidParamsSchema, body: updateTeamMemberBodySchema }),
    asyncHandler(async (req, res) => {
      const result = await adminService.updateTeamMember(req.admin.id, req.params.id, req.body);
      res.status(200).json(result);
    })
  );

  adminRouter.get(
    '/overview',
    asyncHandler(async (_req, res) => {
      const result = await adminService.getOverview();
      res.status(200).json(result);
    })
  );

  adminRouter.get(
    '/bookings',
    validate({ query: listBookingsQuerySchema }),
    asyncHandler(async (req, res) => {
      const result = await adminService.listBookings(req.query);
      res.status(200).json(result);
    })
  );

  adminRouter.get(
    '/bookings/:id',
    validate({ params: uuidParamsSchema }),
    asyncHandler(async (req, res) => {
      const result = await adminService.getBookingDetail(req.params.id);
      res.status(200).json(result);
    })
  );

  adminRouter.patch(
    '/bookings/:id',
    validate({ params: uuidParamsSchema, body: updateBookingNotesBodySchema }),
    asyncHandler(async (req, res) => {
      const result = await adminService.updateBookingNotes(req.admin, req.params.id, req.body);
      res.status(200).json(result);
    })
  );

  adminRouter.post(
    '/bookings/:id/status',
    validate({ params: uuidParamsSchema, body: transitionBookingStatusBodySchema }),
    asyncHandler(async (req, res) => {
      const result = await adminService.transitionBookingStatus(req.admin, req.params.id, req.body);
      res.status(200).json(result);
    })
  );

  adminRouter.post(
    '/bookings/:id/payments',
    validate({ params: uuidParamsSchema, body: createManualPaymentBodySchema }),
    asyncHandler(async (req, res) => {
      const result = await adminService.createManualPayment(req.admin, req.params.id, req.body);
      res.status(201).json(result);
    })
  );

  adminRouter.post(
    '/bookings/:id/emails',
    validate({ params: uuidParamsSchema, body: resendBookingEmailBodySchema }),
    asyncHandler(async (req, res) => {
      const result = await adminService.resendBookingEmail(req.admin, req.params.id, req.body);
      res.status(202).json(result);
    })
  );

  adminRouter.get(
    '/payments',
    validate({ query: listPaymentsQuerySchema }),
    asyncHandler(async (req, res) => {
      const result = await adminService.listPayments(req.query);
      res.status(200).json(result);
    })
  );

  adminRouter.post(
    '/payments/:id/void',
    validate({ params: uuidParamsSchema, body: paymentReasonBodySchema }),
    asyncHandler(async (req, res) => {
      const result = await adminService.voidPayment(req.admin, req.params.id, req.body);
      res.status(200).json(result);
    })
  );

  adminRouter.post(
    '/payments/:id/refund',
    requireOwner,
    validate({ params: uuidParamsSchema, body: paymentReasonBodySchema }),
    asyncHandler(async (req, res) => {
      const result = await adminService.refundPayment(req.admin, req.params.id, req.body);
      res.status(200).json(result);
    })
  );

  adminRouter.get(
    '/emails',
    validate({ query: listEmailsQuerySchema }),
    asyncHandler(async (req, res) => {
      const result = await adminService.listEmails(req.query);
      res.status(200).json(result);
    })
  );

  adminRouter.post(
    '/emails/send',
    validate({ body: sendCustomEmailBodySchema }),
    asyncHandler(async (req, res) => {
      const result = await adminService.sendCustomEmail(req.admin, req.body);
      res.status(201).json(result);
    })
  );

  adminRouter.get(
    '/emails/:id',
    validate({ params: uuidParamsSchema }),
    asyncHandler(async (req, res) => {
      const result = await adminService.getEmailById(req.params.id);
      res.status(200).json(result);
    })
  );

  adminRouter.post(
    '/emails/:id/retry',
    validate({ params: uuidParamsSchema, body: retryEmailBodySchema }),
    asyncHandler(async (req, res) => {
      const result = await adminService.retryEmail(req.admin, req.params.id);
      res.status(200).json(result);
    })
  );

  const root = Router();
  root.use('/admin', adminRouter);
  return root;
}
