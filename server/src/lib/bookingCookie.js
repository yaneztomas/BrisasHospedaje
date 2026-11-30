import { env } from '../config/env.js';
import { isSecureRequest } from '../middleware/enforceHttps.js';

export const BOOKING_SESSION_COOKIE = 'brisas_booking_session';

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

function shouldUseSecureCookie(req, config = env) {
  return Boolean(config.FORCE_HTTPS || config.NODE_ENV === 'production' || isSecureRequest(req));
}

function appendSetCookieHeader(res, cookieString) {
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
  { code, accessToken, maxAgeSeconds = 2_592_000 },
  config = env
) {
  if (!code || !accessToken) {
    return;
  }

  const value = encodeBookingCookieValue(code, accessToken);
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
