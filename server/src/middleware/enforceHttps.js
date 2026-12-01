import { env } from '../config/env.js';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '::ffff:127.0.0.1']);
const VALID_HOST_HEADER_RE = /^[a-z0-9.-]+(?::\d{1,5})?$/i;

export function isSecureRequest(req) {
  if (req?.secure || req?.socket?.encrypted) {
    return true;
  }

  const forwardedProto = req?.headers?.['x-forwarded-proto'];
  if (typeof forwardedProto === 'string') {
    const firstProto = forwardedProto.split(',')[0].trim().toLowerCase();
    if (firstProto === 'https') {
      return true;
    }
  }

  return false;
}

function isLoopbackHealthcheck(req) {
  const pathname = String(req?.path || req?.originalUrl || req?.url || '').split('?')[0];
  if (pathname !== '/api/health') {
    return false;
  }

  const rawHost = String(req?.headers?.host || '').trim().toLowerCase();
  const hostname = rawHost.replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  const remoteIp = String(req?.ip || req?.socket?.remoteAddress || '').trim().toLowerCase();

  return LOOPBACK_HOSTS.has(hostname) || LOOPBACK_HOSTS.has(remoteIp);
}

export function createEnforceHttpsMiddleware(config = env) {
  return function enforceHttps(req, res, next) {
    if (!config.FORCE_HTTPS || isSecureRequest(req) || isLoopbackHealthcheck(req)) {
      return next();
    }

    const method = String(req.method || 'GET').toUpperCase();
    const rawHost = String(req.headers?.host || '').trim();
    const safeHost = rawHost.replace(/[\r\n]/g, '');

    if (safeHost) {
      if (!VALID_HOST_HEADER_RE.test(safeHost)) {
        return res.status(400).json({
          error: {
            code: 'INVALID_HOST',
            message: 'Encabezado Host inválido.',
            requestId: req.id || null,
          },
        });
      }

      const allowedHosts = Array.isArray(config.ALLOWED_HOSTS_LIST)
        ? config.ALLOWED_HOSTS_LIST
        : [];
      if (allowedHosts.length > 0) {
        const lowerHost = safeHost.toLowerCase();
        const hostnameOnly = lowerHost.split(':')[0];
        if (!allowedHosts.includes(lowerHost) && !allowedHosts.includes(hostnameOnly)) {
          return res.status(400).json({
            error: {
              code: 'INVALID_HOST',
              message: 'Encabezado Host no permitido.',
              requestId: req.id || null,
            },
          });
        }
      }
    }

    if ((method === 'GET' || method === 'HEAD') && safeHost) {
      const targetUrl = `https://${safeHost}${req.originalUrl || req.url || '/'}`;
      return res.redirect(308, targetUrl);
    }

    return res.status(426).json({
      error: {
        code: 'HTTPS_REQUIRED',
        message: 'Esta operación requiere una conexión segura HTTPS/TLS.',
        requestId: req.id || null,
      },
    });
  };
}
