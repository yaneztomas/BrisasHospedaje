import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { isSecureRequest } from '../middleware/enforceHttps.js';
import { safeEqualHex } from './tokens.js';

export const BOOKING_SESSION_COOKIE = 'brisas_booking_session';

export function createSignedBookingSessionToken(
  code,
  accessTokenHash,
  secret = env.BOOKING_SESSION_SECRET || env.FLOW_SECRET_KEY
) {
  if (!code || !accessTokenHash || !secret) {
    return '';
  }
  const normalizedCode = String(code).trim().toUpperCase();
  const mac = crypto
    .createHmac('sha256', String(secret))
    .update(`booking-session:v1:${normalizedCode}:${String(accessTokenHash)}`, 'utf8')
    .digest('hex');
  return `s.${mac}`;
}

export function verifySignedBookingSessionToken(
  code,
  accessTokenHash,
  candidateToken,
  secret = env.BOOKING_SESSION_SECRET || env.FLOW_SECRET_KEY
) {
  if (
    typeof candidateToken !== 'string' ||
    !candidateToken.startsWith('s.') ||
    !code ||
    !accessTokenHash ||
    !secret
  ) {
    return false;
  }
  const expected = createSignedBookingSessionToken(code, accessTokenHash, secret);
  return safeEqualHex(expected.slice(2), candidateToken.slice(2));
}

export function parseCookieHeader(cookieHeader) {
  const cookies = Object.create(null);
  if (typeof cookieHeader !== 'string' || !cookieHeader.trim()) {
    return cookies;
  }

  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const rawKey = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!rawKey) continue;
    try {
      cookies[rawKey] = decodeURIComponent(rawValue);
    } catch {
      cookies[rawKey] = rawValue;
    }
  }

  return cookies;
}

export function encodeBookingCookieValue(code, rawToken) {
  const normalizedCode = String(code || '').trim().toUpperCase();
  const normalizedToken = String(rawToken || '').trim();
  return `${encodeURIComponent(normalizedCode)}.${encodeURIComponent(normalizedToken)}`;
}

export function extractBookingTokenFromCookie(req, expectedCode) {
  const expected = String(expectedCode || '').trim().toUpperCase();
  if (!expected) {
    return '';
  }

  const rawCookie =
    typeof req?.cookies?.[BOOKING_SESSION_COOKIE] === 'string'
      ? req.cookies[BOOKING_SESSION_COOKIE]
      : parseCookieHeader(req?.headers?.cookie)[BOOKING_SESSION_COOKIE];

  if (typeof rawCookie !== 'string' || !rawCookie.includes('.')) {
    return '';
  }

  const dotIdx = rawCookie.indexOf('.');
  const encodedCode = rawCookie.slice(0, dotIdx);
  const encodedToken = rawCookie.slice(dotIdx + 1);
  if (!encodedCode || !encodedToken) {
    return '';
  }

  try {
    const cookieCode = decodeURIComponent(encodedCode).trim().toUpperCase();
    const token = decodeURIComponent(encodedToken).trim();
    if (!cookieCode || !token || cookieCode !== expected) {
      return '';
    }
    return token;
  } catch {
    return '';
  }
}

export function shouldUseSecureCookie(req, config = env) {
  return Boolean(config.FORCE_HTTPS || config.NODE_ENV === 'production' || isSecureRequest(req));
}

export function appendSetCookieHeader(res, cookieString) {
  if (typeof res.append === 'function') {
    res.append('Set-Cookie', cookieString);
    return;
  }
  const existing = typeof res.getHeader === 'function' ? res.getHeader('Set-Cookie') : undefined;
  if (!existing) {
    res.setHeader('Set-Cookie', cookieString);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieString]);
  } else {
    res.setHeader('Set-Cookie', [existing, cookieString]);
  }
}

export function setBookingSessionCookie(
  req,
  res,
  { code, accessToken, accessTokenHash, maxAgeSeconds = 2_592_000 },
  config = env
) {
  const cookieToken =
    accessToken ||
    createSignedBookingSessionToken(
      code,
      accessTokenHash,
      config.BOOKING_SESSION_SECRET ||
        config.FLOW_SECRET_KEY ||
        env.BOOKING_SESSION_SECRET ||
        env.FLOW_SECRET_KEY
    );
  if (!code || !cookieToken) {
    return;
  }

  const value = encodeBookingCookieValue(code, cookieToken);
  const maxAge = Math.max(60, Math.trunc(Number(maxAgeSeconds) || 2_592_000));
  const parts = [
    `${BOOKING_SESSION_COOKIE}=${value}`,
    'Path=/api/bookings',
    `Max-Age=${maxAge}`,
    'HttpOnly',
    'SameSite=Lax',
  ];

  if (shouldUseSecureCookie(req, config)) {
    parts.push('Secure');
  }

  appendSetCookieHeader(res, parts.join('; '));
}

export function clearBookingSessionCookie(req, res, config = env) {
  const parts = [
    `${BOOKING_SESSION_COOKIE}=`,
    'Path=/api/bookings',
    'Max-Age=0',
    'HttpOnly',
    'SameSite=Lax',
  ];

  if (shouldUseSecureCookie(req, config)) {
    parts.push('Secure');
  }

  appendSetCookieHeader(res, parts.join('; '));
}
