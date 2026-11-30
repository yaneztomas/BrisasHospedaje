import { Router } from 'express';
import { env } from '../../config/env.js';
import { checkDbHealth, getPoolStats } from '../../db/pool.js';
import { todayInSantiago } from '../../lib/dates.js';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { getBusinessSettings } from '../settings/settings.repository.js';

export function createConfigRouter() {
  const router = Router();

  router.get(
    '/health',
    asyncHandler(async (req, res) => {
      const deep = req.query.deep === 'true' || req.query.deep === '1';
      const db = await checkDbHealth({ force: deep });
      res.set('Cache-Control', 'no-store');
      res.json({
        status: 'ok',
        db,
        version: '1.1.0',
        pool: getPoolStats(),
      });
    })
  );

  router.get(
    '/config',
    asyncHandler(async (_req, res) => {
      const settings = await getBusinessSettings();
      const isFlowMock = Boolean(env.FLOW_MOCK && env.NODE_ENV !== 'production');
      const flowEnvironment = isFlowMock
        ? 'mock'
        : /sandbox\.flow\.cl/i.test(env.FLOW_API_URL)
          ? 'sandbox'
          : 'production';

      res.set('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
      res.json({
        currency: 'CLP',
        payment: {
          mode: settings.paymentMode,
          depositPercent: settings.depositPercent,
          provider: 'flow',
          mock: isFlowMock,
          environment: flowEnvironment,
        },
        booking: {
          holdMinutes: settings.holdMinutes,
          minLeadDays: settings.minLeadDays,
          maxAdvanceDays: settings.maxAdvanceDays,
        },
        stay: {
          checkInTime: settings.checkInTime,
          checkOutTime: settings.checkOutTime,
        },
        policy: {
          cancellationText: settings.cancellationText,
          conditions: settings.conditions,
          prohibitions: settings.prohibitions,
        },
        contact: {
          address: 'Av. Francia 0149, 2701648 San Antonio, El Quisco, Valparaíso, Chile',
          phone: '+56 9 6250 5955',
          whatsapp: '56962505955',
          email: 'riquelmeana214@gmail.com',
        },
        today: todayInSantiago(),
      });
    })
  );

  return router;
}
