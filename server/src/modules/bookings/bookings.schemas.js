import { z } from 'zod';
import { isValidIsoDate } from '../../lib/dates.js';
import { validateRut } from '../../lib/rut.js';

export const isoDateSchema = z
  .string()
  .refine(isValidIsoDate, 'Fecha inválida (formato esperado YYYY-MM-DD).');

export const extraSelectionSchema = z
  .object({
    slug: z.string().trim().regex(/^[a-z0-9-]+$/),
    quantity: z.coerce.number().int().min(1).max(20),
  })
  .strict();

export const createBookingBodySchema = z
  .object({
    accommodationSlug: z.string().trim().regex(/^[a-z0-9-]+$/),
    checkIn: isoDateSchema,
    checkOut: isoDateSchema,
    guests: z.coerce.number().int().min(1).max(20),
    extras: z.array(extraSelectionSchema).max(10).default([]),
    paymentMode: z.enum(['full', 'deposit']).optional(),
    customer: z
      .object({
        fullName: z.string().trim().min(3, 'Ingresa tu nombre completo.').max(120),
        email: z.string().trim().toLowerCase().email('Email inválido.').max(160),
        phone: z
          .string()
          .trim()
          .regex(/^\+?[0-9 ]{8,16}$/, 'Teléfono inválido (ej: +56 9 1234 5678).'),
        rut: z
          .string()
          .trim()
          .optional()
          .transform((val) => (val ? val : undefined))
          .refine((val) => !val || validateRut(val), 'RUT inválido.'),
      })
      .strict(),
    notes: z
      .string()
      .trim()
      .max(1000)
      .optional()
      .transform((val) => (val ? val : undefined)),
    acceptTerms: z.literal(true, {
      errorMap: () => ({ message: 'Debes aceptar las condiciones y políticas de estadía.' }),
    }),
  })
  .strict()
  .refine((data) => data.checkOut > data.checkIn, {
    path: ['checkOut'],
    message: 'La fecha de salida debe ser posterior a la fecha de llegada.',
  });

export const bookingCodeParamsSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^BQ-[A-Z0-9]{6}$/, 'Código de reserva inválido.'),
  })
  .strict();

export const bookingSessionBodySchema = z
  .object({
    token: z
      .string()
      .trim()
      .min(16, 'Token de acceso inválido.')
      .max(256, 'Token de acceso inválido.'),
  })
  .strict();
