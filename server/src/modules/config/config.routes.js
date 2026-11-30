import { Router } from 'express';
import { checkDbHealth } from '../../db/pool.js';
import { todayInSantiago } from '../../lib/dates.js';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { getBusinessSettings } from '../settings/settings.repository.js';

export function createConfigRouter() {
  const router = Router();

  router.get(
    '/health',
    asyncHandler(async (_req, res) => {
      const db = await checkDbHealth();
      res.json({
        status: 'ok',
        db,
        version: '1.1.0',
      });
    })
  );

  router.get(
    '/config',
    asyncHandler(async (_req, res) => {
      const settings = await getBusinessSettings();

      res.json({
        currency: 'CLP',
        payment: {
          mode: settings.paymentMode,
          depositPercent: settings.depositPercent,
          provider: 'flow',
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
