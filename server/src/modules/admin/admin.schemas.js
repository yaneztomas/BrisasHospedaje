import { z } from 'zod';
import { isValidIsoDate } from '../../lib/dates.js';

const emptyStrToUndefined = (val) => {
  if (val === undefined || val === null) return undefined;
  if (typeof val === 'string' && val.trim() === '') return undefined;
  return val;
};

const optionalNullableText = (maxLen) =>
  z
    .union([z.string().trim().max(maxLen), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined) return undefined;
      if (val === null || val === '') return null;
      return val;
    });

const optionalPictureUrl = z
  .union([z.string().trim().max(500), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null || val === '') return null;
    return val;
  })
  .refine(
    (val) =>
      val === undefined ||
      val === null ||
      /^https?:\/\/\S+$/i.test(val) ||
      /^\/[a-zA-Z0-9/_.-]+$/.test(val),
    'La URL de foto de perfil debe comenzar con http(s):// o /.'
  );

const isoDateQuerySchema = z.preprocess(
  emptyStrToUndefined,
  z
    .string()
    .refine(isValidIsoDate, 'Fecha inválida (formato esperado YYYY-MM-DD).')
    .optional()
);

const attentionQuerySchema = z.preprocess(
  emptyStrToUndefined,
  z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .optional()
    .transform((val) => {
      if (val === undefined) return undefined;
      if (typeof val === 'boolean') return val;
      return val === 'true' || val === '1';
    })
);

const pageQuerySchema = z.preprocess(
  emptyStrToUndefined,
  z.coerce.number().int().min(1).max(10000).default(1)
);

const pageSizeQuerySchema = z.preprocess(
  emptyStrToUndefined,
  z.coerce.number().int().min(1).max(100).default(20)
);

export const uuidParamsSchema = z
  .object({
    id: z.string().uuid('Identificador UUID inválido.'),
  })
  .strict();

export const loginBodySchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Correo electrónico inválido.').max(160),
    password: z.string().min(1, 'Ingresa tu contraseña.').max(200),
  })
  .strict();

export const devLoginBodySchema = z
  .object({
    email: z.preprocess(
      emptyStrToUndefined,
      z.string().trim().toLowerCase().email('Correo electrónico inválido.').max(160).optional()
    ),
  })
  .strict();

export const updateProfileBodySchema = z
  .object({
    fullName: z
      .union([z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres.').max(120), z.null()])
      .optional(),
    phone: optionalNullableText(40),
    jobTitle: optionalNullableText(120),
    pictureUrl: optionalPictureUrl,
    notes: optionalNullableText(2000),
  })
  .strict();

export const changePasswordBodySchema = z
  .object({
    currentPassword: z.string().min(1, 'Ingresa tu contraseña actual.').max(200),
    newPassword: z
      .string()
      .min(8, 'La nueva contraseña debe tener al menos 8 caracteres.')
      .max(200),
  })
  .strict();

export const createTeamMemberBodySchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Correo electrónico inválido.').max(160),
    fullName: optionalNullableText(120),
    role: z.enum(['owner', 'staff']),
    phone: optionalNullableText(40),
    jobTitle: optionalNullableText(120),
    password: z
      .string()
      .min(8, 'La contraseña debe tener al menos 8 caracteres.')
      .max(200),
  })
  .strict();

export const updateTeamMemberBodySchema = z
  .object({
    role: z.enum(['owner', 'staff']).optional(),
    isActive: z.boolean().optional(),
    fullName: optionalNullableText(120),
    jobTitle: optionalNullableText(120),
    phone: optionalNullableText(40),
  })
  .strict();

export const listBookingsQuerySchema = z
  .object({
    status: z.preprocess(
      emptyStrToUndefined,
      z.enum(['pending_payment', 'confirmed', 'cancelled', 'expired', 'completed']).optional()
    ),
    source: z.preprocess(emptyStrToUndefined, z.enum(['web', 'manual', 'whatsapp']).optional()),
    accommodationId: z.preprocess(emptyStrToUndefined, z.string().uuid('accommodationId inválido.').optional()),
    from: isoDateQuerySchema,
    to: isoDateQuerySchema,
    q: z.preprocess(emptyStrToUndefined, z.string().trim().max(120).optional()),
    attention: attentionQuerySchema,
    page: pageQuerySchema,
    pageSize: pageSizeQuerySchema,
  })
  .strict();

export const updateBookingNotesBodySchema = z
  .object({
    adminNotes: optionalNullableText(2000),
    customerNotes: optionalNullableText(1000),
    requiresAttention: z.boolean().optional(),
    attentionReason: optionalNullableText(500),
  })
  .strict();

export const transitionBookingStatusBodySchema = z
  .object({
    status: z.enum(['pending_payment', 'confirmed', 'cancelled', 'expired', 'completed']),
    reason: optionalNullableText(500),
    notifyCustomer: z.boolean().optional().default(true),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.status === 'cancelled' && (!data.reason || data.reason.trim().length < 3)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'Debes indicar un motivo de al menos 3 caracteres para cancelar la reserva.',
      });
    }
  });

export const createManualPaymentBodySchema = z
  .object({
    provider: z.enum(['transfer', 'cash']),
    amount: z.coerce
      .number()
      .int('El monto debe ser un número entero.')
      .min(1, 'El monto debe ser mayor a $0.')
      .max(100_000_000),
    paidAt: z.preprocess(
      emptyStrToUndefined,
      z
        .string()
        .trim()
        .refine((val) => !Number.isNaN(Date.parse(val)), 'Fecha de pago inválida.')
        .optional()
    ),
    reference: optionalNullableText(120),
    notes: optionalNullableText(500),
  })
  .strict();

export const resendBookingEmailBodySchema = z
  .object({
    template: z.enum(['customer_booking_confirmed', 'customer_booking_cancelled']),
  })
  .strict();

export const listPaymentsQuerySchema = z
  .object({
    provider: z.preprocess(emptyStrToUndefined, z.enum(['flow', 'transfer', 'cash']).optional()),
    status: z.preprocess(
      emptyStrToUndefined,
      z.enum(['pending', 'paid', 'rejected', 'cancelled', 'refunded', 'voided']).optional()
    ),
    from: isoDateQuerySchema,
    to: isoDateQuerySchema,
    q: z.preprocess(emptyStrToUndefined, z.string().trim().max(120).optional()),
    page: pageQuerySchema,
    pageSize: pageSizeQuerySchema,
  })
  .strict();

export const paymentReasonBodySchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(3, 'Debes indicar un motivo de al menos 3 caracteres.')
      .max(500),
  })
  .strict();

export const listEmailsQuerySchema = z
  .object({
    status: z.preprocess(emptyStrToUndefined, z.enum(['sent', 'failed', 'skipped']).optional()),
    template: z.preprocess(emptyStrToUndefined, z.string().trim().max(80).optional()),
    bookingId: z.preprocess(emptyStrToUndefined, z.string().uuid('bookingId inválido.').optional()),
    q: z.preprocess(emptyStrToUndefined, z.string().trim().max(120).optional()),
    page: pageQuerySchema,
    pageSize: pageSizeQuerySchema,
  })
  .strict();

export const sendCustomEmailBodySchema = z
  .object({
    toEmail: z.string().trim().toLowerCase().email('Correo destinatario inválido.').max(160),
    subject: z
      .string()
      .trim()
      .min(2, 'El asunto debe tener al menos 2 caracteres.')
      .max(160)
      .transform((val) => val.replace(/[\r\n]+/g, ' ').trim())
      .refine((val) => val.length >= 2, 'El asunto debe tener al menos 2 caracteres.'),
    message: z
      .string()
      .trim()
      .min(2, 'El mensaje debe tener al menos 2 caracteres.')
      .max(5000),
    bookingId: z.preprocess(
      emptyStrToUndefined,
      z
        .string()
        .trim()
        .max(64)
        .refine(
          (val) =>
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val) ||
            /^BQ-[A-Z0-9-]+$/i.test(val),
          'bookingId debe ser un UUID válido o código BQ-XXXXXX.'
        )
        .optional()
    ),
  })
  .strict();

export const retryEmailBodySchema = z.object({}).strict();
