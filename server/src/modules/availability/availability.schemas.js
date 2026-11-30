import { z } from 'zod';
import { diffDays, isValidIsoDate } from '../../lib/dates.js';

export const isoDateSchema = z
  .string()
  .refine(isValidIsoDate, 'Fecha inválida (formato esperado YYYY-MM-DD).');

export const slugParamsSchema = z.object({
  slug: z.string().trim().regex(/^[a-z0-9-]+$/),
});

export const accommodationAvailabilityQuerySchema = z
  .object({
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.from && data.to) {
      if (data.to <= data.from) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['to'],
          message: 'El parámetro "to" debe ser posterior a "from".',
        });
      } else if (diffDays(data.from, data.to) > 400) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['to'],
          message: 'El rango de disponibilidad no puede superar 400 días.',
        });
      }
    }
  });

export const globalAvailabilityQuerySchema = z
  .object({
    checkIn: isoDateSchema,
    checkOut: isoDateSchema,
    guests: z.coerce.number().int().min(1).max(20).default(1),
  })
  .refine((data) => data.checkOut > data.checkIn, {
    path: ['checkOut'],
    message: 'La fecha de salida debe ser posterior a la fecha de llegada.',
  });
