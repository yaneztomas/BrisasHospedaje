import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { query as defaultQuery } from '../../db/pool.js';
import { setBookingSessionCookie } from '../../lib/bookingCookie.js';
import { formatCLP } from '../../lib/money.js';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { webhookLimiter } from '../../middleware/rateLimits.js';
import { validate } from '../../middleware/validate.js';
import { escapeHtml } from '../emails/templates/layout.js';
import { hydrateMockPayment, setMockOutcome } from './flow.mock.js';
import { processFlowToken, simulateFlowPayment } from './payments.service.js';

const simulateBodySchema = z
  .object({
    flowToken: z.string().trim().min(1),
    outcome: z.enum(['paid', 'rejected']),
    methodDetail: z.string().trim().max(120).optional(),
  })
  .strict();

const decisionBodySchema = z
  .object({
    token: z.string().trim().min(1),
    outcome: z.enum(['paid', 'rejected', 'cancelled']),
    methodDetail: z.string().trim().max(120).optional(),
  })
  .strict();

export function buildReturnRedirectUrl(outcome) {
  const code = outcome?.booking?.code || '';
  if (code) {
    return `/reserva/${encodeURIComponent(code)}`;
  }
  return '/reservar';
}

function applyBookingCookieFromOutcome(req, res, outcome) {
  res.set('Cache-Control', 'no-store, private');
  res.set('Vary', 'Cookie');
  if (outcome?.booking?.code && (outcome?.accessToken || outcome?.accessTokenHash)) {
    setBookingSessionCookie(req, res, {
      code: outcome.booking.code,
      accessToken: outcome.accessToken,
      accessTokenHash: outcome.accessTokenHash,
    });
  }
}

export function createPaymentsRouter() {
  const router = Router();
  const isMockAllowed = env.FLOW_MOCK && env.NODE_ENV !== 'production';

  if (isMockAllowed) {
    router.post(
      '/payments/flow/simulate',
      validate({ body: simulateBodySchema }),
      asyncHandler(async (req, res) => {
        const outcome = await simulateFlowPayment(req.body);
        applyBookingCookieFromOutcome(req, res, outcome);
        res.json({
          result: outcome.result,
          booking: outcome.booking,
          ...(outcome.accessToken ? { accessToken: outcome.accessToken } : {}),
          payment: outcome.payment,
          emails: outcome.emails,
        });
      })
    );
  }

  router.post(
    '/payments/flow/confirm',
    webhookLimiter,
    asyncHandler(async (req, res) => {
      const token =
        typeof req.body?.token === 'string'
          ? req.body.token.trim()
          : typeof req.query?.token === 'string'
            ? req.query.token.trim()
            : '';
      await processFlowToken(token, 'webhook');
      res.status(200).send('OK');
    })
  );

  const handleReturn = asyncHandler(async (req, res) => {
    const token =
      typeof req.body?.token === 'string'
        ? req.body.token.trim()
        : typeof req.query?.token === 'string'
          ? req.query.token.trim()
          : '';
    const outcome = await processFlowToken(token, 'return');
    applyBookingCookieFromOutcome(req, res, outcome);
    res.redirect(303, buildReturnRedirectUrl(outcome));
  });

  router.get('/payments/flow/return', webhookLimiter, handleReturn);
  router.post('/payments/flow/return', webhookLimiter, handleReturn);

  if (isMockAllowed) {
    router.get(
      '/dev/flow/pay',
      asyncHandler(async (req, res) => {
        const token = typeof req.query?.token === 'string' ? req.query.token.trim() : '';
        if (!token) {
          return res.status(400).send('Falta parámetro token');
        }

        const { rows } = await defaultQuery(
          `
          SELECT p.amount, p.commerce_order, b.code, a.name AS accommodation_name
          FROM payments p
          INNER JOIN bookings b ON b.id = p.booking_id
          INNER JOIN accommodations a ON a.id = b.accommodation_id
          WHERE p.flow_token = $1
          `,
          [token]
        );

        const info = rows[0];
        const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Simulador Flow · Brisas Quisqueñas</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #f1f5f9; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; }
    .card { background: #fff; border-radius: 12px; padding: 28px; max-width: 440px; width: 100%; box-shadow: 0 10px 25px rgba(15,44,66,0.12); }
    h1 { font-size: 1.25rem; color: #0f2c42; margin: 0 0 8px; }
    p { color: #475569; font-size: 0.95rem; margin: 0 0 16px; }
    .meta { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; margin-bottom: 18px; font-size: 0.9rem; }
    .actions { display: flex; flex-direction: column; gap: 10px; }
    button { width: 100%; padding: 12px 16px; border: 0; border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 0.95rem; }
    .approve { background: #16a34a; color: #fff; }
    .reject { background: #dc2626; color: #fff; }
    .abandon { background: #64748b; color: #fff; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Simulador Pasarela Flow (Desarrollo)</h1>
    <p>Selecciona el resultado de pago simulado para continuar el flujo de retorno.</p>
    <div class="meta">
      <div><strong>Reserva:</strong> ${escapeHtml(info?.code || '-')}</div>
      <div><strong>Alojamiento:</strong> ${escapeHtml(info?.accommodation_name || '-')}</div>
      <div><strong>Orden:</strong> ${escapeHtml(info?.commerce_order || '-')}</div>
      <div><strong>Monto:</strong> ${escapeHtml(info ? formatCLP(info.amount) : '-')} CLP</div>
    </div>
    <div class="actions">
      <form method="POST" action="/api/dev/flow/decision">
        <input type="hidden" name="token" value="${escapeHtml(token)}">
        <input type="hidden" name="outcome" value="paid">
        <input type="hidden" name="methodDetail" value="Webpay Plus (Simulado)">
        <button type="submit" class="approve">Aprobar Pago</button>
      </form>
      <form method="POST" action="/api/dev/flow/decision">
        <input type="hidden" name="token" value="${escapeHtml(token)}">
        <input type="hidden" name="outcome" value="rejected">
        <button type="submit" class="reject">Rechazar Pago</button>
      </form>
      <form method="POST" action="/api/dev/flow/decision">
        <input type="hidden" name="token" value="${escapeHtml(token)}">
        <input type="hidden" name="outcome" value="cancelled">
        <button type="submit" class="abandon">Abandonar / Anular</button>
      </form>
    </div>
  </div>
</body>
</html>`;

        return res.status(200).type('html').send(html);
      })
    );

    router.post(
      '/dev/flow/decision',
      validate({ body: decisionBodySchema }),
      asyncHandler(async (req, res) => {
        const { token, outcome, methodDetail } = req.body;
        const { rows } = await defaultQuery(
          `
          SELECT p.*, b.contact_email
          FROM payments p
          INNER JOIN bookings b ON b.id = p.booking_id
          WHERE p.flow_token = $1
          `,
          [token]
        );
        if (rows.length > 0) {
          const p = rows[0];
          hydrateMockPayment({
            token: p.flow_token,
            flowOrder: p.flow_order,
            commerceOrder: p.commerce_order,
            amount: p.amount,
            currency: p.currency,
            email: p.contact_email,
            status: p.flow_status || 1,
          });
          setMockOutcome(token, outcome, methodDetail);
        }
        const processed = await processFlowToken(token, 'dev_ui');
        applyBookingCookieFromOutcome(req, res, processed);
        res.redirect(303, buildReturnRedirectUrl(processed));
      })
    );
  }

  return router;
}
