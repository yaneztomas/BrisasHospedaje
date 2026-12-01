import { env } from '../../config/env.js';
import { query as defaultQuery } from '../../db/pool.js';
import { withTransaction } from '../../db/tx.js';
import {
  getPasswordVersion,
  hashAdminPassword,
  signAdminSessionToken,
  verifyAdminPassword,
} from '../../lib/adminAuth.js';
import { createSignedBookingSessionToken } from '../../lib/bookingCookie.js';
import { todayInSantiago } from '../../lib/dates.js';
import { conflict, notFound, unauthorized, unprocessable } from '../../lib/errors.js';
import { randomToken, sha256 } from '../../lib/tokens.js';
import { formatAdminUser } from '../../middleware/requireAdmin.js';
import { findBookingWithRelationsById } from '../bookings/bookings.repository.js';
import * as defaultEmailService from '../emails/email.service.js';
import { renderEmailTemplate } from '../emails/email.service.js';
import { getBusinessSettings } from '../settings/settings.repository.js';
import { canTransitionBookingStatus, getAllowedNextStatuses } from './bookingStatus.js';

const ADMIN_SAFE_COLUMNS = `
  id, email, full_name, picture_url, role, is_active,
  phone, job_title, notes, password_updated_at, session_version,
  last_login_at, created_at, updated_at
`;

const DUMMY_PASSWORD_HASH = hashAdminPassword('BrisasTimingPad#2026!');

function escapeLike(value) {
  return String(value || '').replace(/[\\%_]/g, '\\$&');
}

function createFilterBuilder() {
  const conditions = [];
  const params = [];
  return {
    push(value, buildCondition) {
      params.push(value);
      conditions.push(buildCondition(`$${params.length}`));
    },
    build() {
      return {
        whereSql: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
        params,
      };
    },
  };
}

function buildUpdateAssignments(payload, fieldMap, initialParams = []) {
  const assignments = [];
  const params = [...initialParams];
  for (const [key, spec] of Object.entries(fieldMap)) {
    if (payload[key] !== undefined) {
      const column = typeof spec === 'string' ? spec : spec.column;
      const cast = typeof spec === 'string' ? '' : spec.cast || '';
      params.push(payload[key]);
      assignments.push(`${column} = $${params.length}${cast}`);
    }
  }
  return { assignments, params };
}

function buildBookingFilter({ status, source, accommodationId, from, to, q, attention }) {
  const fb = createFilterBuilder();

  if (status) {
    fb.push(status, (p) => `b.status = ${p}::booking_status`);
  }
  if (source) {
    fb.push(source, (p) => `b.source = ${p}::booking_source`);
  }
  if (accommodationId) {
    fb.push(accommodationId, (p) => `b.accommodation_id = ${p}::uuid`);
  }
  if (from) {
    fb.push(from, (p) => `b.check_in >= ${p}::date`);
  }
  if (to) {
    fb.push(to, (p) => `b.check_in <= ${p}::date`);
  }
  if (attention !== undefined) {
    fb.push(Boolean(attention), (p) => `b.requires_attention = ${p}`);
  }
  if (q) {
    fb.push(
      `%${escapeLike(q)}%`,
      (p) =>
        `(b.code ILIKE ${p} ESCAPE '\\' OR b.contact_name ILIKE ${p} ESCAPE '\\' OR b.contact_email::text ILIKE ${p} ESCAPE '\\' OR b.contact_phone ILIKE ${p} ESCAPE '\\' OR COALESCE(b.contact_rut, '') ILIKE ${p} ESCAPE '\\' OR a.name ILIKE ${p} ESCAPE '\\')`
    );
  }

  return fb.build();
}

function buildPaymentFilter({ provider, status, from, to, q }) {
  const fb = createFilterBuilder();

  if (provider) {
    fb.push(provider, (p) => `p.provider = ${p}::payment_provider`);
  }
  if (status) {
    fb.push(status, (p) => `p.status = ${p}::payment_status`);
  }
  if (from) {
    fb.push(
      from,
      (p) => `COALESCE(p.paid_at, p.created_at) >= (${p}::date AT TIME ZONE 'America/Santiago')`
    );
  }
  if (to) {
    fb.push(
      to,
      (p) =>
        `COALESCE(p.paid_at, p.created_at) < ((${p}::date + 1) AT TIME ZONE 'America/Santiago')`
    );
  }
  if (q) {
    fb.push(
      `%${escapeLike(q)}%`,
      (p) =>
        `(b.code ILIKE ${p} ESCAPE '\\' OR b.contact_name ILIKE ${p} ESCAPE '\\' OR b.contact_email::text ILIKE ${p} ESCAPE '\\' OR COALESCE(p.commerce_order, '') ILIKE ${p} ESCAPE '\\' OR COALESCE(p.reference, '') ILIKE ${p} ESCAPE '\\' OR COALESCE(p.method_detail, '') ILIKE ${p} ESCAPE '\\' OR COALESCE(p.flow_order::text, '') ILIKE ${p} ESCAPE '\\')`
    );
  }

  return fb.build();
}

function buildEmailFilter({ status, template, bookingId, q }, { includeStatus = true } = {}) {
  const fb = createFilterBuilder();

  if (includeStatus && status) {
    fb.push(status, (p) => `el.status = ${p}::email_status`);
  }
  if (template) {
    fb.push(template, (p) => `el.template = ${p}`);
  }
  if (bookingId) {
    fb.push(bookingId, (p) => `el.booking_id = ${p}::uuid`);
  }
  if (q) {
    fb.push(
      `%${escapeLike(q)}%`,
      (p) =>
        `(el.to_email::text ILIKE ${p} ESCAPE '\\' OR el.subject ILIKE ${p} ESCAPE '\\' OR el.template ILIKE ${p} ESCAPE '\\' OR COALESCE(b.code, '') ILIKE ${p} ESCAPE '\\' OR COALESCE(el.error, '') ILIKE ${p} ESCAPE '\\')`
    );
  }

  return fb.build();
}

function formatBookingSummaryRow(row) {
  const totalAmount = Number(row.total_amount);
  const amountPaid = Number(row.amount_paid);
  return {
    id: row.id,
    code: row.code,
    status: row.status,
    source: row.source,
    paymentMode: row.payment_mode,
    accommodationId: row.accommodation_id,
    accommodationSlug: row.accommodation_slug,
    accommodationName: row.accommodation_name,
    locationName: row.location_name,
    accommodation: {
      id: row.accommodation_id,
      slug: row.accommodation_slug,
      name: row.accommodation_name,
      locationName: row.location_name,
    },
    checkIn: row.check_in,
    checkOut: row.check_out,
    nights: Number(row.nights),
    guests: Number(row.guests),
    customer: {
      fullName: row.contact_name,
      email: row.contact_email,
      phone: row.contact_phone,
      rut: row.contact_rut ?? null,
    },
    totals: {
      lodgingTotal: Number(row.lodging_total),
      extrasTotal: Number(row.extras_total),
      discountTotal: Number(row.discount_total),
      total: totalAmount,
      amountDueNow: Number(row.amount_due_now),
      amountPaid,
      balanceDue: Math.max(0, totalAmount - amountPaid),
      currency: row.currency,
    },
    requiresAttention: Boolean(row.requires_attention),
    attentionReason: row.attention_reason ?? null,
    expiresAt: row.expires_at ?? null,
    confirmedAt: row.confirmed_at ?? null,
    cancelledAt: row.cancelled_at ?? null,
    completedAt: row.completed_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function formatBookingEventRow(ev) {
  const data = ev.data || {};
  const labelByType = {
    created: 'Reserva creada',
    status_changed:
      ev.to_status ? `Estado actualizado a ${ev.to_status}` : 'Estado actualizado',
    payment_confirmed: 'Pago confirmado',
    manual_payment_recorded: 'Pago manual registrado',
    payment_voided: 'Pago manual anulado',
    payment_refunded: 'Pago reembolsado',
    payment_rejected: 'Pago rechazado',
    payment_cancelled: 'Pago cancelado',
    attention_flagged: 'Reserva marcada para atención',
    notes_updated: 'Notas / alerta actualizadas',
    email_resent: 'Correo reenviado desde administración',
    email_sent: 'Correo enviado desde administración',
    payment_retry_failed: 'Error al iniciar reintento en Flow',
    booking_expired: 'Reserva expirada por vencimiento',
    booking_completed: 'Estadía completada',
  };

  const actorFallback =
    ev.actor_type === 'flow'
      ? 'Flow Webhook'
      : ev.actor_type === 'customer'
        ? 'Cliente'
        : ev.actor_type === 'admin'
          ? 'Administración'
          : 'Sistema';

  return {
    id: Number(ev.id),
    eventType: ev.event_type,
    type: ev.event_type,
    label: labelByType[ev.event_type] || ev.event_type,
    description:
      data.description ||
      data.attentionReason ||
      (data.amount ? `Monto: $${Number(data.amount).toLocaleString('es-CL')} CLP` : null),
    reason: data.reason ?? null,
    fromStatus: ev.from_status ?? null,
    toStatus: ev.to_status ?? null,
    actorType: ev.actor_type,
    actorName: ev.admin_name ?? actorFallback,
    actorEmail: ev.admin_email ?? null,
    adminUserId: ev.admin_user_id ?? null,
    adminName: ev.admin_name ?? null,
    adminEmail: ev.admin_email ?? null,
    data,
    createdAt: ev.created_at,
  };
}

function formatPaymentRow(row) {
  return {
    id: row.id,
    bookingId: row.booking_id,
    ...(row.booking_code !== undefined ? { bookingCode: row.booking_code } : {}),
    ...(row.booking_status !== undefined ? { bookingStatus: row.booking_status } : {}),
    ...(row.customer_name !== undefined ? { customerName: row.customer_name } : {}),
    ...(row.customer_email !== undefined ? { customerEmail: row.customer_email } : {}),
    ...(row.accommodation_name !== undefined ? { accommodationName: row.accommodation_name } : {}),
    ...(row.check_in !== undefined ? { checkIn: row.check_in } : {}),
    ...(row.check_out !== undefined ? { checkOut: row.check_out } : {}),
    provider: row.provider,
    status: row.status,
    amount: Number(row.amount),
    currency: row.currency,
    commerceOrder: row.commerce_order ?? null,
    flowToken: row.flow_token ?? null,
    flowOrder: row.flow_order !== null && row.flow_order !== undefined ? Number(row.flow_order) : null,
    flowStatus: row.flow_status !== null && row.flow_status !== undefined ? Number(row.flow_status) : null,
    paymentUrl: row.payment_url ?? null,
    methodDetail: row.method_detail ?? null,
    reference: row.reference ?? null,
    notes: row.notes ?? null,
    paidAt: row.paid_at ?? null,
    registeredByAdminId: row.registered_by_admin_id ?? null,
    registeredByName: row.registered_by_name ?? null,
    registeredByEmail: row.registered_by_email ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? null,
  };
}

function formatEmailRow(row, { includeBodies = false } = {}) {
  return {
    id: row.id,
    bookingId: row.booking_id ?? null,
    bookingCode: row.booking_code ?? null,
    customerName: row.customer_name ?? null,
    template: row.template,
    toEmail: row.to_email,
    subject: row.subject,
    status: row.status,
    dedupeKey: row.dedupe_key ?? null,
    providerMessageId: row.provider_message_id ?? null,
    error: row.error ?? null,
    metadata: row.metadata || {},
    hasHtmlBody:
      row.has_html_body !== undefined ? Boolean(row.has_html_body) : Boolean(row.html_body),
    hasTextBody:
      row.has_text_body !== undefined ? Boolean(row.has_text_body) : Boolean(row.text_body),
    ...(includeBodies
      ? {
          htmlBody: row.html_body ?? null,
          textBody: row.text_body ?? null,
        }
      : {}),
    sentAt: row.sent_at ?? null,
    createdAt: row.created_at,
  };
}

function toEmailBookingPayload(relations) {
  const b = relations.booking;
  return {
    id: b.id,
    code: b.code,
    checkIn: b.check_in,
    checkOut: b.check_out,
    nights: Number(b.nights),
    guests: Number(b.guests),
    contactName: b.contact_name,
    contactEmail: b.contact_email,
    contactPhone: b.contact_phone,
    contactRut: b.contact_rut,
    customerNotes: b.customer_notes,
    paymentMode: b.payment_mode,
    amountPaid: Number(b.amount_paid),
    totalAmount: Number(b.total_amount),
    cancellationReason: b.cancellation_reason,
  };
}

function buildBookingTemplateData(relations, settings, { accessToken = null } = {}) {
  const emailBooking = toEmailBookingPayload(relations);
  const paidPayment = relations.payments.find((p) => p.status === 'paid') || null;
  return {
    ...emailBooking,
    customerName: emailBooking.contactName,
    accommodationName: relations.booking.accommodation_name,
    locationName: relations.booking.location_name,
    locationAddress: relations.booking.location_address,
    extras: relations.extras,
    balanceDue: Math.max(0, emailBooking.totalAmount - emailBooking.amountPaid),
    methodDetail: paidPayment?.methodDetail || 'Confirmación administrativa',
    commerceOrder: paidPayment?.commerceOrder || null,
    checkInTime: settings.checkInTime,
    checkOutTime: settings.checkOutTime,
    cancellationText: settings.cancellationText,
    conditions: settings.conditions,
    prohibitions: settings.prohibitions,
    accessToken,
  };
}

function normalizeStatusCounts(rows) {
  const counts = {
    pending_payment: 0,
    confirmed: 0,
    completed: 0,
    expired: 0,
    cancelled: 0,
  };
  for (const row of rows) {
    if (Object.hasOwn(counts, row.status)) {
      counts[row.status] = Number(row.count || 0);
    }
  }
  return counts;
}

async function recalculateBookingAmountPaid(bookingId, client) {
  const { rows } = await client.query(
    `
    SELECT COALESCE(SUM(amount), 0)::int AS total_paid
    FROM payments
    WHERE booking_id = $1 AND status = 'paid'::payment_status
    `,
    [bookingId]
  );
  const totalPaid = Number(rows[0]?.total_paid || 0);
  await client.query(`UPDATE bookings SET amount_paid = $2 WHERE id = $1`, [bookingId, totalPaid]);
  return totalPaid;
}

async function recordAdminBookingEvent(
  client,
  { bookingId, eventType, fromStatus, toStatus, adminUserId, data = {} }
) {
  await client.query(
    `
    INSERT INTO booking_events (
      booking_id, event_type, from_status, to_status, actor_type, admin_user_id, data
    )
    VALUES (
      $1, $2, $3::booking_status, $4::booking_status, 'admin', $5, $6::jsonb
    )
    `,
    [bookingId, eventType, fromStatus, toStatus, adminUserId, JSON.stringify(data)]
  );
}

/**
 * Creates the admin domain service with injectable DB, transaction, email, and config dependencies.
 */
export function createAdminService({
  dbQuery = defaultQuery,
  runTx = withTransaction,
  emailService = defaultEmailService,
  config = env,
} = {}) {
  const sessionSecret = config.ADMIN_SESSION_SECRET || env.ADMIN_SESSION_SECRET;
  const sessionHours = config.ADMIN_SESSION_HOURS ?? env.ADMIN_SESSION_HOURS;
  const bookingSessionSecret =
    config.BOOKING_SESSION_SECRET ||
    config.FLOW_SECRET_KEY ||
    env.BOOKING_SESSION_SECRET ||
    env.FLOW_SECRET_KEY;

  function signTokenForRow(row) {
    return signAdminSessionToken(
      {
        sub: row.id,
        email: row.email,
        role: row.role,
        pv: getPasswordVersion(row.password_updated_at),
        sv: Number(row.session_version ?? 1),
      },
      sessionSecret,
      sessionHours
    );
  }

  async function logoutAdmin(adminId) {
    await dbQuery(
      `
      UPDATE admin_users
      SET session_version = COALESCE(session_version, 1) + 1
      WHERE id = $1
      `,
      [adminId]
    );
    return { ok: true };
  }

  async function resolveBookingAccessToken(booking) {
    if (!booking?.id) {
      return null;
    }
    if (booking.access_token_hash && booking.code) {
      return createSignedBookingSessionToken(
        booking.code,
        booking.access_token_hash,
        bookingSessionSecret
      );
    }
    const rawToken = randomToken(32);
    const tokenHash = sha256(rawToken);
    await dbQuery('UPDATE bookings SET access_token_hash = $1 WHERE id = $2', [
      tokenHash,
      booking.id,
    ]);
    booking.access_token_hash = tokenHash;
    return rawToken;
  }

  function loadSettings(dbClient = null) {
    if (dbClient) {
      return getBusinessSettings(dbClient);
    }
    return dbQuery === defaultQuery
      ? getBusinessSettings()
      : getBusinessSettings({ query: dbQuery });
  }

  async function loadBookingDetail(bookingId, dbClient = null) {
    const executor = dbClient || { query: dbQuery };
    const { rows } = await executor.query(
      `
      SELECT
        b.*,
        a.slug AS accommodation_slug,
        a.name AS accommodation_name,
        a.type AS accommodation_type,
        l.id AS location_id,
        l.slug AS location_slug,
        l.name AS location_name,
        l.address AS location_address,
        (
          SELECT img.url
          FROM accommodation_images img
          WHERE img.accommodation_id = a.id
          ORDER BY img.is_cover DESC, img.sort_order ASC
          LIMIT 1
        ) AS cover_image
      FROM bookings b
      INNER JOIN accommodations a ON a.id = b.accommodation_id
      INNER JOIN locations l ON l.id = a.location_id
      WHERE b.id = $1
      `,
      [bookingId]
    );

    if (rows.length === 0) {
      throw notFound('Reserva no encontrada.');
    }

    const booking = rows[0];
    const [extrasRes, paymentsRes, eventsRes, emailsRes, settings] = await Promise.all([
      executor.query(
        `
        SELECT be.id, e.slug, be.name_snapshot AS name, be.pricing_unit,
               be.unit_price, be.quantity, be.subtotal
        FROM booking_extras be
        INNER JOIN extras e ON e.id = be.extra_id
        WHERE be.booking_id = $1
        ORDER BY e.sort_order ASC
        `,
        [bookingId]
      ),
      executor.query(
        `
        SELECT p.*, au.full_name AS registered_by_name, au.email AS registered_by_email
        FROM payments p
        LEFT JOIN admin_users au ON au.id = p.registered_by_admin_id
        WHERE p.booking_id = $1
        ORDER BY p.created_at DESC
        `,
        [bookingId]
      ),
      executor.query(
        `
        SELECT be.*, au.full_name AS admin_name, au.email AS admin_email
        FROM booking_events be
        LEFT JOIN admin_users au ON au.id = be.admin_user_id
        WHERE be.booking_id = $1
        ORDER BY be.created_at DESC, be.id DESC
        `,
        [bookingId]
      ),
      executor.query(
        `
        SELECT id, booking_id, template, to_email, subject, status, dedupe_key,
               provider_message_id, error, metadata,
               (html_body IS NOT NULL) AS has_html_body,
               (text_body IS NOT NULL) AS has_text_body,
               sent_at, created_at
        FROM email_logs
        WHERE booking_id = $1
        ORDER BY created_at DESC
        `,
        [bookingId]
      ),
      loadSettings(dbClient),
    ]);

    const totalAmount = Number(booking.total_amount);
    const amountPaid = Number(booking.amount_paid);

    return {
      id: booking.id,
      code: booking.code,
      status: booking.status,
      source: booking.source,
      paymentMode: booking.payment_mode,
      depositPercent: booking.deposit_percent !== null ? Number(booking.deposit_percent) : null,
      accommodation: {
        id: booking.accommodation_id,
        slug: booking.accommodation_slug,
        name: booking.accommodation_name,
        type: booking.accommodation_type,
        coverImage: booking.cover_image || null,
        locationId: booking.location_id,
        locationSlug: booking.location_slug,
        locationName: booking.location_name,
        locationAddress: booking.location_address,
      },
      checkIn: booking.check_in,
      checkOut: booking.check_out,
      nights: Number(booking.nights),
      guests: Number(booking.guests),
      customer: {
        id: booking.customer_id,
        fullName: booking.contact_name,
        email: booking.contact_email,
        phone: booking.contact_phone,
        rut: booking.contact_rut ?? null,
      },
      totals: {
        lodgingTotal: Number(booking.lodging_total),
        extrasTotal: Number(booking.extras_total),
        discountTotal: Number(booking.discount_total),
        total: totalAmount,
        amountDueNow: Number(booking.amount_due_now),
        amountPaid,
        balanceDue: Math.max(0, totalAmount - amountPaid),
        currency: booking.currency,
      },
      priceBreakdown: booking.price_breakdown || {},
      customerNotes: booking.customer_notes ?? null,
      adminNotes: booking.admin_notes ?? null,
      requiresAttention: Boolean(booking.requires_attention),
      attentionReason: booking.attention_reason ?? null,
      cancellationReason: booking.cancellation_reason ?? null,
      expiresAt: booking.expires_at ?? null,
      confirmedAt: booking.confirmed_at ?? null,
      cancelledAt: booking.cancelled_at ?? null,
      expiredAt: booking.expired_at ?? null,
      completedAt: booking.completed_at ?? null,
      createdAt: booking.created_at,
      updatedAt: booking.updated_at,
      allowedNextStatuses: getAllowedNextStatuses(booking.status),
      stayInfo: {
        checkInTime: settings.checkInTime,
        checkOutTime: settings.checkOutTime,
        address: booking.location_address || 'Av. Francia 0149, El Quisco, Valparaíso, Chile',
        locationName: booking.location_name,
        whatsapp: '56962505955',
      },
      extras: extrasRes.rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        name: r.name,
        pricingUnit: r.pricing_unit,
        unitPrice: Number(r.unit_price),
        quantity: Number(r.quantity),
        subtotal: Number(r.subtotal),
      })),
      payments: paymentsRes.rows.map((p) => formatPaymentRow(p)),
      events: eventsRes.rows.map(formatBookingEventRow),
      emails: emailsRes.rows.map((em) => formatEmailRow(em)),
    };
  }

  async function fetchEmailById(emailId) {
    const { rows } = await dbQuery(
      `
      SELECT el.*, b.code AS booking_code, b.contact_name AS customer_name
      FROM email_logs el
      LEFT JOIN bookings b ON b.id = el.booking_id
      WHERE el.id = $1
      `,
      [emailId]
    );
    if (rows.length === 0) {
      throw notFound('Registro de correo no encontrado.');
    }
    return formatEmailRow(rows[0], { includeBodies: true });
  }

  async function login({ email, password }) {
    const { rows } = await dbQuery(
      `
      SELECT ${ADMIN_SAFE_COLUMNS}, password_hash
      FROM admin_users
      WHERE email = $1
      `,
      [email]
    );

    const row = rows[0];
    if (!row || !row.password_hash) {
      verifyAdminPassword(password, DUMMY_PASSWORD_HASH);
      throw unauthorized('Credenciales inválidas o cuenta desactivada.');
    }

    const passwordValid = verifyAdminPassword(password, row.password_hash);
    if (!passwordValid || row.is_active !== true) {
      throw unauthorized('Credenciales inválidas o cuenta desactivada.');
    }

    const { rows: updatedRows } = await dbQuery(
      `
      UPDATE admin_users
      SET last_login_at = now()
      WHERE id = $1
      RETURNING ${ADMIN_SAFE_COLUMNS}
      `,
      [row.id]
    );

    const updated = updatedRows[0];
    const token = signTokenForRow(updated);
    return {
      user: formatAdminUser(updated),
      token,
    };
  }

  async function devLogin({ email } = {}) {
    if (!config.AUTH_DEV_BYPASS || config.NODE_ENV === 'production') {
      throw notFound('Ruta no disponible.');
    }

    const { rows } = email
      ? await dbQuery(
          `
          SELECT ${ADMIN_SAFE_COLUMNS}
          FROM admin_users
          WHERE email = $1 AND is_active = true
          LIMIT 1
          `,
          [email]
        )
      : await dbQuery(
          `
          SELECT ${ADMIN_SAFE_COLUMNS}
          FROM admin_users
          WHERE is_active = true
          ORDER BY (role = 'owner'::admin_role) DESC, created_at ASC
          LIMIT 1
          `
        );

    if (rows.length === 0) {
      throw unauthorized('No hay cuentas administrativas activas para acceso de desarrollo.');
    }

    const { rows: updatedRows } = await dbQuery(
      `
      UPDATE admin_users
      SET last_login_at = now()
      WHERE id = $1
      RETURNING ${ADMIN_SAFE_COLUMNS}
      `,
      [rows[0].id]
    );

    const updated = updatedRows[0];
    const token = signTokenForRow(updated);
    return {
      user: formatAdminUser(updated),
      token,
    };
  }

  async function getProfile(adminUser) {
    const [bookingsHandledRes, paymentsRegisteredRes, emailsSentRes] = await Promise.all([
      dbQuery(
        `
        SELECT COUNT(DISTINCT booking_id)::int AS count
        FROM booking_events
        WHERE admin_user_id = $1
        `,
        [adminUser.id]
      ),
      dbQuery(
        `
        SELECT COUNT(*)::int AS count
        FROM payments
        WHERE registered_by_admin_id = $1
        `,
        [adminUser.id]
      ),
      dbQuery(
        `
        SELECT COUNT(*)::int AS count
        FROM email_logs
        WHERE status = 'sent'::email_status
          AND metadata->>'adminUserId' = $1
        `,
        [adminUser.id]
      ),
    ]);

    return {
      user: adminUser,
      stats: {
        totalBookingsHandled: Number(bookingsHandledRes.rows[0]?.count || 0),
        totalManualPaymentsRegistered: Number(paymentsRegisteredRes.rows[0]?.count || 0),
        totalEmailsSent: Number(emailsSentRes.rows[0]?.count || 0),
      },
    };
  }

  async function updateProfile(adminId, payload) {
    const { assignments, params } = buildUpdateAssignments(
      payload,
      {
        fullName: 'full_name',
        phone: 'phone',
        jobTitle: 'job_title',
        pictureUrl: 'picture_url',
        notes: 'notes',
      },
      [adminId]
    );

    if (assignments.length === 0) {
      const { rows } = await dbQuery(
        `SELECT ${ADMIN_SAFE_COLUMNS} FROM admin_users WHERE id = $1`,
        [adminId]
      );
      if (rows.length === 0) throw notFound('Usuario administrador no encontrado.');
      return { user: formatAdminUser(rows[0]) };
    }

    const { rows } = await dbQuery(
      `
      UPDATE admin_users
      SET ${assignments.join(', ')}
      WHERE id = $1
      RETURNING ${ADMIN_SAFE_COLUMNS}
      `,
      params
    );

    if (rows.length === 0) {
      throw notFound('Usuario administrador no encontrado.');
    }

    return { user: formatAdminUser(rows[0]) };
  }

  async function changePassword(adminId, { currentPassword, newPassword }) {
    const { rows } = await dbQuery(
      `
      SELECT ${ADMIN_SAFE_COLUMNS}, password_hash
      FROM admin_users
      WHERE id = $1
      `,
      [adminId]
    );

    if (rows.length === 0) {
      throw notFound('Usuario administrador no encontrado.');
    }

    const userRow = rows[0];
    if (!userRow.password_hash || !verifyAdminPassword(currentPassword, userRow.password_hash)) {
      throw unauthorized('La contraseña actual es incorrecta.');
    }

    const nextHash = hashAdminPassword(newPassword);
    const { rows: updatedRows } = await dbQuery(
      `
      UPDATE admin_users
      SET password_hash = $2,
          password_updated_at = now()
      WHERE id = $1
      RETURNING ${ADMIN_SAFE_COLUMNS}
      `,
      [adminId, nextHash]
    );

    const updated = updatedRows[0];
    const token = signTokenForRow(updated);
    return {
      ok: true,
      user: formatAdminUser(updated),
      token,
    };
  }

  async function listTeam() {
    const { rows } = await dbQuery(
      `
      SELECT ${ADMIN_SAFE_COLUMNS}
      FROM admin_users
      ORDER BY (role = 'owner'::admin_role) DESC, is_active DESC, created_at ASC
      `
    );
    return {
      items: rows.map(formatAdminUser),
    };
  }

  async function createTeamMember({ email, fullName, role, phone, jobTitle, password }) {
    const passwordHash = hashAdminPassword(password);

    try {
      const { rows } = await dbQuery(
        `
        INSERT INTO admin_users (email, full_name, role, phone, job_title, password_hash, is_active)
        VALUES ($1, $2, $3::admin_role, $4, $5, $6, true)
        RETURNING ${ADMIN_SAFE_COLUMNS}
        `,
        [email, fullName ?? null, role, phone ?? null, jobTitle ?? null, passwordHash]
      );
      return { user: formatAdminUser(rows[0]) };
    } catch (err) {
      if (err.code === '23505') {
        throw conflict('EMAIL_ALREADY_EXISTS', 'Ya existe un integrante registrado con ese correo.');
      }
      throw err;
    }
  }

  async function updateTeamMember(actorAdminId, targetId, payload) {
    const updatedRow = await runTx(async (client) => {
      const { rows: ownerRows } = await client.query(
        `
        SELECT id
        FROM admin_users
        WHERE role = 'owner'::admin_role AND is_active = true
        FOR UPDATE
        `
      );

      const { rows: targetRows } = await client.query(
        `SELECT ${ADMIN_SAFE_COLUMNS} FROM admin_users WHERE id = $1 FOR UPDATE`,
        [targetId]
      );

      if (targetRows.length === 0) {
        throw notFound('Integrante del equipo no encontrado.');
      }

      const target = targetRows[0];

      if (target.id === actorAdminId) {
        if (payload.isActive === false) {
          throw conflict('CANNOT_DEACTIVATE_SELF', 'No puedes desactivar tu propia cuenta.');
        }
        if (payload.role !== undefined && payload.role !== 'owner') {
          throw conflict('CANNOT_DEMOTE_SELF', 'No puedes cambiar tu propio rol de propietario.');
        }
      }

      const nextRole = payload.role ?? target.role;
      const nextActive = payload.isActive ?? target.is_active;
      const wasActiveOwner = target.role === 'owner' && target.is_active === true;
      const remainsActiveOwner = nextRole === 'owner' && nextActive === true;

      if (wasActiveOwner && !remainsActiveOwner) {
        const remainingOwners = ownerRows.filter((row) => row.id !== target.id);
        if (remainingOwners.length === 0) {
          throw conflict(
            'LAST_ACTIVE_OWNER',
            'Debe permanecer al menos un propietario activo en el sistema.'
          );
        }
      }

      const { assignments, params } = buildUpdateAssignments(
        payload,
        {
          role: { column: 'role', cast: '::admin_role' },
          isActive: 'is_active',
          fullName: 'full_name',
          jobTitle: 'job_title',
          phone: 'phone',
        },
        [targetId]
      );

      if (assignments.length === 0) {
        return target;
      }

      const { rows: savedRows } = await client.query(
        `
        UPDATE admin_users
        SET ${assignments.join(', ')}
        WHERE id = $1
        RETURNING ${ADMIN_SAFE_COLUMNS}
        `,
        params
      );

      return savedRows[0];
    });

    return { user: formatAdminUser(updatedRow) };
  }

  async function getOverview() {
    const today = todayInSantiago();

    const [
      statusCountsRes,
      bookingSummaryRes,
      revenuePaidRes,
      emailsFailedRes,
      upcomingRes,
      attentionRes,
      accommodationsRes,
    ] = await Promise.all([
      dbQuery(
        `
        SELECT status::text AS status, COUNT(*)::int AS count
        FROM bookings
        GROUP BY status
        `
      ),
      dbQuery(
        `
        SELECT
          COALESCE(SUM(GREATEST(0, total_amount - amount_paid)) FILTER (
            WHERE status IN ('pending_payment', 'confirmed', 'completed')
          ), 0)::bigint AS pending_balance,
          COUNT(*) FILTER (WHERE requires_attention = true)::int AS attention_required
        FROM bookings
        `
      ),
      dbQuery(
        `
        SELECT COALESCE(SUM(amount), 0)::bigint AS revenue_paid
        FROM payments
        WHERE status = 'paid'::payment_status
        `
      ),
      dbQuery(
        `
        SELECT COUNT(*)::int AS emails_failed
        FROM email_logs
        WHERE status = 'failed'::email_status
        `
      ),
      dbQuery(
        `
        SELECT b.*, a.slug AS accommodation_slug, a.name AS accommodation_name, l.name AS location_name
        FROM bookings b
        INNER JOIN accommodations a ON a.id = b.accommodation_id
        INNER JOIN locations l ON l.id = a.location_id
        WHERE b.status IN ('confirmed', 'pending_payment')
          AND b.check_in >= $1::date
        ORDER BY b.check_in ASC, b.created_at ASC
        LIMIT 10
        `,
        [today]
      ),
      dbQuery(
        `
        SELECT b.*, a.slug AS accommodation_slug, a.name AS accommodation_name, l.name AS location_name
        FROM bookings b
        INNER JOIN accommodations a ON a.id = b.accommodation_id
        INNER JOIN locations l ON l.id = a.location_id
        WHERE b.requires_attention = true
        ORDER BY b.updated_at DESC
        LIMIT 10
        `
      ),
      dbQuery(
        `
        SELECT
          a.id,
          a.slug,
          a.name,
          a.type,
          a.capacity_min,
          a.capacity_max,
          a.base_price_per_night,
          l.name AS location_name,
          COUNT(b.id) FILTER (WHERE b.status IN ('confirmed', 'pending_payment'))::int AS active_bookings_count,
          COUNT(b.id) FILTER (WHERE b.status = 'confirmed' AND b.check_in >= $1::date)::int AS upcoming_bookings_count
        FROM accommodations a
        INNER JOIN locations l ON l.id = a.location_id
        LEFT JOIN bookings b ON b.accommodation_id = a.id
        WHERE a.is_active = true
        GROUP BY a.id, l.name
        ORDER BY a.sort_order ASC
        `,
        [today]
      ),
    ]);

    const statusCounts = normalizeStatusCounts(statusCountsRes.rows);
    const totalBookings =
      statusCounts.pending_payment +
      statusCounts.confirmed +
      statusCounts.completed +
      statusCounts.expired +
      statusCounts.cancelled;

    const kpis = {
      revenuePaid: Number(revenuePaidRes.rows[0]?.revenue_paid || 0),
      pendingBalance: Number(bookingSummaryRes.rows[0]?.pending_balance || 0),
      totalBookings,
      confirmedBookings: statusCounts.confirmed,
      pendingPayment: statusCounts.pending_payment,
      completedBookings: statusCounts.completed,
      expiredBookings: statusCounts.expired,
      cancelledBookings: statusCounts.cancelled,
      attentionRequired: Number(bookingSummaryRes.rows[0]?.attention_required || 0),
      emailsFailed: Number(emailsFailedRes.rows[0]?.emails_failed || 0),
    };

    return {
      kpis,
      statusCounts,
      upcomingCheckIns: upcomingRes.rows.map(formatBookingSummaryRow),
      attentionBookings: attentionRes.rows.map(formatBookingSummaryRow),
      accommodations: accommodationsRes.rows.map((acc) => ({
        id: acc.id,
        slug: acc.slug,
        name: acc.name,
        type: acc.type,
        capacityMin: Number(acc.capacity_min),
        capacityMax: Number(acc.capacity_max),
        basePricePerNight: Number(acc.base_price_per_night),
        locationName: acc.location_name,
        activeBookingsCount: Number(acc.active_bookings_count || 0),
        upcomingBookingsCount: Number(acc.upcoming_bookings_count || 0),
      })),
    };
  }

  async function listBookings(filters) {
    const { page, pageSize } = filters;
    const offset = (page - 1) * pageSize;

    const fullFilter = buildBookingFilter(filters);
    const nonStatusFilter = buildBookingFilter({ ...filters, status: undefined });

    const countParams = [...fullFilter.params];
    const itemsParams = [...fullFilter.params, pageSize, offset];
    const limitParam = `$${fullFilter.params.length + 1}`;
    const offsetParam = `$${fullFilter.params.length + 2}`;

    const [countRes, itemsRes, statusCountsRes] = await Promise.all([
      dbQuery(
        `
        SELECT COUNT(*)::int AS total
        FROM bookings b
        INNER JOIN accommodations a ON a.id = b.accommodation_id
        ${fullFilter.whereSql}
        `,
        countParams
      ),
      dbQuery(
        `
        SELECT b.*, a.slug AS accommodation_slug, a.name AS accommodation_name, l.name AS location_name
        FROM bookings b
        INNER JOIN accommodations a ON a.id = b.accommodation_id
        INNER JOIN locations l ON l.id = a.location_id
        ${fullFilter.whereSql}
        ORDER BY b.created_at DESC
        LIMIT ${limitParam} OFFSET ${offsetParam}
        `,
        itemsParams
      ),
      dbQuery(
        `
        SELECT b.status::text AS status, COUNT(*)::int AS count
        FROM bookings b
        INNER JOIN accommodations a ON a.id = b.accommodation_id
        ${nonStatusFilter.whereSql}
        GROUP BY b.status
        `,
        nonStatusFilter.params
      ),
    ]);

    return {
      items: itemsRes.rows.map(formatBookingSummaryRow),
      page,
      pageSize,
      total: Number(countRes.rows[0]?.total || 0),
      statusCounts: normalizeStatusCounts(statusCountsRes.rows),
    };
  }

  async function getBookingDetail(bookingId) {
    return loadBookingDetail(bookingId);
  }

  async function updateBookingNotes(adminUser, bookingId, payload) {
    await runTx(async (client) => {
      const { rows } = await client.query(
        'SELECT * FROM bookings WHERE id = $1 FOR UPDATE',
        [bookingId]
      );
      if (rows.length === 0) {
        throw notFound('Reserva no encontrada.');
      }

      const booking = rows[0];
      const assignments = [];
      const params = [bookingId];

      if (payload.adminNotes !== undefined) {
        params.push(payload.adminNotes);
        assignments.push(`admin_notes = $${params.length}`);
      }
      if (payload.customerNotes !== undefined) {
        params.push(payload.customerNotes);
        assignments.push(`customer_notes = $${params.length}`);
      }
      if (payload.requiresAttention !== undefined) {
        params.push(payload.requiresAttention);
        assignments.push(`requires_attention = $${params.length}`);
        if (payload.requiresAttention === false && payload.attentionReason === undefined) {
          assignments.push('attention_reason = NULL');
        }
      }
      if (payload.attentionReason !== undefined) {
        params.push(payload.attentionReason);
        assignments.push(`attention_reason = $${params.length}`);
      }

      if (assignments.length > 0) {
        await client.query(
          `UPDATE bookings SET ${assignments.join(', ')} WHERE id = $1`,
          params
        );
        await recordAdminBookingEvent(client, {
          bookingId,
          eventType: 'notes_updated',
          fromStatus: booking.status,
          toStatus: booking.status,
          adminUserId: adminUser.id,
          data: {
            updatedFields: Object.keys(payload).filter((k) => payload[k] !== undefined),
          },
        });
      }
    });

    return loadBookingDetail(bookingId);
  }

  async function transitionBookingStatus(adminUser, bookingId, { status: targetStatus, reason, notifyCustomer }) {
    const txResult = await runTx(async (client) => {
      const { rows } = await client.query(
        'SELECT * FROM bookings WHERE id = $1 FOR UPDATE',
        [bookingId]
      );
      if (rows.length === 0) {
        throw notFound('Reserva no encontrada.');
      }

      const booking = rows[0];
      if (!canTransitionBookingStatus(booking.status, targetStatus)) {
        throw conflict(
          'INVALID_STATUS_TRANSITION',
          `No se permite cambiar el estado de "${booking.status}" a "${targetStatus}".`
        );
      }

      if (booking.status === 'expired' && (targetStatus === 'confirmed' || targetStatus === 'pending_payment')) {
        const { rows: blockRows } = await client.query(
          `
          SELECT id
          FROM date_blocks
          WHERE accommodation_id = $1 AND period && daterange($2::date, $3::date, '[)')
          LIMIT 1
          `,
          [booking.accommodation_id, booking.check_in, booking.check_out]
        );
        if (blockRows.length > 0) {
          throw conflict(
            'DATES_UNAVAILABLE',
            'Las fechas están bloqueadas manualmente y no permiten reactivar la reserva.'
          );
        }
      }

      const settings = await getBusinessSettings(client);

      try {
        if (targetStatus === 'confirmed') {
          await client.query(
            `
            UPDATE bookings
            SET status = 'confirmed'::booking_status,
                confirmed_at = COALESCE(confirmed_at, now()),
                expires_at = NULL,
                expired_at = NULL,
                requires_attention = false,
                attention_reason = NULL
            WHERE id = $1
            `,
            [bookingId]
          );
        } else if (targetStatus === 'cancelled') {
          await client.query(
            `
            UPDATE bookings
            SET status = 'cancelled'::booking_status,
                cancelled_at = now(),
                expires_at = NULL,
                cancellation_reason = COALESCE($2, cancellation_reason)
            WHERE id = $1
            `,
            [bookingId, reason ?? null]
          );
          await client.query(
            `
            UPDATE payments
            SET status = 'cancelled'::payment_status
            WHERE booking_id = $1 AND status = 'pending'::payment_status
            `,
            [bookingId]
          );
        } else if (targetStatus === 'expired') {
          await client.query(
            `
            UPDATE bookings
            SET status = 'expired'::booking_status,
                expired_at = now(),
                expires_at = COALESCE(expires_at, now())
            WHERE id = $1
            `,
            [bookingId]
          );
          await client.query(
            `
            UPDATE payments
            SET status = 'cancelled'::payment_status
            WHERE booking_id = $1 AND status = 'pending'::payment_status
            `,
            [bookingId]
          );
        } else if (targetStatus === 'completed') {
          await client.query(
            `
            UPDATE bookings
            SET status = 'completed'::booking_status,
                completed_at = now()
            WHERE id = $1
            `,
            [bookingId]
          );
        } else if (targetStatus === 'pending_payment') {
          const nextExpiresAt = new Date(Date.now() + settings.holdMinutes * 60_000);
          await client.query(
            `
            UPDATE bookings
            SET status = 'pending_payment'::booking_status,
                expired_at = NULL,
                expires_at = $2
            WHERE id = $1
            `,
            [bookingId, nextExpiresAt]
          );
        }
      } catch (err) {
        if (err.code === '23P01') {
          throw conflict(
            'DATES_UNAVAILABLE',
            'Las fechas seleccionadas ya están ocupadas por otra reserva activa.'
          );
        }
        throw err;
      }

      await recordAdminBookingEvent(client, {
        bookingId,
        eventType: 'status_changed',
        fromStatus: booking.status,
        toStatus: targetStatus,
        adminUserId: adminUser.id,
        data: {
          reason: reason ?? null,
          notifyCustomer: Boolean(notifyCustomer),
        },
      });

      return { previousStatus: booking.status, targetStatus };
    });

    if (notifyCustomer && (txResult.targetStatus === 'confirmed' || txResult.targetStatus === 'cancelled')) {
      const [relations, settings] = await Promise.all([
        findBookingWithRelationsById(bookingId, { query: dbQuery }),
        loadSettings(),
      ]);

      if (relations) {
        const emailBooking = toEmailBookingPayload(relations);
        const accommodation = {
          slug: relations.booking.accommodation_slug,
          name: relations.booking.accommodation_name,
        };
        const location = {
          name: relations.booking.location_name,
          address: relations.booking.location_address,
        };

        if (txResult.targetStatus === 'confirmed') {
          const accessToken = await resolveBookingAccessToken(relations.booking);
          await emailService.sendBookingEmail({
            template: 'customer_booking_confirmed',
            recipientRole: 'customer',
            toEmail: relations.booking.contact_email,
            bookingId,
            dedupeKey: null,
            data: buildBookingTemplateData(relations, settings, { accessToken }),
            metadata: {
              bookingCode: emailBooking.code,
              adminUserId: adminUser.id,
              reason: reason ?? null,
            },
          });
        } else if (txResult.targetStatus === 'cancelled') {
          await emailService.sendBookingCancelledEmail({
            booking: emailBooking,
            accommodation,
            location,
            settings,
            reason: reason ?? null,
            ignoreDedupe: false,
            metadata: { adminUserId: adminUser.id },
          });
        }
      }
    }

    return loadBookingDetail(bookingId);
  }

  async function createManualPayment(adminUser, bookingId, { provider, amount, paidAt, reference, notes }) {
    const txOutcome = await runTx(async (client) => {
      const { rows: bookingRows } = await client.query(
        'SELECT * FROM bookings WHERE id = $1 FOR UPDATE',
        [bookingId]
      );
      if (bookingRows.length === 0) {
        throw notFound('Reserva no encontrada.');
      }

      const booking = bookingRows[0];
      if (booking.status === 'cancelled' || booking.status === 'expired') {
        throw conflict(
          'INVALID_BOOKING_STATUS',
          'No es posible registrar pagos sobre una reserva cancelada o expirada.'
        );
      }

      const methodDetail = provider === 'transfer' ? 'Transferencia bancaria' : 'Efectivo';
      const paidTimestamp = paidAt ? new Date(paidAt) : new Date();

      const { rows: paymentRows } = await client.query(
        `
        INSERT INTO payments (
          booking_id, provider, status, amount, currency,
          method_detail, reference, notes, paid_at, registered_by_admin_id
        )
        VALUES (
          $1, $2::payment_provider, 'paid'::payment_status, $3, 'CLP',
          $4, $5, $6, $7, $8
        )
        RETURNING *
        `,
        [
          bookingId,
          provider,
          amount,
          methodDetail,
          reference ?? null,
          notes ?? null,
          paidTimestamp,
          adminUser.id,
        ]
      );

      const newPayment = paymentRows[0];
      const newAmountPaid = await recalculateBookingAmountPaid(bookingId, client);
      const shouldConfirm =
        booking.status === 'pending_payment' && newAmountPaid >= Number(booking.amount_due_now);
      const isOverpaid = newAmountPaid > Number(booking.total_amount);
      const overpayReason =
        'Sobrepago manual registrado: el monto pagado supera el total de la reserva.';

      if (shouldConfirm) {
        try {
          await client.query(
            `
            UPDATE bookings
            SET status = 'confirmed'::booking_status,
                confirmed_at = COALESCE(confirmed_at, now()),
                expires_at = NULL,
                requires_attention = $2,
                attention_reason = $3
            WHERE id = $1
            `,
            [bookingId, isOverpaid, isOverpaid ? overpayReason : null]
          );
        } catch (err) {
          if (err.code === '23P01') {
            throw conflict(
              'DATES_UNAVAILABLE',
              'Las fechas de esta reserva presentan conflicto con otra reserva activa.'
            );
          }
          throw err;
        }

        await client.query(
          `
          UPDATE payments
          SET status = 'cancelled'::payment_status
          WHERE booking_id = $1 AND status = 'pending'::payment_status
          `,
          [bookingId]
        );

        await recordAdminBookingEvent(client, {
          bookingId,
          eventType: isOverpaid ? 'attention_flagged' : 'payment_confirmed',
          fromStatus: booking.status,
          toStatus: 'confirmed',
          adminUserId: adminUser.id,
          data: {
            paymentId: newPayment.id,
            provider,
            amount,
            reference: reference ?? null,
            newAmountPaid,
            ...(isOverpaid ? { requiresAttention: true, attentionReason: overpayReason } : {}),
          },
        });
      } else {
        if (isOverpaid) {
          await client.query(
            `
            UPDATE bookings
            SET requires_attention = true,
                attention_reason = $2
            WHERE id = $1
            `,
            [bookingId, overpayReason]
          );
        }

        await recordAdminBookingEvent(client, {
          bookingId,
          eventType: isOverpaid ? 'attention_flagged' : 'manual_payment_recorded',
          fromStatus: booking.status,
          toStatus: booking.status,
          adminUserId: adminUser.id,
          data: {
            paymentId: newPayment.id,
            provider,
            amount,
            reference: reference ?? null,
            newAmountPaid,
            ...(isOverpaid ? { requiresAttention: true, attentionReason: overpayReason } : {}),
          },
        });
      }

      return {
        payment: newPayment,
        shouldSendConfirmation: shouldConfirm,
      };
    });

    if (txOutcome.shouldSendConfirmation) {
      const [relations, settings] = await Promise.all([
        findBookingWithRelationsById(bookingId, { query: dbQuery }),
        loadSettings(),
      ]);
      if (relations) {
        const accessToken = await resolveBookingAccessToken(relations.booking);
        const targetPayment =
          relations.payments.find((p) => p.id === txOutcome.payment.id) || relations.payments[0];
        await emailService.sendConfirmedBookingEmails({
          booking: toEmailBookingPayload(relations),
          payment: targetPayment,
          accommodation: {
            slug: relations.booking.accommodation_slug,
            name: relations.booking.accommodation_name,
          },
          location: {
            name: relations.booking.location_name,
            address: relations.booking.location_address,
          },
          extras: relations.extras,
          accessToken,
          settings,
          metadata: { adminUserId: adminUser.id },
        });
      }
    }

    const bookingDetail = await loadBookingDetail(bookingId);
    const createdPayment =
      bookingDetail.payments.find((p) => p.id === txOutcome.payment.id) ||
      formatPaymentRow(txOutcome.payment);

    return {
      payment: createdPayment,
      booking: bookingDetail,
    };
  }

  async function resendBookingEmail(adminUser, bookingId, { template }) {
    const [relations, settings] = await Promise.all([
      findBookingWithRelationsById(bookingId, { query: dbQuery }),
      loadSettings(),
    ]);
    if (!relations) {
      throw notFound('Reserva no encontrada.');
    }

    const emailBooking = toEmailBookingPayload(relations);
    const accommodation = {
      slug: relations.booking.accommodation_slug,
      name: relations.booking.accommodation_name,
    };
    const location = {
      name: relations.booking.location_name,
      address: relations.booking.location_address,
    };

    let sendResult;
    if (template === 'customer_booking_confirmed') {
      const accessToken = await resolveBookingAccessToken(relations.booking);
      sendResult = await emailService.sendBookingEmail({
        template: 'customer_booking_confirmed',
        recipientRole: 'customer',
        toEmail: relations.booking.contact_email,
        bookingId,
        dedupeKey: null,
        data: buildBookingTemplateData(relations, settings, { accessToken }),
        metadata: {
          bookingCode: emailBooking.code,
          adminUserId: adminUser.id,
          resend: true,
        },
      });
    } else {
      sendResult = await emailService.sendBookingCancelledEmail({
        booking: emailBooking,
        accommodation,
        location,
        settings,
        reason: relations.booking.cancellation_reason,
        ignoreDedupe: true,
        metadata: { adminUserId: adminUser.id, resend: true },
      });
    }

    await dbQuery(
      `
      INSERT INTO booking_events (
        booking_id, event_type, from_status, to_status, actor_type, admin_user_id, data
      )
      VALUES ($1, 'email_resent', $2::booking_status, $2::booking_status, 'admin', $3, $4::jsonb)
      `,
      [
        bookingId,
        relations.booking.status,
        adminUser.id,
        JSON.stringify({
          template,
          emailLogId: sendResult.logId || null,
          status: sendResult.status,
        }),
      ]
    );

    const [emailLog, bookingDetail] = await Promise.all([
      sendResult.logId ? fetchEmailById(sendResult.logId) : Promise.resolve(sendResult),
      loadBookingDetail(bookingId),
    ]);

    return {
      email: emailLog,
      booking: bookingDetail,
    };
  }

  async function listPayments(filters) {
    const { page, pageSize } = filters;
    const offset = (page - 1) * pageSize;
    const filter = buildPaymentFilter(filters);

    const itemsParams = [...filter.params, pageSize, offset];
    const limitParam = `$${filter.params.length + 1}`;
    const offsetParam = `$${filter.params.length + 2}`;

    const [summaryRes, itemsRes] = await Promise.all([
      dbQuery(
        `
        SELECT
          COUNT(*)::int AS count,
          COALESCE(SUM(p.amount) FILTER (WHERE p.status = 'paid'), 0)::bigint AS paid_total,
          COALESCE(SUM(p.amount) FILTER (WHERE p.status = 'pending'), 0)::bigint AS pending_total,
          COALESCE(SUM(p.amount) FILTER (WHERE p.status = 'refunded'), 0)::bigint AS refunded_total,
          COUNT(*) FILTER (WHERE p.status = 'paid')::int AS paid_count,
          COUNT(*) FILTER (WHERE p.status = 'pending')::int AS pending_count,
          COUNT(*) FILTER (WHERE p.status = 'rejected')::int AS rejected_count,
          COALESCE(SUM(p.amount) FILTER (WHERE p.status = 'paid' AND p.provider = 'flow'), 0)::bigint AS flow_total,
          COALESCE(SUM(p.amount) FILTER (WHERE p.status = 'paid' AND p.provider = 'transfer'), 0)::bigint AS transfer_total,
          COALESCE(SUM(p.amount) FILTER (WHERE p.status = 'paid' AND p.provider = 'cash'), 0)::bigint AS cash_total
        FROM payments p
        INNER JOIN bookings b ON b.id = p.booking_id
        ${filter.whereSql}
        `,
        filter.params
      ),
      dbQuery(
        `
        SELECT
          p.*,
          b.code AS booking_code,
          b.status AS booking_status,
          b.contact_name AS customer_name,
          b.contact_email AS customer_email,
          b.check_in,
          b.check_out,
          a.name AS accommodation_name,
          au.full_name AS registered_by_name,
          au.email AS registered_by_email
        FROM payments p
        INNER JOIN bookings b ON b.id = p.booking_id
        INNER JOIN accommodations a ON a.id = b.accommodation_id
        LEFT JOIN admin_users au ON au.id = p.registered_by_admin_id
        ${filter.whereSql}
        ORDER BY COALESCE(p.paid_at, p.created_at) DESC, p.created_at DESC
        LIMIT ${limitParam} OFFSET ${offsetParam}
        `,
        itemsParams
      ),
    ]);

    const s = summaryRes.rows[0] || {};
    const total = Number(s.count || 0);

    return {
      items: itemsRes.rows.map(formatPaymentRow),
      page,
      pageSize,
      total,
      summary: {
        paidTotal: Number(s.paid_total || 0),
        pendingTotal: Number(s.pending_total || 0),
        refundedTotal: Number(s.refunded_total || 0),
        paidCount: Number(s.paid_count || 0),
        pendingCount: Number(s.pending_count || 0),
        rejectedCount: Number(s.rejected_count || 0),
        count: total,
        byProvider: {
          flow: Number(s.flow_total || 0),
          transfer: Number(s.transfer_total || 0),
          cash: Number(s.cash_total || 0),
        },
      },
    };
  }

  async function transitionPaymentStatus(adminUser, paymentId, { targetStatus, reason }) {
    const txOutcome = await runTx(async (client) => {
      const { rows: paymentRows } = await client.query(
        'SELECT * FROM payments WHERE id = $1 FOR UPDATE',
        [paymentId]
      );
      if (paymentRows.length === 0) {
        throw notFound('Pago no encontrado.');
      }

      const payment = paymentRows[0];
      const { rows: bookingRows } = await client.query(
        'SELECT * FROM bookings WHERE id = $1 FOR UPDATE',
        [payment.booking_id]
      );
      const booking = bookingRows[0];

      if (targetStatus === 'voided' && !['transfer', 'cash'].includes(payment.provider)) {
        throw conflict(
          'CANNOT_VOID_FLOW_PAYMENT',
          'Solo se pueden anular pagos manuales (transferencia o efectivo).'
        );
      }

      if (payment.status !== 'paid') {
        throw conflict(
          'INVALID_PAYMENT_STATUS',
          `Solo se pueden ${targetStatus === 'voided' ? 'anular' : 'reembolsar'} pagos en estado pagado.`
        );
      }

      const noteTag = targetStatus === 'voided' ? `[Anulado] ${reason}` : `[Reembolsado] ${reason}`;
      const { rows: updatedRows } = await client.query(
        `
        UPDATE payments
        SET status = $2::payment_status,
            notes = CASE
              WHEN COALESCE(notes, '') = '' THEN $3
              ELSE notes || E'\n' || $3
            END
        WHERE id = $1
        RETURNING *
        `,
        [paymentId, targetStatus, noteTag]
      );

      const newAmountPaid = await recalculateBookingAmountPaid(booking.id, client);
      const belowDepositThreshold =
        booking.status === 'confirmed' && newAmountPaid < Number(booking.amount_due_now);
      const attentionReason = belowDepositThreshold
        ? 'Pago anulado/reembolsado: el monto pagado quedó por debajo del abono requerido.'
        : null;

      if (belowDepositThreshold) {
        await client.query(
          `
          UPDATE bookings
          SET requires_attention = true,
              attention_reason = $2
          WHERE id = $1
          `,
          [booking.id, attentionReason]
        );
      }

      await recordAdminBookingEvent(client, {
        bookingId: booking.id,
        eventType: targetStatus === 'voided' ? 'payment_voided' : 'payment_refunded',
        fromStatus: booking.status,
        toStatus: booking.status,
        adminUserId: adminUser.id,
        data: {
          paymentId,
          provider: payment.provider,
          amount: Number(payment.amount),
          reason,
          previousAmountPaid: Number(booking.amount_paid),
          newAmountPaid,
          ...(belowDepositThreshold
            ? { requiresAttention: true, attentionReason }
            : {}),
        },
      });

      return {
        payment: updatedRows[0],
        bookingId: booking.id,
      };
    });

    const bookingDetail = await loadBookingDetail(txOutcome.bookingId);
    const updatedPayment =
      bookingDetail.payments.find((p) => p.id === txOutcome.payment.id) ||
      formatPaymentRow(txOutcome.payment);

    return {
      payment: updatedPayment,
      booking: bookingDetail,
    };
  }

  async function voidPayment(adminUser, paymentId, { reason }) {
    return transitionPaymentStatus(adminUser, paymentId, { targetStatus: 'voided', reason });
  }

  async function refundPayment(adminUser, paymentId, { reason }) {
    return transitionPaymentStatus(adminUser, paymentId, { targetStatus: 'refunded', reason });
  }

  async function listEmails(filters) {
    const { page, pageSize } = filters;
    const offset = (page - 1) * pageSize;

    const fullFilter = buildEmailFilter(filters, { includeStatus: true });
    const summaryFilter = buildEmailFilter(filters, { includeStatus: false });

    const itemsParams = [...fullFilter.params, pageSize, offset];
    const limitParam = `$${fullFilter.params.length + 1}`;
    const offsetParam = `$${fullFilter.params.length + 2}`;

    const [countRes, summaryRes, itemsRes] = await Promise.all([
      dbQuery(
        `
        SELECT COUNT(*)::int AS total
        FROM email_logs el
        LEFT JOIN bookings b ON b.id = el.booking_id
        ${fullFilter.whereSql}
        `,
        fullFilter.params
      ),
      dbQuery(
        `
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE el.status = 'sent')::int AS sent,
          COUNT(*) FILTER (WHERE el.status = 'failed')::int AS failed,
          COUNT(*) FILTER (WHERE el.status = 'skipped')::int AS skipped
        FROM email_logs el
        LEFT JOIN bookings b ON b.id = el.booking_id
        ${summaryFilter.whereSql}
        `,
        summaryFilter.params
      ),
      dbQuery(
        `
        SELECT
          el.id,
          el.booking_id,
          b.code AS booking_code,
          b.contact_name AS customer_name,
          el.template,
          el.to_email,
          el.subject,
          el.status,
          el.dedupe_key,
          el.provider_message_id,
          el.error,
          el.metadata,
          (el.html_body IS NOT NULL) AS has_html_body,
          (el.text_body IS NOT NULL) AS has_text_body,
          el.sent_at,
          el.created_at
        FROM email_logs el
        LEFT JOIN bookings b ON b.id = el.booking_id
        ${fullFilter.whereSql}
        ORDER BY el.created_at DESC
        LIMIT ${limitParam} OFFSET ${offsetParam}
        `,
        itemsParams
      ),
    ]);

    const s = summaryRes.rows[0] || {};
    return {
      items: itemsRes.rows.map((row) => formatEmailRow(row)),
      page,
      pageSize,
      total: Number(countRes.rows[0]?.total || 0),
      summary: {
        total: Number(s.total || 0),
        sent: Number(s.sent || 0),
        failed: Number(s.failed || 0),
        skipped: Number(s.skipped || 0),
      },
      smtpConfig: {
        enabled: Boolean(config.EMAIL_ENABLED),
        mode: config.SMTP_MODE,
        host: config.SMTP_HOST,
        port: Number(config.SMTP_PORT),
        from: config.MAIL_FROM,
      },
    };
  }

  async function getEmailById(emailId) {
    return fetchEmailById(emailId);
  }

  async function sendCustomEmail(adminUser, { toEmail, subject, message, bookingId }) {
    let bookingContext = null;
    if (bookingId) {
      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bookingId);
      const { rows } = await dbQuery(
        `
        SELECT b.id, b.code, b.status, b.contact_name, a.name AS accommodation_name
        FROM bookings b
        INNER JOIN accommodations a ON a.id = b.accommodation_id
        WHERE ${isUuid ? 'b.id = $1' : 'UPPER(b.code) = UPPER($1)'}
        `,
        [bookingId]
      );
      if (rows.length === 0) {
        throw notFound('La reserva asociada no existe.');
      }
      bookingContext = rows[0];
    }

    const sendResult = await emailService.sendAdminCustomEmail({
      toEmail,
      subject,
      message,
      bookingId: bookingContext?.id || null,
      bookingCode: bookingContext?.code || null,
      recipientName: bookingContext?.contact_name || null,
      accommodationName: bookingContext?.accommodation_name || null,
      senderName: adminUser.fullName || adminUser.email,
      adminUserId: adminUser.id,
    });

    if (bookingContext) {
      await dbQuery(
        `
        INSERT INTO booking_events (
          booking_id, event_type, from_status, to_status, actor_type, admin_user_id, data
        )
        VALUES ($1, 'email_sent', $2::booking_status, $2::booking_status, 'admin', $3, $4::jsonb)
        `,
        [
          bookingContext.id,
          bookingContext.status,
          adminUser.id,
          JSON.stringify({
            emailLogId: sendResult.logId || null,
            template: 'admin_custom_message',
            toEmail,
            subject,
            status: sendResult.status,
          }),
        ]
      );
    }

    const emailLog = sendResult.logId ? await fetchEmailById(sendResult.logId) : sendResult;
    return { email: emailLog };
  }

  async function retryEmail(adminUser, emailId) {
    const { rows } = await dbQuery(
      `
      SELECT el.*, b.code AS booking_code, b.contact_name AS customer_name
      FROM email_logs el
      LEFT JOIN bookings b ON b.id = el.booking_id
      WHERE el.id = $1
      `,
      [emailId]
    );
    if (rows.length === 0) {
      throw notFound('Registro de correo no encontrado.');
    }

    const row = rows[0];
    let html = row.html_body;
    let text = row.text_body;

    if (!html || !text) {
      if (
        row.booking_id &&
        ['customer_booking_confirmed', 'owner_payment_confirmed', 'customer_booking_cancelled'].includes(
          row.template
        )
      ) {
        const [relations, settings] = await Promise.all([
          findBookingWithRelationsById(row.booking_id, { query: dbQuery }),
          loadSettings(),
        ]);
        if (relations) {
          const accessToken =
            row.template === 'customer_booking_confirmed'
              ? await resolveBookingAccessToken(relations.booking)
              : null;

          const rendered = renderEmailTemplate(row.template, {
            ...buildBookingTemplateData(relations, settings, { accessToken }),
            clientPublicUrl: config.CLIENT_PUBLIC_URL,
          });
          html = html || rendered.html;
          text = text || rendered.text;
        }
      } else if (row.template === 'admin_custom_message' && row.metadata?.messagePreview) {
        const rendered = renderEmailTemplate('admin_custom_message', {
          subject: row.subject,
          message: row.metadata.messagePreview,
          recipientName: row.metadata.recipientName || null,
          bookingCode: row.metadata.bookingCode || null,
          accommodationName: row.metadata.accommodationName || null,
          senderName: row.metadata.senderName || adminUser.fullName || adminUser.email,
          clientPublicUrl: config.CLIENT_PUBLIC_URL,
        });
        html = html || rendered.html;
        text = text || rendered.text;
      } else if (row.template === 'owner_incident_alert' && row.metadata?.ticketCode) {
        const { rows: ticketRows } = await dbQuery(
          `SELECT * FROM support_tickets WHERE ticket_code = $1 LIMIT 1`,
          [row.metadata.ticketCode]
        );
        if (ticketRows.length > 0) {
          const t = ticketRows[0];
          const rendered = renderEmailTemplate('owner_incident_alert', {
            ticketCode: t.ticket_code,
            category: t.category,
            priority: t.priority,
            customerName: t.customer_name,
            customerPhone: t.customer_phone,
            customerEmail: t.customer_email,
            bookingCode: t.booking_code,
            description: t.description,
            createdAt: t.created_at,
            clientPublicUrl: config.CLIENT_PUBLIC_URL,
          });
          html = html || rendered.html;
          text = text || rendered.text;
        }
      }
    }

    if (!html || !text) {
      throw unprocessable(
        'EMAIL_CONTENT_MISSING',
        'Este registro no contiene cuerpo HTML/texto recuperable para reintentar.'
      );
    }

    await emailService.retryLoggedEmail({
      logId: row.id,
      toEmail: row.to_email,
      subject: row.subject,
      html,
      text,
      metadataPatch: {
        lastRetriedByAdminId: adminUser.id,
        lastRetriedAt: new Date().toISOString(),
      },
    });

    const refreshed = await fetchEmailById(row.id);
    return { email: refreshed };
  }

  return {
    login,
    devLogin,
    logoutAdmin,
    getProfile,
    updateProfile,
    changePassword,
    listTeam,
    createTeamMember,
    updateTeamMember,
    getOverview,
    listBookings,
    getBookingDetail,
    updateBookingNotes,
    transitionBookingStatus,
    createManualPayment,
    resendBookingEmail,
    listPayments,
    voidPayment,
    refundPayment,
    listEmails,
    getEmailById,
    sendCustomEmail,
    retryEmail,
  };
}

export const adminService = createAdminService();
