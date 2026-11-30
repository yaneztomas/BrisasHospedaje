import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { AppError } from '../lib/errors.js';

export function errorHandler(err, req, res, _next) {
  const requestId = req.id || null;

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
        requestId,
      },
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Los datos enviados no son válidos.',
        details: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
        requestId,
      },
    });
  }

  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'El cuerpo JSON enviado no es válido.',
        requestId,
      },
    });
  }

  if (err && err.code === '23P01') {
    return res.status(409).json({
      error: {
        code: 'DATES_UNAVAILABLE',
        message: 'Las fechas seleccionadas ya no se encuentran disponibles.',
        requestId,
      },
    });
  }

  if (env.NODE_ENV !== 'test') {
    console.error(`[error][${requestId || '-'}]`, err?.stack || err?.message || err);
  }

  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Ocurrió un error interno inesperado.',
      requestId,
    },
  });
}
