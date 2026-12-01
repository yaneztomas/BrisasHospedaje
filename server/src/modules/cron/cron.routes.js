import { Router } from 'express';
import { env } from '../../config/env.js';
import { query as defaultQuery } from '../../db/pool.js';
import { withTransaction as defaultWithTransaction } from '../../db/tx.js';
import { safeEqualText } from '../../lib/adminAuth.js';
import { todayInSantiago } from '../../lib/dates.js';
import { asyncHandler } from '../../middleware/asyncHandler.js';

function extractBearerToken(req) {
  const authHeader = req.get?.('authorization') || req.headers?.authorization || '';
  if (typeof authHeader !== 'string') return '';
  const match = authHeader.trim().match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

/**
 * Builds maintenance cron routes (/api/cron/sweep) authenticated with CRON_SECRET.
 */
export function createCronRouter({
  dbQuery = defaultQuery,
  runTx = defaultWithTransaction,
  config = env,
} = {}) {
  const router = Router();

  router.get(
    '/cron/sweep',
    asyncHandler(async (req, res) => {
      const cronSecret = config.CRON_SECRET || '';
      if (config.NODE_ENV === 'production' && (!cronSecret || cronSecret === 'dev-cron-secret')) {
        return res.status(503).json({
          error: {
            code: 'CRON_NOT_CONFIGURED',
            message: 'CRON_SECRET no está configurado para producción.',
            requestId: req.id || null,
          },
        });
      }

      const providedToken = extractBearerToken(req);
      if (!safeEqualText(providedToken, cronSecret)) {
        return res.status(401).json({
          error: {
            code: 'UNAUTHORIZED',
            message: 'Token de cron inválido.',
            requestId: req.id || null,
          },
        });
      }

      const today = todayInSantiago();
      const txExecutor = typeof runTx === 'function' ? runTx : defaultWithTransaction;
      const summary = await txExecutor(async (client) => {
        const execQuery = typeof client?.query === 'function' ? client.query.bind(client) : dbQuery;

        const { rows: expiredRows } = await execQuery(
          `
          UPDATE bookings
          SET status = 'expired'::booking_status,
              expired_at = COALESCE(expired_at, now())
          WHERE status = 'pending_payment'::booking_status
            AND expires_at IS NOT NULL
            AND expires_at <= now()
          RETURNING id
          `
        );
        const expiredIds = expiredRows.map((row) => row.id);

        if (expiredIds.length > 0) {
          await execQuery(
            `
            UPDATE payments
            SET status = 'cancelled'::payment_status
            WHERE booking_id = ANY($1::uuid[])
              AND status = 'pending'::payment_status
            `,
            [expiredIds]
          );

          await execQuery(
            `
            INSERT INTO booking_events (
              booking_id, event_type, from_status, to_status, actor_type, data
            )
            SELECT
              id, 'booking_expired', 'pending_payment'::booking_status,
              'expired'::booking_status, 'system', '{"reason":"cron_sweep"}'::jsonb
            FROM unnest($1::uuid[]) AS id
            `,
            [expiredIds]
          );
        }

        const { rows: completedRows } = await execQuery(
          `
          UPDATE bookings
          SET status = 'completed'::booking_status,
              completed_at = COALESCE(completed_at, now())
          WHERE status = 'confirmed'::booking_status
            AND check_out < $1::date
          RETURNING id
          `,
          [today]
        );
        const completedIds = completedRows.map((row) => row.id);

        if (completedIds.length > 0) {
          await execQuery(
            `
            INSERT INTO booking_events (
              booking_id, event_type, from_status, to_status, actor_type, data
            )
            SELECT
              id, 'booking_completed', 'confirmed'::booking_status,
              'completed'::booking_status, 'system', '{"reason":"cron_sweep"}'::jsonb
            FROM unnest($1::uuid[]) AS id
            `,
            [completedIds]
          );
        }

        return {
          expiredCount: expiredIds.length,
          completedCount: completedIds.length,
        };
      });

      return res.status(200).json({
        ok: true,
        ...summary,
        today,
        executedAt: new Date().toISOString(),
      });
    })
  );

  return router;
}
