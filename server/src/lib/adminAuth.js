import crypto from 'node:crypto';
import { env } from '../config/env.js';
import {
  appendSetCookieHeader,
  parseCookieHeader,
  shouldUseSecureCookie,
} from './bookingCookie.js';

export const ADMIN_SESSION_COOKIE = 'bq_admin_session';

const SCRYPT_KEY_BYTES = 64;
const SCRYPT_SALT_BYTES = 16;
const HEX_RE = /^[0-9a-f]+$/i;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

/**
 * Computes a deterministic password version string for session invalidation.
 */
export function getPasswordVersion(passwordUpdatedAt) {
  if (!passwordUpdatedAt) {
    return 'init';
  }
  const date = passwordUpdatedAt instanceof Date ? passwordUpdatedAt : new Date(passwordUpdatedAt);
  return Number.isNaN(date.getTime()) ? 'init' : date.toISOString();
}

/**
 * Compares two strings in constant time when lengths match.
 */
export function safeEqualText(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Hashes an admin password using scrypt with a 16-byte random salt and 64-byte key.
 */
export function hashAdminPassword(password) {
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('La contraseña no puede estar vacía.');
  }
  const saltHex = crypto.randomBytes(SCRYPT_SALT_BYTES).toString('hex');
  const derivedHex = crypto.scryptSync(password, saltHex, SCRYPT_KEY_BYTES).toString('hex');
  return `scrypt$${saltHex}$${derivedHex}`;
}

/**
 * Verifies a plaintext password against a stored scrypt$<salt>$<hash> digest.
 */
export function verifyAdminPassword(password, storedHash) {
  if (typeof password !== 'string' || password.length === 0 || typeof storedHash !== 'string') {
    return false;
  }

  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }

  const [, saltHex, hashHex] = parts;
  if (
    saltHex.length !== SCRYPT_SALT_BYTES * 2 ||
    hashHex.length !== SCRYPT_KEY_BYTES * 2 ||
    !HEX_RE.test(saltHex) ||
    !HEX_RE.test(hashHex)
  ) {
    return false;
  }

  const derived = crypto.scryptSync(password, saltHex, SCRYPT_KEY_BYTES);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expected);
}

/**
 * Signs an HMAC-SHA256 admin session token (`base64url(payload).base64url(sig)`).
 */
export function signAdminSessionToken(
  { sub, email, role, pv = 'init', sv = 1 },
  secret = env.ADMIN_SESSION_SECRET,
  ttlHours = env.ADMIN_SESSION_HOURS
) {
  if (!sub || !email || !role || !secret) {
    throw new Error('Datos insuficientes para firmar la sesión de administrador.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const resolvedHours =
    ttlHours === undefined || ttlHours === null ? 12 : Number(ttlHours);
  const exp = nowSec + Math.trunc(resolvedHours * 3600);
  const resolvedSv = Number.isInteger(Number(sv)) && Number(sv) > 0 ? Math.trunc(Number(sv)) : 1;

  const payload = {
    sub: String(sub),
    email: String(email).trim().toLowerCase(),
    role: String(role),
    pv: String(pv || 'init'),
    sv: resolvedSv,
    iat: nowSec,
    exp,
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', String(secret))
    .update(encodedPayload, 'utf8')
    .digest('base64url');

  return `${encodedPayload}.${signature}`;
}

/**
 * Verifies an HMAC-SHA256 admin session token and checks expiration.
 */
export function verifyAdminSessionToken(token, secret = env.ADMIN_SESSION_SECRET) {
  if (typeof token !== 'string' || !token || !secret) {
    return null;
  }

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf('.')) {
    return null;
  }

  const encodedPayload = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (
    !encodedPayload ||
    !providedSig ||
    !BASE64URL_RE.test(encodedPayload) ||
    !BASE64URL_RE.test(providedSig)
  ) {
    return null;
  }

  const expectedSig = crypto
    .createHmac('sha256', String(secret))
    .update(encodedPayload, 'utf8')
    .digest('base64url');

  if (!safeEqualText(providedSig, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.sub !== 'string' ||
      !parsed.sub ||
      typeof parsed.email !== 'string' ||
      !parsed.email ||
      typeof parsed.role !== 'string' ||
      !parsed.role ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.exp <= nowSec) {
      return null;
    }

    parsed.sv = Number.isInteger(Number(parsed.sv)) && Number(parsed.sv) > 0
      ? Math.trunc(Number(parsed.sv))
      : 1;

    return parsed;
  } catch {
    return null;
  }
}

/**
 * Extracts the admin session token from cookies on the request.
 */
export function extractAdminSessionToken(req) {
  const rawCookie =
    typeof req?.cookies?.[ADMIN_SESSION_COOKIE] === 'string'
      ? req.cookies[ADMIN_SESSION_COOKIE]
      : parseCookieHeader(req?.headers?.cookie)[ADMIN_SESSION_COOKIE];

  if (typeof rawCookie !== 'string') {
    return '';
  }
  return rawCookie.trim();
}

/**
 * Writes the HttpOnly, SameSite=Strict admin session cookie scoped to /api/admin.
 */
export function setAdminSessionCookie(req, res, token, config = env) {
  if (!token) {
    return;
  }
  const ttlHours = Math.max(1, Number(config.ADMIN_SESSION_HOURS ?? env.ADMIN_SESSION_HOURS) || 12);
  const maxAge = Math.trunc(ttlHours * 3600);
  const parts = [
    `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/api/admin',
    `Max-Age=${maxAge}`,
    'HttpOnly',
    'SameSite=Strict',
  ];

  if (shouldUseSecureCookie(req, config)) {
    parts.push('Secure');
  }

  appendSetCookieHeader(res, parts.join('; '));
}

/**
 * Clears the admin session cookie immediately.
 */
export function clearAdminSessionCookie(req, res, config = env) {
  const parts = [
    `${ADMIN_SESSION_COOKIE}=`,
    'Path=/api/admin',
    'Max-Age=0',
    'HttpOnly',
    'SameSite=Strict',
  ];

  if (shouldUseSecureCookie(req, config)) {
    parts.push('Secure');
  }

  appendSetCookieHeader(res, parts.join('; '));
}
