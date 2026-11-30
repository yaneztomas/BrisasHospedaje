import { z } from 'zod';
import { isValidIsoDate } from '../../lib/dates.js';

export const isoDateSchema = z
  .string()
  .refine(isValidIsoDate, 'Fecha inválida (formato esperado YYYY-MM-DD).');

export const extraSelectionSchema = z
  .object({
    slug: z.string().trim().regex(/^[a-z0-9-]+$/),
    quantity: z.coerce.number().int().min(1).max(20),
  })
  .strict();

export const quoteBodySchema = z
  .object({
    accommodationSlug: z.string().trim().regex(/^[a-z0-9-]+$/),
    checkIn: isoDateSchema,
    checkOut: isoDateSchema,
    guests: z.coerce.number().int().min(1).max(20),
    extras: z.array(extraSelectionSchema).max(10).default([]),
    paymentMode: z.enum(['full', 'deposit']).optional(),
  })
  .strict()
  .refine((data) => data.checkOut > data.checkIn, {
    path: ['checkOut'],
    message: 'La fecha de salida debe ser posterior a la fecha de llegada.',
  });
