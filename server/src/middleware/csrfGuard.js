import { forbidden } from '../lib/errors.js';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function hasNonEmptyBody(req) {
  const contentLength = Number(req?.headers?.['content-length']);
  if (Number.isFinite(contentLength) && contentLength > 0) {
    return true;
  }

  const transferEncoding = req?.headers?.['transfer-encoding'];
  if (typeof transferEncoding === 'string' && transferEncoding.trim().length > 0) {
    return true;
  }

  const body = req?.body;
  if (body === undefined || body === null) {
    return false;
  }
  if (typeof body === 'string' || Buffer.isBuffer(body)) {
    return body.length > 0;
  }
  if (Array.isArray(body)) {
    return body.length > 0;
  }
  if (typeof body === 'object') {
    return Object.keys(body).length > 0;
  }
  return Boolean(body);
}

/**
 * Enforces X-Requested-With: fetch and application/json Content-Type on mutating requests.
 */
export function csrfGuard(req, _res, next) {
  const method = String(req?.method || 'GET').toUpperCase();
  if (!MUTATING_METHODS.has(method)) {
    return next();
  }

  const rawRequestedWith = req?.headers?.['x-requested-with'];
  const requestedWith = Array.isArray(rawRequestedWith)
    ? String(rawRequestedWith[0] || '')
    : String(rawRequestedWith || '');

  if (requestedWith.trim().toLowerCase() !== 'fetch') {
    return next(
      forbidden('Solicitud bloqueada por protección CSRF (encabezado X-Requested-With requerido).')
    );
  }

  if (hasNonEmptyBody(req)) {
    const rawContentType = req?.headers?.['content-type'];
    const contentType = Array.isArray(rawContentType)
      ? String(rawContentType[0] || '')
      : String(rawContentType || '');

    if (!contentType.toLowerCase().includes('application/json')) {
      return next(
        forbidden('Solicitud bloqueada por protección CSRF (Content-Type application/json requerido).')
      );
    }
  }

  return next();
}
