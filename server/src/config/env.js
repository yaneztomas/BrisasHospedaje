import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '../..');
const repoRoot = path.resolve(serverRoot, '..');

for (const envPath of [
  path.join(serverRoot, '.env.local'),
  path.join(repoRoot, '.env.local'),
  path.join(serverRoot, '.env'),
  path.join(repoRoot, '.env'),
]) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
  }
}

const boolFromEnv = (defaultValue) =>
  z.preprocess((val) => {
    if (val === undefined || val === null || val === '') return defaultValue;
    if (typeof val === 'boolean') return val;
    const normalized = String(val).trim().toLowerCase();
    if (['true', '1', 'yes', 'si'].includes(normalized)) return true;
    if (['false', '0', 'no'].includes(normalized)) return false;
    return val;
  }, z.boolean());

const emptyToUndefined = (val) => (val === '' || val === null ? undefined : val);

export function isNeonUrl(url) {
  return /neon\.tech/i.test(String(url || ''));
}

function shouldEnableSslByUrl(databaseUrl) {
  return /neon\.tech|sslmode=(require|verify-ca|verify-full)/i.test(String(databaseUrl || ''));
}

function isLocalHost(host) {
  const clean = String(host || '').trim().toLowerCase();
  return ['localhost', '127.0.0.1', '::1', 'mailpit'].includes(clean);
}

function normalizeHttpsOrigin(hostOrUrl) {
  const cleaned = String(hostOrUrl || '').trim().replace(/\/+$/, '');
  if (!cleaned) return null;
  if (/^https?:\/\//i.test(cleaned)) {
    return cleaned;
  }
  return `https://${cleaned}`;
}

function collectHostsFromCandidate(candidate, targetSet) {
  const cleaned = String(candidate || '').trim();
  if (!cleaned) return;
  try {
    const normalized = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
    const url = new URL(normalized);
    if (url.host) targetSet.add(url.host.toLowerCase());
    if (url.hostname) targetSet.add(url.hostname.toLowerCase());
  } catch {
    // Ignore malformed origin candidates; Zod schema validates public URLs separately.
  }
}

export function parseEnv(rawEnv = process.env) {
  const nodeEnv = rawEnv.NODE_ENV || 'development';
  const isProd = nodeEnv === 'production';
  const isTest = nodeEnv === 'test';
  const isVercel = Boolean(rawEnv.VERCEL || rawEnv.VERCEL_ENV);

  const primaryDatabaseUrl =
    emptyToUndefined(rawEnv.DATABASE_URL) ||
    emptyToUndefined(rawEnv.POSTGRES_URL) ||
    'postgres://brisas:brisas@localhost:5432/brisas';

  const unpooledDatabaseUrl =
    emptyToUndefined(rawEnv.DATABASE_URL_UNPOOLED) ||
    emptyToUndefined(rawEnv.POSTGRES_URL_NON_POOLING) ||
    emptyToUndefined(rawEnv.DIRECT_URL);

  const isNeon = isNeonUrl(primaryDatabaseUrl) || isNeonUrl(unpooledDatabaseUrl);
  const sslDefault = shouldEnableSslByUrl(primaryDatabaseUrl);
  const defaultPoolMax = isProd || isNeon || isVercel ? 5 : 10;
  const defaultCacheTtlMs = isTest ? 0 : 300_000;
  const resolvedSmtpHost = emptyToUndefined(rawEnv.SMTP_HOST) || 'localhost';
  const defaultSmtpRequireTls = isProd && !isLocalHost(resolvedSmtpHost);

  const vercelProdOrigin = normalizeHttpsOrigin(rawEnv.VERCEL_PROJECT_PRODUCTION_URL);
  const vercelPreviewOrigin = normalizeHttpsOrigin(rawEnv.VERCEL_URL);
  const vercelFallbackOrigin = vercelProdOrigin || vercelPreviewOrigin;

  const clientPublicUrlInput =
    emptyToUndefined(rawEnv.CLIENT_PUBLIC_URL) ||
    (isVercel && vercelFallbackOrigin ? vercelFallbackOrigin : 'http://localhost:5173');

  const apiPublicUrlInput =
    emptyToUndefined(rawEnv.API_PUBLIC_URL) ||
    (isVercel && vercelFallbackOrigin ? vercelFallbackOrigin : 'http://localhost:4000');

  const hasDedicatedAdminSessionSecret = Boolean(emptyToUndefined(rawEnv.ADMIN_SESSION_SECRET));
  const hasDedicatedBookingSessionSecret = Boolean(emptyToUndefined(rawEnv.BOOKING_SESSION_SECRET));
  const hasCustomCronSecret = Boolean(
    emptyToUndefined(rawEnv.CRON_SECRET) && rawEnv.CRON_SECRET !== 'dev-cron-secret'
  );
  const hasCustomWhatsappVerifyToken = Boolean(
    emptyToUndefined(rawEnv.WHATSAPP_VERIFY_TOKEN) &&
      rawEnv.WHATSAPP_VERIFY_TOKEN !== 'brisas-whatsapp-verify-token'
  );

  const adminSessionSecretInput =
    emptyToUndefined(rawEnv.ADMIN_SESSION_SECRET) ||
    emptyToUndefined(rawEnv.FLOW_SECRET_KEY) ||
    'dev-admin-session-secret-min-16';

  const bookingSessionSecretInput =
    emptyToUndefined(rawEnv.BOOKING_SESSION_SECRET) ||
    emptyToUndefined(rawEnv.ADMIN_SESSION_SECRET) ||
    emptyToUndefined(rawEnv.FLOW_SECRET_KEY) ||
    'dev-booking-session-secret-min-16';

  const schema = z
    .object({
      NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
      PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(65535).default(4000)),
      TZ: z.string().min(1).default('America/Santiago'),
      LOG_LEVEL: z
        .enum(['fatal', 'error', 'warn', 'info', 'debug', 'silent'])
        .default(isTest ? 'silent' : 'info'),

      FORCE_HTTPS: boolFromEnv(isProd),
      HSTS_MAX_AGE: z.preprocess(
        emptyToUndefined,
        z.coerce.number().int().min(0).max(63072000).default(31536000)
      ),
      TLS_CERT_PATH: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
      TLS_KEY_PATH: z.preprocess(emptyToUndefined, z.string().min(1).optional()),

      DATABASE_URL: z.string().min(1).default(primaryDatabaseUrl),
      DATABASE_URL_UNPOOLED: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
      DATABASE_URL_TEST: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
      DATABASE_SSL: boolFromEnv(sslDefault),
      DATABASE_SSL_REJECT_UNAUTHORIZED: boolFromEnv(true),
      DATABASE_SSL_CA: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
      DATABASE_POOL_MAX: z.preprocess(
        emptyToUndefined,
        z.coerce.number().int().min(1).max(50).default(defaultPoolMax)
      ),
      DATABASE_POOL_IDLE_MS: z.preprocess(
        emptyToUndefined,
        z.coerce.number().int().min(1000).max(120000).default(10000)
      ),
      DATABASE_CONNECT_TIMEOUT_MS: z.preprocess(
        emptyToUndefined,
        z.coerce.number().int().min(1000).max(60000).default(15000)
      ),
      DATABASE_LOCK_TIMEOUT_MS: z.preprocess(
        emptyToUndefined,
        z.coerce.number().int().min(500).max(30000).default(5000)
      ),
      DATABASE_STATEMENT_TIMEOUT_MS: z.preprocess(
        emptyToUndefined,
        z.coerce.number().int().min(1000).max(60000).default(15000)
      ),
      HEALTHCHECK_DB_PING: boolFromEnv(!isNeon),
      CATALOG_CACHE_TTL_MS: z.preprocess(
        emptyToUndefined,
        z.coerce.number().int().min(0).max(3600000).default(defaultCacheTtlMs)
      ),

      CLIENT_PUBLIC_URL: z.string().url().default(clientPublicUrlInput),
      API_PUBLIC_URL: z.string().url().default(apiPublicUrlInput),
      CORS_ORIGINS: z.string().default('http://localhost:5173'),

      FLOW_API_URL: z.string().url().default('https://sandbox.flow.cl/api'),
      FLOW_API_KEY: z.string().min(1).default('demo-key'),
      FLOW_SECRET_KEY: z.string().min(8).default('demo-secret-key-min-16'),
      FLOW_MOCK: boolFromEnv(false),
      FLOW_PAYMENT_METHOD: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).default(9)),

      SMTP_MODE: z.enum(['smtp', 'json']).default(isTest ? 'json' : 'smtp'),
      SMTP_HOST: z.string().min(1).default(resolvedSmtpHost),
      SMTP_PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(65535).default(1025)),
      SMTP_SECURE: boolFromEnv(false),
      SMTP_REQUIRE_TLS: boolFromEnv(defaultSmtpRequireTls),
      SMTP_TLS_REJECT_UNAUTHORIZED: boolFromEnv(true),
      SMTP_USER: z.string().default(''),
      SMTP_PASS: z.string().default(''),
      MAIL_FROM: z
        .string()
        .min(3)
        .default('Cabañas Brisas Quisqueñas <riquelmeana214@gmail.com>'),
      OWNER_NOTIFICATION_EMAIL: z
        .string()
        .email()
        .default('riquelmeana214@gmail.com'),
      EMAIL_ENABLED: boolFromEnv(true),

      SEED_ADMIN_EMAILS: z.string().default('riquelmeana214@gmail.com'),
      ADMIN_SESSION_SECRET: z.string().min(16),
      BOOKING_SESSION_SECRET: z.string().min(16),
      ADMIN_SESSION_HOURS: z.preprocess(
        emptyToUndefined,
        z.coerce.number().int().min(1).max(168).default(12)
      ),
      AUTH_DEV_BYPASS: boolFromEnv(false),
      ADMIN_INITIAL_PASSWORD: z.preprocess(
        emptyToUndefined,
        z.string().min(8).default('BrisasAdmin2026!')
      ),
      CRON_SECRET: z.string().min(1).default('dev-cron-secret'),

      WHATSAPP_VERIFY_TOKEN: z.preprocess(
        emptyToUndefined,
        z.string().min(1).default('brisas-whatsapp-verify-token')
      ),
      WHATSAPP_APP_SECRET: z.preprocess(emptyToUndefined, z.string().trim().default('')),
      WHATSAPP_ACCESS_TOKEN: z.string().default(''),
      WHATSAPP_PHONE_NUMBER_ID: z.string().default(''),
    })
    .superRefine((data, ctx) => {
      if (data.NODE_ENV === 'production' && data.FLOW_MOCK) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['FLOW_MOCK'],
          message: 'FLOW_MOCK=true está prohibido cuando NODE_ENV=production.',
        });
      }

      if (data.NODE_ENV === 'production' && data.AUTH_DEV_BYPASS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['AUTH_DEV_BYPASS'],
          message: 'AUTH_DEV_BYPASS=true está prohibido cuando NODE_ENV=production.',
        });
      }

      if (data.NODE_ENV === 'production' && data.FORCE_HTTPS) {
        for (const key of ['CLIENT_PUBLIC_URL', 'API_PUBLIC_URL', 'FLOW_API_URL']) {
          if (!String(data[key] || '').startsWith('https://')) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: [key],
              message: `${key} debe usar https:// en producción cuando FORCE_HTTPS=true.`,
            });
          }
        }
      }

      if (Boolean(data.TLS_CERT_PATH) !== Boolean(data.TLS_KEY_PATH)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [data.TLS_CERT_PATH ? 'TLS_KEY_PATH' : 'TLS_CERT_PATH'],
          message: 'TLS_CERT_PATH y TLS_KEY_PATH deben definirse juntos.',
        });
      }
    });

  const result = schema.safeParse({
    ...rawEnv,
    NODE_ENV: nodeEnv,
    DATABASE_URL: primaryDatabaseUrl,
    DATABASE_URL_UNPOOLED: unpooledDatabaseUrl,
    CLIENT_PUBLIC_URL: clientPublicUrlInput,
    API_PUBLIC_URL: apiPublicUrlInput,
    ADMIN_SESSION_SECRET: adminSessionSecretInput,
    BOOKING_SESSION_SECRET: bookingSessionSecretInput,
  });

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Variables de entorno inválidas: ${details}`);
  }

  const parsed = result.data;
  const resolvedDatabaseSsl =
    isNeon || shouldEnableSslByUrl(primaryDatabaseUrl) ? true : parsed.DATABASE_SSL;
  const normalizedClientUrl = parsed.CLIENT_PUBLIC_URL.replace(/\/+$/, '');
  const normalizedApiUrl = parsed.API_PUBLIC_URL.replace(/\/+$/, '');
  const corsOrigins = parsed.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (isVercel) {
    for (const candidate of [normalizedClientUrl, vercelPreviewOrigin, vercelProdOrigin]) {
      if (candidate) {
        corsOrigins.push(candidate);
      }
    }
  }

  const deduplicatedCorsOrigins = Array.from(new Set(corsOrigins));
  const allowedHostsSet = new Set();
  for (const candidate of [
    normalizedClientUrl,
    normalizedApiUrl,
    ...deduplicatedCorsOrigins,
    rawEnv.VERCEL_URL,
    rawEnv.VERCEL_PROJECT_PRODUCTION_URL,
  ]) {
    collectHostsFromCandidate(candidate, allowedHostsSet);
  }

  if (isProd) {
    const missingOrShared = [];
    if (!hasDedicatedAdminSessionSecret) missingOrShared.push('ADMIN_SESSION_SECRET');
    if (!hasDedicatedBookingSessionSecret) missingOrShared.push('BOOKING_SESSION_SECRET');
    if (!parsed.WHATSAPP_APP_SECRET) missingOrShared.push('WHATSAPP_APP_SECRET');
    if (!hasCustomWhatsappVerifyToken) missingOrShared.push('WHATSAPP_VERIFY_TOKEN');
    if (!hasCustomCronSecret) missingOrShared.push('CRON_SECRET');
    if (missingOrShared.length > 0 && parsed.LOG_LEVEL !== 'silent') {
      console.warn(
        `[brisas-env] Advertencia de seguridad en producción: configura secretos dedicados para ${missingOrShared.join(', ')}.`
      );
    }
  }

  return {
    ...parsed,
    DATABASE_SSL: resolvedDatabaseSsl,
    IS_NEON: isNeon,
    IS_VERCEL: isVercel,
    HAS_DEDICATED_ADMIN_SESSION_SECRET: hasDedicatedAdminSessionSecret,
    HAS_DEDICATED_BOOKING_SESSION_SECRET: hasDedicatedBookingSessionSecret,
    HAS_CUSTOM_CRON_SECRET: hasCustomCronSecret,
    HAS_CUSTOM_WHATSAPP_VERIFY_TOKEN: hasCustomWhatsappVerifyToken,
    CLIENT_PUBLIC_URL: normalizedClientUrl,
    API_PUBLIC_URL: normalizedApiUrl,
    FLOW_API_URL: parsed.FLOW_API_URL.replace(/\/+$/, ''),
    CORS_ORIGINS_LIST: deduplicatedCorsOrigins,
    ALLOWED_HOSTS_LIST: Array.from(allowedHostsSet),
    SEED_ADMIN_EMAILS_LIST: parsed.SEED_ADMIN_EMAILS.split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  };
}

export const env = parseEnv(process.env);
