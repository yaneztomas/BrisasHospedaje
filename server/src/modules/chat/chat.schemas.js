import { z } from 'zod';

const emptyToUndefined = (val) => {
  if (val === undefined || val === null) return undefined;
  const trimmed = String(val).trim();
  return trimmed === '' ? undefined : trimmed;
};

export const INCIDENT_CATEGORIES = [
  'agua_caliente',
  'acceso_llaves',
  'urgente',
  'wifi_tv',
  'electricidad',
  'limpieza',
  'equipamiento',
  'reserva_pago',
  'otro',
];

export const postChatMessageBodySchema = z.object({
  sessionToken: z.preprocess(
    emptyToUndefined,
    z.string().min(6, 'Token de sesión inválido.').max(128).optional()
  ),
  message: z
    .string()
    .trim()
    .min(1, 'Escribe un mensaje para continuar.')
    .max(1000, 'El mensaje no puede superar los 1000 caracteres.'),
  customerName: z.preprocess(emptyToUndefined, z.string().max(120).optional()),
  customerPhone: z.preprocess(emptyToUndefined, z.string().max(32).optional()),
});

export const chatSessionParamsSchema = z.object({
  sessionToken: z.string().trim().min(6).max(128),
});

export const createIncidentBodySchema = z.preprocess(
  (raw) => {
    if (!raw || typeof raw !== 'object') return raw;
    return {
      ...raw,
      customerName: raw.customerName ?? raw.fullName,
      customerPhone: raw.customerPhone ?? raw.phone,
      customerEmail: raw.customerEmail ?? raw.email,
    };
  },
  z.object({
    sessionToken: z.preprocess(
      emptyToUndefined,
      z.string().min(6).max(128).optional()
    ),
    bookingCode: z.preprocess(
      (val) => {
        const cleaned = emptyToUndefined(val);
        return cleaned ? cleaned.toUpperCase() : undefined;
      },
      z
        .string()
        .regex(/^BQ-[A-Z0-9]{6}$/, 'Código de reserva inválido (ej: BQ-7K3M9P).')
        .optional()
    ),
    category: z.enum(INCIDENT_CATEGORIES, {
      errorMap: () => ({ message: 'Selecciona una categoría válida.' }),
    }),
    customerName: z
      .string()
      .trim()
      .min(2, 'Ingresa tu nombre.')
      .max(120)
      .transform((val) => val.replace(/[\r\n]+/g, ' ').trim()),
    customerPhone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ]{8,16}$/, 'Teléfono inválido (ej: +56 9 1234 5678).'),
    customerEmail: z.preprocess(
      (val) => {
        const cleaned = emptyToUndefined(val);
        return cleaned ? cleaned.toLowerCase() : undefined;
      },
      z.string().email('Email inválido.').max(160).optional()
    ),
    description: z
      .string()
      .trim()
      .min(5, 'Describe brevemente la incidencia (mínimo 5 caracteres).')
      .max(2000, 'La descripción no puede superar los 2000 caracteres.'),
  })
);

export const whatsappWebhookBodySchema = z
  .object({
    object: z.string().max(64).optional(),
    entry: z
      .array(
        z
          .object({
            id: z.string().max(128).optional(),
            changes: z
              .array(
                z
                  .object({
                    field: z.string().max(64).optional(),
                    value: z.record(z.unknown()).optional(),
                  })
                  .passthrough()
              )
              .max(50)
              .optional(),
          })
          .passthrough()
      )
      .max(50)
      .optional(),
  })
  .strict();
