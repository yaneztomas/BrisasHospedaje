import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

function createLimiter(windowMs, max, message) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    handler: (req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message,
          requestId: req.id || null,
        },
      });
    },
  });
}

export const bookingsLimiter = createLimiter(
  10 * 60 * 1000,
  20,
  'Demasiados intentos de reserva desde tu IP. Intenta nuevamente en unos minutos.'
);

export const bookingAccessLimiter = createLimiter(
  10 * 60 * 1000,
  30,
  'Demasiadas consultas de reserva desde tu IP. Intenta nuevamente en unos minutos.'
);

export const quoteAvailabilityLimiter = createLimiter(
  60 * 1000,
  120,
  'Demasiadas consultas seguidas. Espera un momento antes de volver a intentar.'
);

export const webhookLimiter = createLimiter(
  60 * 1000,
  60,
  'Límite de notificaciones de pasarela excedido.'
);

export const chatLimiter = createLimiter(
  60 * 1000,
  60,
  'Demasiados mensajes en el chat. Espera un momento antes de volver a escribir.'
);

export const adminLoginLimiter = createLimiter(
  15 * 60 * 1000,
  15,
  'Demasiados intentos de inicio de sesión. Intenta nuevamente en unos minutos.'
);

export const adminApiLimiter = createLimiter(
  60 * 1000,
  180,
  'Demasiadas solicitudes al panel de administración. Espera un momento.'
);
