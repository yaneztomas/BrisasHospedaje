import { env } from '../config/env.js';
import { query as defaultQuery } from '../db/pool.js';
import {
  extractAdminSessionToken,
  getPasswordVersion,
  safeEqualText,
  verifyAdminSessionToken,
} from '../lib/adminAuth.js';
import { forbidden, unauthorized } from '../lib/errors.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Formats an admin_users row for API responses without exposing password_hash.
 */
export function formatAdminUser(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name ?? null,
    pictureUrl: row.picture_url ?? null,
    role: row.role,
    isActive: Boolean(row.is_active),
    phone: row.phone ?? null,
    jobTitle: row.job_title ?? null,
    notes: row.notes ?? null,
    lastLoginAt: row.last_login_at ?? null,
    passwordUpdatedAt: row.password_updated_at ?? null,
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null,
  };
}

/**
 * Creates middleware verifying the signed bq_admin_session cookie and password version.
 */
export function createRequireAdmin({ dbQuery = defaultQuery, config = env } = {}) {
  const secret = config.ADMIN_SESSION_SECRET || env.ADMIN_SESSION_SECRET;

  return async (req, _res, next) => {
    try {
      const token = extractAdminSessionToken(req);
      const payload = verifyAdminSessionToken(token, secret);
      if (!payload || !UUID_RE.test(payload.sub)) {
        return next(unauthorized('Debes iniciar sesión en el portal de administración.'));
      }

      const { rows } = await dbQuery(
        `
        SELECT id, email, full_name, picture_url, role, is_active,
               phone, job_title, notes, password_updated_at, session_version,
               last_login_at, created_at, updated_at
        FROM admin_users
        WHERE id = $1
        `,
        [payload.sub]
      );

      if (rows.length === 0) {
        return next(unauthorized('Sesión de administrador inválida.'));
      }

      const row = rows[0];
      if (row.is_active !== true) {
        return next(unauthorized('Tu cuenta de administrador ha sido desactivada.'));
      }

      const currentPv = getPasswordVersion(row.password_updated_at);
      if (!safeEqualText(String(payload.pv || ''), currentPv)) {
        return next(unauthorized('Tu sesión expiró por un cambio de contraseña. Inicia sesión nuevamente.'));
      }

      const currentSv = Number(row.session_version ?? 1);
      if (Number(payload.sv ?? 1) !== currentSv) {
        return next(unauthorized('Tu sesión fue cerrada o revocada. Inicia sesión nuevamente.'));
      }

      req.admin = formatAdminUser(row);
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export const requireAdmin = createRequireAdmin();

/**
 * Restricts an admin endpoint exclusively to accounts with role === 'owner'.
 */
export function requireOwner(req, _res, next) {
  if (req.admin?.role !== 'owner') {
    return next(forbidden('Esta acción está reservada exclusivamente para propietarios.'));
  }
  return next();
}
