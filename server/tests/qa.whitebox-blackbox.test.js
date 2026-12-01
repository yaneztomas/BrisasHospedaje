import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import test from 'node:test';
import express from 'express';
import nodemailer from 'nodemailer';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import {
  ADMIN_SESSION_COOKIE,
  getPasswordVersion,
  hashAdminPassword,
  safeEqualText,
  signAdminSessionToken,
  verifyAdminSessionToken,
} from '../src/lib/adminAuth.js';
import {
  createSignedBookingSessionToken,
  verifySignedBookingSessionToken,
} from '../src/lib/bookingCookie.js';
import { addDays, diffDays, eachNight } from '../src/lib/dates.js';
import { AppError } from '../src/lib/errors.js';
import { calculateQuote } from '../src/lib/money.js';
import { csrfGuard } from '../src/middleware/csrfGuard.js';
import { createEnforceHttpsMiddleware } from '../src/middleware/enforceHttps.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createRequireAdmin } from '../src/middleware/requireAdmin.js';
import { createAdminRouter } from '../src/modules/admin/admin.routes.js';
import {
  sendCustomEmailBodySchema,
  transitionBookingStatusBodySchema,
} from '../src/modules/admin/admin.schemas.js';
import { createAdminService } from '../src/modules/admin/admin.service.js';
import {
  BOOKING_STATUS_META,
  BOOKING_STATUS_TRANSITIONS,
  canTransitionBookingStatus,
  getAllowedNextStatuses,
} from '../src/modules/admin/bookingStatus.js';
import { createChatRouter, verifyWhatsAppSignature } from '../src/modules/chat/chat.routes.js';
import { createIncidentBodySchema } from '../src/modules/chat/chat.schemas.js';
import { createCronRouter } from '../src/modules/cron/cron.routes.js';
import { createEmailService } from '../src/modules/emails/email.service.js';
import { renderOwnerIncidentAlert } from '../src/modules/emails/templates/ownerIncidentAlert.js';

const TEST_ADMIN_SECRET = 'qa-admin-session-secret-0123456789abcdef';

function createMockReqRes({
  method = 'GET',
  url = '/',
  originalUrl = undefined,
  headers = {},
  body = undefined,
  query = {},
  params = {},
  secure = false,
} = {}) {
  const normalizedHeaders = {};
  for (const [key, value] of Object.entries(headers)) {
    normalizedHeaders[key.toLowerCase()] = value;
  }

  const req = {
    method,
    url,
    originalUrl: originalUrl || url,
    path: url.split('?')[0],
    headers: normalizedHeaders,
    body,
    ...(query !== undefined && query !== null ? { query } : {}),
    params,
    ip: '127.0.0.1',
    app: { get: () => false },
    secure,
    socket: { encrypted: secure, remoteAddress: '127.0.0.1' },
    id: 'req-qa-test',
  };

  const resHeaders = new Map();
  let ended = false;

  const res = {
    statusCode: 200,
    body: null,
    headers: resHeaders,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      ended = true;
      return this;
    },
    send(payload) {
      this.body = payload;
      ended = true;
      return this;
    },
    end(payload) {
      if (payload !== undefined) {
        this.body = payload;
      }
      ended = true;
      return this;
    },
    set(name, value) {
      resHeaders.set(name.toLowerCase(), value);
      return this;
    },
    header(name, value) {
      return this.set(name, value);
    },
    setHeader(name, value) {
      resHeaders.set(name.toLowerCase(), value);
      return this;
    },
    type(mimeType) {
      resHeaders.set('content-type', mimeType);
      return this;
    },
    getHeader(name) {
      return resHeaders.get(name.toLowerCase());
    },
    removeHeader(name) {
      resHeaders.delete(name.toLowerCase());
    },
    append(name, value) {
      const key = name.toLowerCase();
      const prev = resHeaders.get(key);
      if (!prev) resHeaders.set(key, [value]);
      else if (Array.isArray(prev)) prev.push(value);
      else resHeaders.set(key, [prev, value]);
    },
    isEnded() {
      return ended;
    },
  };

  return { req, res };
}

function runMiddleware(mw, req, res) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (err) => {
      if (settled) return;
      settled = true;
      resolve({ nextCalled: err === undefined, err });
    };
    Promise.resolve(mw(req, res, finish)).catch((err) => finish(err));
  });
}

function invokeAppWithoutSocket(app, { method = 'GET', url = '/', headers = {}, jsonBody = undefined } = {}) {
  return new Promise((resolve) => {
    const rawJson = jsonBody !== undefined ? JSON.stringify(jsonBody) : null;
    const reqHeaders = { ...headers };
    if (rawJson !== null) {
      if (!Object.keys(reqHeaders).some((k) => k.toLowerCase() === 'content-type')) {
        reqHeaders['content-type'] = 'application/json';
      }
      if (!Object.keys(reqHeaders).some((k) => k.toLowerCase() === 'content-length')) {
        reqHeaders['content-length'] = String(Buffer.byteLength(rawJson));
      }
    }

    const { req: baseReq, res } = createMockReqRes({
      method,
      url,
      originalUrl: url,
      headers: reqHeaders,
      query: null,
    });

    const req =
      rawJson !== null
        ? Object.assign(Readable.from([Buffer.from(rawJson, 'utf8')]), baseReq)
        : baseReq;
    req.originalUrl = url;

    const finalize = () => {
      resolve({ req, res, statusCode: res.statusCode, body: res.body });
    };

    const origJson = res.json.bind(res);
    const origSend = res.send.bind(res);
    const origEnd = res.end.bind(res);

    res.json = (payload) => {
      const out = origJson(payload);
      finalize();
      return out;
    };
    res.send = (payload) => {
      const out = origSend(payload);
      finalize();
      return out;
    };
    res.end = (payload) => {
      const out = origEnd(payload);
      finalize();
      return out;
    };

    app.handle(req, res, (err) => {
      if (err) {
        errorHandler(err, req, res, () => {});
        if (!res.isEnded()) {
          finalize();
        }
        return;
      }
      if (!res.isEnded()) {
        finalize();
      }
    });
  });
}

function invokeAdminApi(router, opts) {
  const miniApp = express();
  miniApp.use(express.json({ limit: '100kb' }));
  miniApp.use('/api', router);
  miniApp.use(errorHandler);
  return invokeAppWithoutSocket(miniApp, opts);
}

function signRawClaims(claims, secret) {
  const encodedPayload = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', String(secret))
    .update(encodedPayload, 'utf8')
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

function createAdminStateHarness() {
  const owner1Id = '11111111-1111-4111-8111-111111111111';
  const owner2Id = '11111111-1111-4111-8111-222222222222';
  const staffId = '22222222-2222-4222-8222-222222222222';
  const inactiveId = '22222222-2222-4222-8222-333333333333';
  const confirmedBookingId = '33333333-3333-4333-8333-333333333333';
  const cancelledBookingId = '33333333-3333-4333-8333-444444444444';
  const flowPaymentId = '44444444-4444-4444-8444-444444444444';
  const transferPaymentId = '55555555-5555-4555-8555-555555555555';
  const cashPaymentId = '66666666-6666-4666-8666-666666666666';

  const state = {
    adminUsers: [
      {
        id: owner1Id,
        email: 'riquelmeana214@gmail.com',
        full_name: 'Ana Riquelme',
        picture_url: null,
        role: 'owner',
        is_active: true,
        phone: '+56 9 6250 5955',
        job_title: 'Propietaria',
        notes: null,
        password_hash: hashAdminPassword('OwnerPass2026!'),
        password_updated_at: null,
        last_login_at: null,
        created_at: new Date(),
        updated_at: new Date(),
      },
      {
        id: staffId,
        email: 'recepcion@brisas.cl',
        full_name: 'Camila Fuentes',
        picture_url: null,
        role: 'staff',
        is_active: true,
        phone: null,
        job_title: 'Recepción',
        notes: null,
        password_hash: hashAdminPassword('StaffPass2026!'),
        password_updated_at: null,
        last_login_at: null,
        created_at: new Date(),
        updated_at: new Date(),
      },
      {
        id: inactiveId,
        email: 'inactivo@brisas.cl',
        full_name: 'Ex Staff',
        picture_url: null,
        role: 'staff',
        is_active: false,
        phone: null,
        job_title: 'Inactivo',
        notes: null,
        password_hash: hashAdminPassword('InactivePass2026!'),
        password_updated_at: null,
        last_login_at: null,
        created_at: new Date(),
        updated_at: new Date(),
      },
    ],
    bookings: [
      {
        id: confirmedBookingId,
        code: 'BQ-7K3M9P',
        customer_id: '77777777-7777-4777-8777-777777777777',
        accommodation_id: '88888888-8888-4888-8888-888888888888',
        accommodation_slug: 'ola-serena',
        accommodation_name: 'Cabaña Ola Serena',
        accommodation_type: 'cabin',
        location_id: '99999999-9999-4999-8999-999999999999',
        location_slug: 'complejo-av-francia',
        location_name: 'Complejo Av. Francia',
        location_address: 'Av. Francia 0149, El Quisco',
        cover_image: '/img/cabana-habitacion1.jpg',
        check_in: '2027-02-10',
        check_out: '2027-02-12',
        nights: 2,
        guests: 2,
        status: 'confirmed',
        source: 'web',
        payment_mode: 'deposit',
        contact_name: 'Marcela Gómez',
        contact_email: 'marcela@ejemplo.cl',
        contact_phone: '+56 9 1234 5678',
        contact_rut: '12345678-5',
        customer_notes: null,
        admin_notes: null,
        currency: 'CLP',
        lodging_total: 100000,
        extras_total: 0,
        discount_total: 0,
        total_amount: 100000,
        deposit_percent: 50,
        amount_due_now: 50000,
        amount_paid: 75000,
        price_breakdown: {},
        access_token_hash: 'hash-1',
        expires_at: null,
        confirmed_at: new Date(),
        cancelled_at: null,
        cancellation_reason: null,
        expired_at: null,
        completed_at: null,
        requires_attention: false,
        attention_reason: null,
        created_at: new Date(),
        updated_at: new Date(),
      },
      {
        id: cancelledBookingId,
        code: 'BQ-CANC01',
        customer_id: '77777777-7777-4777-8777-777777777777',
        accommodation_id: '88888888-8888-4888-8888-888888888888',
        accommodation_slug: 'brisa-marina',
        accommodation_name: 'Cabaña Brisa Marina',
        accommodation_type: 'cabin',
        location_id: '99999999-9999-4999-8999-999999999999',
        location_slug: 'complejo-av-francia',
        location_name: 'Complejo Av. Francia',
        location_address: 'Av. Francia 0149, El Quisco',
        cover_image: null,
        check_in: '2027-05-01',
        check_out: '2027-05-03',
        nights: 2,
        guests: 2,
        status: 'cancelled',
        source: 'web',
        payment_mode: 'full',
        contact_name: 'Lucía Díaz',
        contact_email: 'lucia@ejemplo.cl',
        contact_phone: '+56 9 9999 8888',
        contact_rut: null,
        customer_notes: null,
        admin_notes: null,
        currency: 'CLP',
        lodging_total: 90000,
        extras_total: 0,
        discount_total: 0,
        total_amount: 90000,
        deposit_percent: null,
        amount_due_now: 90000,
        amount_paid: 0,
        price_breakdown: {},
        access_token_hash: 'hash-2',
        expires_at: null,
        confirmed_at: null,
        cancelled_at: new Date(),
        cancellation_reason: 'Cancelada por cliente',
        expired_at: null,
        completed_at: null,
        requires_attention: false,
        attention_reason: null,
        created_at: new Date(),
        updated_at: new Date(),
      },
    ],
    payments: [
      {
        id: flowPaymentId,
        booking_id: confirmedBookingId,
        provider: 'flow',
        status: 'paid',
        amount: 30000,
        currency: 'CLP',
        commerce_order: 'BQ-7K3M9P-1',
        flow_token: 'ftok-qa-1',
        flow_order: 9001,
        flow_status: 2,
        payment_url: null,
        method_detail: 'Webpay Plus',
        reference: null,
        notes: null,
        paid_at: new Date(),
        registered_by_admin_id: null,
        created_at: new Date(),
        updated_at: new Date(),
      },
      {
        id: transferPaymentId,
        booking_id: confirmedBookingId,
        provider: 'transfer',
        status: 'paid',
        amount: 20000,
        currency: 'CLP',
        commerce_order: null,
        flow_token: null,
        flow_order: null,
        flow_status: null,
        payment_url: null,
        method_detail: 'Transferencia bancaria',
        reference: 'TRF-QA-01',
        notes: null,
        paid_at: new Date(),
        registered_by_admin_id: owner1Id,
        created_at: new Date(),
        updated_at: new Date(),
      },
      {
        id: cashPaymentId,
        booking_id: confirmedBookingId,
        provider: 'cash',
        status: 'paid',
        amount: 25000,
        currency: 'CLP',
        commerce_order: null,
        flow_token: null,
        flow_order: null,
        flow_status: null,
        payment_url: null,
        method_detail: 'Efectivo',
        reference: 'CAJA-QA-01',
        notes: null,
        paid_at: new Date(),
        registered_by_admin_id: owner1Id,
        created_at: new Date(),
        updated_at: new Date(),
      },
    ],
    events: [],
    emails: [],
    sentMessages: [],
  };

  async function mockQuery(sql, params = []) {
    if (sql.includes('FROM app_settings')) {
      return { rows: [] };
    }
    if (sql.includes('FROM admin_users') && sql.includes('WHERE email = $1')) {
      const found = state.adminUsers.find((u) => u.email === String(params[0]).toLowerCase());
      return { rows: found ? [{ ...found }] : [] };
    }
    if (sql.includes('FROM admin_users') && sql.includes("WHERE role = 'owner'::admin_role AND is_active = true")) {
      return { rows: state.adminUsers.filter((u) => u.role === 'owner' && u.is_active).map((u) => ({ id: u.id })) };
    }
    if (sql.includes('FROM admin_users') && sql.includes('WHERE id = $1')) {
      const found = state.adminUsers.find((u) => u.id === params[0]);
      return { rows: found ? [{ ...found }] : [] };
    }
    if (sql.includes('UPDATE admin_users') && sql.includes('last_login_at = now()')) {
      const found = state.adminUsers.find((u) => u.id === params[0]);
      if (found) found.last_login_at = new Date();
      return { rows: found ? [{ ...found }] : [] };
    }
    if (sql.includes('UPDATE admin_users') && sql.includes('session_version = COALESCE(session_version, 1) + 1')) {
      const found = state.adminUsers.find((u) => u.id === params[0]);
      if (found) found.session_version = Number(found.session_version ?? 1) + 1;
      return { rows: found ? [{ ...found }] : [] };
    }
    if (sql.includes('UPDATE admin_users') && sql.includes('SET ')) {
      const found = state.adminUsers.find((u) => u.id === params[0]);
      if (!found) return { rows: [] };
      const pIdx = (col) => {
        const match = sql.match(new RegExp(`${col} = \\$(\\d+)`));
        return match ? params[Number(match[1]) - 1] : undefined;
      };
      const newRole = pIdx('role');
      const newActive = pIdx('is_active');
      if (newRole !== undefined) found.role = newRole;
      if (newActive !== undefined) found.is_active = newActive;
      return { rows: [{ ...found }] };
    }
    if (sql.includes('FROM bookings b') && sql.includes('WHERE b.id = $1')) {
      const found = state.bookings.find((b) => b.id === params[0]);
      return { rows: found ? [{ ...found }] : [] };
    }
    if (sql.includes('FROM bookings b') && sql.includes('UPPER(b.code) = UPPER($1)')) {
      const found = state.bookings.find(
        (b) => b.code.toUpperCase() === String(params[0]).toUpperCase()
      );
      return { rows: found ? [{ ...found }] : [] };
    }
    if (sql.includes('FROM bookings WHERE id = $1')) {
      const found = state.bookings.find((b) => b.id === params[0]);
      return { rows: found ? [{ ...found }] : [] };
    }
    if (sql.includes('FROM booking_extras')) {
      return { rows: [] };
    }
    if (sql.includes('FROM payments p') && sql.includes('WHERE p.booking_id = $1')) {
      return {
        rows: state.payments
          .filter((p) => p.booking_id === params[0])
          .map((p) => ({ ...p })),
      };
    }
    if (sql.includes('FROM payments WHERE id = $1')) {
      const found = state.payments.find((p) => p.id === params[0]);
      return { rows: found ? [{ ...found }] : [] };
    }
    if (sql.includes("WHERE booking_id = $1 AND status = 'paid'::payment_status")) {
      const sum = state.payments
        .filter((p) => p.booking_id === params[0] && p.status === 'paid')
        .reduce((acc, p) => acc + Number(p.amount), 0);
      return { rows: [{ total_paid: sum }] };
    }
    if (sql.startsWith('UPDATE bookings SET amount_paid = $2')) {
      const found = state.bookings.find((b) => b.id === params[0]);
      if (found) found.amount_paid = params[1];
      return { rows: [] };
    }
    if (sql.includes('UPDATE bookings') && sql.includes('SET requires_attention = true')) {
      const found = state.bookings.find((b) => b.id === params[0]);
      if (found) {
        found.requires_attention = true;
        found.attention_reason = params[1];
      }
      return { rows: [] };
    }
    if (sql.includes('UPDATE payments') && sql.includes('SET status = $2::payment_status')) {
      const found = state.payments.find((p) => p.id === params[0]);
      if (found) {
        found.status = params[1];
        found.notes = found.notes ? `${found.notes}\n${params[2]}` : params[2];
      }
      return { rows: found ? [{ ...found }] : [] };
    }
    if (sql.includes('FROM booking_events be')) {
      return { rows: state.events.filter((e) => e.booking_id === params[0]) };
    }
    if (sql.includes('INSERT INTO booking_events')) {
      if (sql.includes("'email_sent'")) {
        state.events.push({
          id: state.events.length + 1,
          booking_id: params[0],
          event_type: 'email_sent',
          from_status: params[1],
          to_status: params[1],
          actor_type: 'admin',
          admin_user_id: params[2],
          data: JSON.parse(params[3] || '{}'),
          created_at: new Date(),
        });
      } else {
        state.events.push({
          id: state.events.length + 1,
          booking_id: params[0],
          event_type: params[1],
          from_status: params[2],
          to_status: params[3],
          actor_type: 'admin',
          admin_user_id: params[4],
          data: JSON.parse(params[5] || '{}'),
          created_at: new Date(),
        });
      }
      return { rows: [] };
    }
    if (sql.includes('INSERT INTO email_logs')) {
      const id = `77777777-0000-4000-8000-00000000000${state.emails.length + 1}`;
      state.emails.push({
        id,
        booking_id: params[0],
        template: params[1],
        to_email: params[2],
        subject: params[3],
        status: 'skipped',
        dedupe_key: null,
        metadata: JSON.parse(params[4] || '{}'),
        html_body: params[5],
        text_body: params[6],
        sent_at: null,
        created_at: new Date(),
      });
      return { rows: [{ id }] };
    }
    if (sql.includes('UPDATE email_logs') && sql.includes("status = 'sent'")) {
      const found = state.emails.find((e) => e.id === params[0]);
      if (found) {
        found.status = 'sent';
        found.provider_message_id = params[1];
        found.sent_at = new Date();
      }
      return { rows: [] };
    }
    if (sql.includes('FROM email_logs el') && sql.includes('WHERE el.id = $1')) {
      const found = state.emails.find((e) => e.id === params[0]);
      const linked = found?.booking_id
        ? state.bookings.find((b) => b.id === found.booking_id)
        : null;
      return {
        rows: found
          ? [
              {
                ...found,
                booking_code: linked?.code || null,
                customer_name: linked?.contact_name || null,
              },
            ]
          : [],
      };
    }
    if (sql.includes('FROM email_logs') && sql.includes('WHERE booking_id = $1')) {
      return { rows: state.emails.filter((e) => e.booking_id === params[0]) };
    }
    return { rows: [] };
  }

  const fakeConfig = {
    NODE_ENV: 'test',
    FORCE_HTTPS: false,
    ADMIN_SESSION_SECRET: TEST_ADMIN_SECRET,
    ADMIN_SESSION_HOURS: 12,
    AUTH_DEV_BYPASS: false,
    EMAIL_ENABLED: true,
    SMTP_MODE: 'json',
    SMTP_HOST: 'localhost',
    SMTP_PORT: 1025,
    MAIL_FROM: 'Brisas <riquelmeana214@gmail.com>',
    OWNER_NOTIFICATION_EMAIL: 'riquelmeana214@gmail.com',
    CLIENT_PUBLIC_URL: 'http://localhost:5173',
  };

  const jsonTransport = nodemailer.createTransport({ jsonTransport: true });
  const emailSvc = createEmailService({
    dbQuery: mockQuery,
    getTransporter: () => ({
      async sendMail(mailOpts) {
        const info = await jsonTransport.sendMail(mailOpts);
        state.sentMessages.push(JSON.parse(info.message));
        return info;
      },
    }),
    config: fakeConfig,
  });

  const adminService = createAdminService({
    dbQuery: mockQuery,
    runTx: async (fn) => fn({ query: mockQuery }),
    emailService: emailSvc,
    config: fakeConfig,
  });

  const router = createAdminRouter({
    dbQuery: mockQuery,
    config: fakeConfig,
    service: adminService,
  });

  return {
    ids: {
      owner1Id,
      owner2Id,
      staffId,
      inactiveId,
      confirmedBookingId,
      cancelledBookingId,
      flowPaymentId,
      transferPaymentId,
      cashPaymentId,
    },
    state,
    adminService,
    router,
  };
}

// ============================================================================
// WHITE-BOX TESTS (CAJA BLANCA)
// ============================================================================

test('[Caja Blanca] bookingStatus: exhaustive 5x5 transition matrix and BOOKING_STATUS_META invariants', () => {
  const allStatuses = ['pending_payment', 'confirmed', 'completed', 'expired', 'cancelled'];
  const expectedMatrix = {
    pending_payment: new Set(['confirmed', 'cancelled', 'expired']),
    confirmed: new Set(['completed', 'cancelled']),
    completed: new Set([]),
    expired: new Set(['confirmed', 'pending_payment', 'cancelled']),
    cancelled: new Set([]),
  };

  let pairsChecked = 0;
  for (const from of allStatuses) {
    for (const to of allStatuses) {
      pairsChecked += 1;
      assert.equal(
        canTransitionBookingStatus(from, to),
        expectedMatrix[from].has(to),
        `Transition ${from} -> ${to} mismatch`
      );
    }
    assert.deepEqual(
      getAllowedNextStatuses(from),
      BOOKING_STATUS_TRANSITIONS[from],
      `getAllowedNextStatuses(${from})`
    );
  }
  assert.equal(pairsChecked, 25);

  assert.equal(canTransitionBookingStatus('unknown', 'confirmed'), false);
  assert.equal(canTransitionBookingStatus('confirmed', 'unknown'), false);
  assert.deepEqual(getAllowedNextStatuses('unknown'), []);
  assert.deepEqual(getAllowedNextStatuses(null), []);

  assert.equal(BOOKING_STATUS_META.pending_payment.isTerminal, false);
  assert.equal(BOOKING_STATUS_META.pending_payment.occupiesDates, true);
  assert.equal(BOOKING_STATUS_META.confirmed.isTerminal, false);
  assert.equal(BOOKING_STATUS_META.confirmed.occupiesDates, true);
  assert.equal(BOOKING_STATUS_META.completed.isTerminal, true);
  assert.equal(BOOKING_STATUS_META.completed.occupiesDates, true);
  assert.equal(BOOKING_STATUS_META.expired.isTerminal, false);
  assert.equal(BOOKING_STATUS_META.expired.occupiesDates, false);
  assert.equal(BOOKING_STATUS_META.cancelled.isTerminal, true);
  assert.equal(BOOKING_STATUS_META.cancelled.occupiesDates, false);
});

test('[Caja Blanca] money.calculateQuote: odd CLP Math.ceil deposit rounding, payment modes, and discount bounds', () => {
  const unit = {
    id: 'acc-odd',
    slug: 'brisa-marina',
    type: 'cabin',
    name: 'Cabaña Brisa Marina',
    capacityMin: 1,
    capacityMax: 4,
    basePricePerNight: 10001,
    minNights: 1,
  };
  const baseSettings = {
    paymentMode: 'customer_choice',
    depositPercent: 50,
    minLeadDays: 0,
    maxAdvanceDays: 365,
    today: '2026-11-27',
  };

  const oddDeposit = calculateQuote({
    accommodation: unit,
    checkIn: '2027-01-10',
    checkOut: '2027-01-11',
    guests: 2,
    settings: baseSettings,
    requestedPaymentMode: 'deposit',
  });
  assert.equal(oddDeposit.total, 10001);
  assert.equal(oddDeposit.amountDueNow, 5001);
  assert.equal(oddDeposit.balanceDue, 5000);
  assert.equal(oddDeposit.amountDueNow + oddDeposit.balanceDue, oddDeposit.total);

  const oddPct = calculateQuote({
    accommodation: unit,
    checkIn: '2027-01-10',
    checkOut: '2027-01-11',
    guests: 2,
    settings: { ...baseSettings, depositPercent: 33 },
    requestedPaymentMode: 'deposit',
  });
  assert.equal(oddPct.amountDueNow, Math.ceil((10001 * 33) / 100));
  assert.equal(oddPct.amountDueNow, 3301);
  assert.equal(oddPct.balanceDue, 6700);

  const forcedFull = calculateQuote({
    accommodation: unit,
    checkIn: '2027-01-10',
    checkOut: '2027-01-11',
    guests: 2,
    settings: { ...baseSettings, paymentMode: 'full' },
    requestedPaymentMode: 'deposit',
  });
  assert.equal(forcedFull.paymentMode, 'full');
  assert.equal(forcedFull.depositPercent, null);
  assert.equal(forcedFull.amountDueNow, 10001);
  assert.equal(forcedFull.balanceDue, 0);

  const forcedDeposit = calculateQuote({
    accommodation: unit,
    checkIn: '2027-01-10',
    checkOut: '2027-01-11',
    guests: 2,
    settings: { ...baseSettings, paymentMode: 'deposit', depositPercent: 50 },
    requestedPaymentMode: 'full',
  });
  assert.equal(forcedDeposit.paymentMode, 'deposit');
  assert.equal(forcedDeposit.depositPercent, 50);
  assert.equal(forcedDeposit.amountDueNow, 5001);
  assert.equal(forcedDeposit.balanceDue, 5000);

  const overDiscounted = calculateQuote({
    accommodation: unit,
    checkIn: '2027-01-10',
    checkOut: '2027-01-11',
    guests: 2,
    settings: baseSettings,
    discountTotal: 999999,
  });
  assert.equal(overDiscounted.total, 0);
  assert.equal(overDiscounted.amountDueNow, 0);
  assert.equal(overDiscounted.balanceDue, 0);
});

test('[Caja Blanca] money.calculateQuote: seasonal minNights override, extra unit math, maxQuantity overflow, and cabin-only restriction', () => {
  const cabin = {
    id: 'acc-cabin',
    slug: 'brisa-marina',
    type: 'cabin',
    name: 'Cabaña Brisa Marina',
    capacityMin: 2,
    capacityMax: 4,
    basePricePerNight: 45000,
    minNights: 1,
  };
  const house = {
    id: 'acc-house',
    slug: 'casa-independiente',
    type: 'house',
    name: 'Casa Independiente El Quisco',
    capacityMin: 1,
    capacityMax: 10,
    basePricePerNight: 120000,
    minNights: 1,
  };
  const catalogExtras = [
    {
      id: 'e1',
      slug: 'piscina',
      name: 'Piscina Privada',
      price: 10000,
      pricingUnit: 'per_stay',
      maxQuantity: 1,
      allowedAccommodationTypes: ['cabin'],
      isActive: true,
    },
    {
      id: 'e2',
      slug: 'tinaja',
      name: 'Tinaja Caliente',
      price: 25000,
      pricingUnit: 'per_unit',
      maxQuantity: 5,
      allowedAccommodationTypes: null,
      isActive: true,
    },
    {
      id: 'e3',
      slug: 'desayuno',
      name: 'Desayuno Costero',
      price: 7500,
      pricingUnit: 'per_night',
      maxQuantity: 4,
      allowedAccommodationTypes: null,
      isActive: true,
    },
    {
      id: 'e4',
      slug: 'inactivo',
      name: 'Servicio Inactivo',
      price: 5000,
      pricingUnit: 'per_stay',
      maxQuantity: 2,
      allowedAccommodationTypes: null,
      isActive: false,
    },
  ];
  const seasonalRates = [
    {
      name: 'Año Nuevo',
      startDate: '2026-12-30',
      endDate: '2027-01-05',
      pricePerNight: 80000,
      minNights: 3,
      isActive: true,
    },
    {
      name: 'Tarifa Ignorada',
      startDate: '2027-03-01',
      endDate: '2027-03-10',
      pricePerNight: 999999,
      minNights: 7,
      isActive: false,
    },
  ];
  const settings = {
    paymentMode: 'customer_choice',
    depositPercent: 50,
    minLeadDays: 0,
    maxAdvanceDays: 365,
    today: '2026-11-27',
  };

  // Seasonal rate on checkIn overrides minNights from 1 -> 3
  const shortSeasonal = calculateQuote({
    accommodation: cabin,
    checkIn: '2026-12-30',
    checkOut: '2027-01-01',
    guests: 2,
    seasonalRates,
    catalogExtras,
    settings,
  });
  assert.equal(shortSeasonal.minNights, 3);
  assert.equal(shortSeasonal.available, false);
  assert.ok(shortSeasonal.issues.some((i) => i.code === 'MIN_NIGHTS'));
  assert.equal(shortSeasonal.lodgingTotal, 160000);

  // Inactive seasonal rate ignored
  const marchQuote = calculateQuote({
    accommodation: cabin,
    checkIn: '2027-03-01',
    checkOut: '2027-03-05',
    guests: 2,
    requestedExtras: [
      { slug: 'piscina', quantity: 1 },
      { slug: 'tinaja', quantity: 3 },
      { slug: 'desayuno', quantity: 2 },
    ],
    seasonalRates,
    catalogExtras,
    settings,
  });
  assert.equal(marchQuote.available, true);
  assert.equal(marchQuote.minNights, 1);
  assert.equal(marchQuote.nights, 4);
  assert.equal(marchQuote.lodgingTotal, 4 * 45000);
  // per_stay: 10000 * 1 = 10000; per_unit: 25000 * 3 = 75000; per_night: 7500 * 4 * 2 = 60000
  assert.equal(marchQuote.extrasTotal, 10000 + 75000 + 60000);
  assert.equal(marchQuote.extras.find((e) => e.slug === 'piscina').subtotal, 10000);
  assert.equal(marchQuote.extras.find((e) => e.slug === 'tinaja').subtotal, 75000);
  assert.equal(marchQuote.extras.find((e) => e.slug === 'desayuno').subtotal, 60000);

  // Merged duplicate extras overflow maxQuantity (3 + 3 = 6 > 5)
  const overflowExtras = calculateQuote({
    accommodation: cabin,
    checkIn: '2027-03-01',
    checkOut: '2027-03-02',
    guests: 2,
    requestedExtras: [
      { slug: 'tinaja', quantity: 3 },
      { slug: 'tinaja', quantity: 3 },
      { slug: 'inactivo', quantity: 1 },
    ],
    catalogExtras,
    settings,
  });
  assert.equal(overflowExtras.available, false);
  assert.equal(overflowExtras.issues.filter((i) => i.code === 'EXTRA_UNAVAILABLE').length, 2);

  // Cabin-only extra rejected on house
  const piscinaOnHouse = calculateQuote({
    accommodation: house,
    checkIn: '2027-03-01',
    checkOut: '2027-03-03',
    guests: 6,
    requestedExtras: [{ slug: 'piscina', quantity: 1 }],
    catalogExtras,
    settings,
  });
  assert.equal(piscinaOnHouse.available, false);
  assert.equal(piscinaOnHouse.issues[0].code, 'EXTRA_UNAVAILABLE');
});

test('[Caja Blanca] money.calculateQuote & dates: leap-year Feb 29, month/year boundaries, and invalid checkOut <= checkIn', () => {
  assert.deepEqual(eachNight('2028-02-28', '2028-03-02'), [
    '2028-02-28',
    '2028-02-29',
    '2028-03-01',
  ]);
  assert.deepEqual(eachNight('2027-02-27', '2027-03-02'), [
    '2027-02-27',
    '2027-02-28',
    '2027-03-01',
  ]);
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(diffDays('2026-12-30', '2027-01-02'), 3);

  const leapQuote = calculateQuote({
    accommodation: {
      id: 'acc-1',
      slug: 'brisa-marina',
      type: 'cabin',
      name: 'Cabaña Brisa Marina',
      capacityMax: 3,
      basePricePerNight: 45000,
      minNights: 1,
    },
    checkIn: '2028-02-28',
    checkOut: '2028-03-02',
    guests: 2,
    settings: { today: '2028-02-01', minLeadDays: 0, maxAdvanceDays: 365 },
  });
  assert.equal(leapQuote.available, true);
  assert.equal(leapQuote.nights, 3);
  assert.equal(leapQuote.lodgingTotal, 135000);

  assert.throws(
    () =>
      calculateQuote({
        accommodation: {
          id: 'acc-1',
          slug: 'brisa-marina',
          type: 'cabin',
          name: 'Cabaña Brisa Marina',
          capacityMax: 3,
          basePricePerNight: 45000,
          minNights: 1,
        },
        checkIn: '2027-03-10',
        checkOut: '2027-03-10',
        guests: 2,
      }),
    (err) => err instanceof AppError && err.statusCode === 400 && err.code === 'VALIDATION_ERROR'
  );
});

test('[Caja Blanca] adminAuth: getPasswordVersion, safeEqualText unicode/length, and verifyAdminSessionToken boundaries', (t) => {
  assert.equal(getPasswordVersion(null), 'init');
  assert.equal(getPasswordVersion(undefined), 'init');
  assert.equal(getPasswordVersion(''), 'init');
  assert.equal(getPasswordVersion('invalid-date-string'), 'init');
  const d = new Date('2026-12-01T15:30:00.000Z');
  assert.equal(getPasswordVersion(d), '2026-12-01T15:30:00.000Z');
  assert.equal(getPasswordVersion('2026-12-01T15:30:00.000Z'), '2026-12-01T15:30:00.000Z');

  assert.equal(safeEqualText('abc', 'abcd'), false);
  assert.equal(safeEqualText('', ''), false);
  assert.equal(safeEqualText(123, '123'), false);
  assert.equal(safeEqualText('Cabaña Brisas 🌊', 'Cabaña Brisas 🌊'), true);
  assert.equal(safeEqualText('a', 'ñ'), false);
  assert.equal(safeEqualText('Cabaña 1', 'Cabaña 2'), false);

  // Malformed tokens
  assert.equal(verifyAdminSessionToken('', TEST_ADMIN_SECRET), null);
  assert.equal(verifyAdminSessionToken(null, TEST_ADMIN_SECRET), null);
  assert.equal(verifyAdminSessionToken('no-dot-token', TEST_ADMIN_SECRET), null);
  assert.equal(verifyAdminSessionToken('a.b.c', TEST_ADMIN_SECRET), null);
  assert.equal(verifyAdminSessionToken('invalid+chars.sig', TEST_ADMIN_SECRET), null);
  assert.equal(verifyAdminSessionToken('.sig', TEST_ADMIN_SECRET), null);
  assert.equal(verifyAdminSessionToken('payload.', TEST_ADMIN_SECRET), null);

  // Non-JSON signed payload
  const nonJsonSig = crypto
    .createHmac('sha256', TEST_ADMIN_SECRET)
    .update('bm90LWpzb24', 'utf8')
    .digest('base64url');
  assert.equal(verifyAdminSessionToken(`bm90LWpzb24.${nonJsonSig}`, TEST_ADMIN_SECRET), null);

  // Deterministic clock for missing claims & exact exp <= nowSec boundary
  const fixedNowMs = 1_800_000_000_000;
  const fixedNowSec = 1_800_000_000;
  t.mock.method(Date, 'now', () => fixedNowMs);

  // Signed tokens with missing required claims
  assert.equal(
    verifyAdminSessionToken(
      signRawClaims({ email: 'a@b.cl', role: 'owner', exp: fixedNowSec + 60 }, TEST_ADMIN_SECRET),
      TEST_ADMIN_SECRET
    ),
    null
  );
  assert.equal(
    verifyAdminSessionToken(
      signRawClaims({ sub: '1', role: 'owner', exp: fixedNowSec + 60 }, TEST_ADMIN_SECRET),
      TEST_ADMIN_SECRET
    ),
    null
  );
  assert.equal(
    verifyAdminSessionToken(
      signRawClaims({ sub: '1', email: 'a@b.cl', exp: fixedNowSec + 60 }, TEST_ADMIN_SECRET),
      TEST_ADMIN_SECRET
    ),
    null
  );
  assert.equal(
    verifyAdminSessionToken(
      signRawClaims({ sub: '1', email: 'a@b.cl', role: 'owner', exp: '9999999999' }, TEST_ADMIN_SECRET),
      TEST_ADMIN_SECRET
    ),
    null
  );

  // Exact exp === nowSec must be rejected (exp <= nowSec)
  const exactExpiryToken = signRawClaims(
    { sub: '11111111-1111-4111-8111-111111111111', email: 'a@b.cl', role: 'owner', exp: fixedNowSec },
    TEST_ADMIN_SECRET
  );
  assert.equal(verifyAdminSessionToken(exactExpiryToken, TEST_ADMIN_SECRET), null);

  // exp === nowSec + 1 is accepted
  const oneSecValidToken = signRawClaims(
    {
      sub: '11111111-1111-4111-8111-111111111111',
      email: 'a@b.cl',
      role: 'owner',
      exp: fixedNowSec + 1,
    },
    TEST_ADMIN_SECRET
  );
  const verified = verifyAdminSessionToken(oneSecValidToken, TEST_ADMIN_SECRET);
  assert.ok(verified);
  assert.equal(verified.exp, fixedNowSec + 1);
});

test('[Caja Blanca] csrfGuard: array headers, case-insensitive X-Requested-With, Transfer-Encoding chunked, and empty vs non-empty bodies', async () => {
  // Safe methods bypass
  for (const method of ['GET', 'HEAD', 'OPTIONS']) {
    const { req, res } = createMockReqRes({ method });
    const result = await runMiddleware(csrfGuard, req, res);
    assert.equal(result.nextCalled, true);
  }

  // Array X-Requested-With header (case-insensitive)
  const arrayReq = createMockReqRes({
    method: 'POST',
    headers: { 'x-requested-with': ['  FETCH '] },
  });
  assert.equal((await runMiddleware(csrfGuard, arrayReq.req, arrayReq.res)).nextCalled, true);

  const badArrayReq = createMockReqRes({
    method: 'POST',
    headers: { 'x-requested-with': ['XMLHttpRequest'] },
  });
  const badArrayRes = await runMiddleware(csrfGuard, badArrayReq.req, badArrayReq.res);
  assert.equal(badArrayRes.nextCalled, false);
  assert.equal(badArrayRes.err.statusCode, 403);

  // Transfer-Encoding: chunked triggers non-empty body check even with no content-length or body
  const chunkedWrongCt = createMockReqRes({
    method: 'POST',
    headers: {
      'x-requested-with': 'fetch',
      'transfer-encoding': 'chunked',
      'content-type': 'text/plain',
    },
  });
  const chunkedWrongRes = await runMiddleware(csrfGuard, chunkedWrongCt.req, chunkedWrongCt.res);
  assert.equal(chunkedWrongRes.nextCalled, false);
  assert.equal(chunkedWrongRes.err.statusCode, 403);

  const chunkedJsonArrayCt = createMockReqRes({
    method: 'POST',
    headers: {
      'x-requested-with': 'fetch',
      'transfer-encoding': 'chunked',
      'content-type': ['Application/JSON; charset=utf-8'],
    },
  });
  assert.equal(
    (await runMiddleware(csrfGuard, chunkedJsonArrayCt.req, chunkedJsonArrayCt.res)).nextCalled,
    true
  );

  // Empty body POST allowed even without Content-Type
  for (const emptyBody of [undefined, null, '', Buffer.alloc(0), [], {}]) {
    const emptyReq = createMockReqRes({
      method: 'POST',
      headers: { 'x-requested-with': 'Fetch' },
      body: emptyBody,
    });
    assert.equal((await runMiddleware(csrfGuard, emptyReq.req, emptyReq.res)).nextCalled, true);
  }

  // Non-empty body with wrong Content-Type rejected
  for (const nonEmptyBody of ['raw', Buffer.from('a'), ['item'], { x: 1 }]) {
    const wrongCt = createMockReqRes({
      method: 'PUT',
      headers: {
        'x-requested-with': 'fetch',
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: nonEmptyBody,
    });
    const wrongRes = await runMiddleware(csrfGuard, wrongCt.req, wrongCt.res);
    assert.equal(wrongRes.nextCalled, false);
    assert.equal(wrongRes.err.statusCode, 403);
  }
});

test('[Caja Blanca] adminService invariants: partial payment recalculation, sendCustomEmail UUID & BQ-code, CR/LF sanitization, and team owner guards', async () => {
  const { ids, state, adminService } = createAdminStateHarness();

  // Partial payment voiding & refunding recalculates amount_paid accurately
  const afterVoid = await adminService.voidPayment(
    { id: ids.owner1Id, role: 'owner' },
    ids.transferPaymentId,
    { reason: 'Transferencia rechazada por banco' }
  );
  assert.equal(afterVoid.payment.status, 'voided');
  assert.equal(afterVoid.booking.totals.amountPaid, 55000);
  assert.equal(afterVoid.booking.totals.balanceDue, 45000);

  // Voiding already-voided payment fails 409
  await assert.rejects(
    () =>
      adminService.voidPayment(
        { id: ids.owner1Id, role: 'owner' },
        ids.transferPaymentId,
        { reason: 'Segundo intento' }
      ),
    (err) => err.statusCode === 409 && err.code === 'INVALID_PAYMENT_STATUS'
  );

  // Refunding cash payment recalculates amount_paid to Flow 30000 only
  const afterRefund = await adminService.refundPayment(
    { id: ids.owner1Id, role: 'owner' },
    ids.cashPaymentId,
    { reason: 'Devolución en efectivo' }
  );
  assert.equal(afterRefund.payment.status, 'refunded');
  assert.equal(afterRefund.booking.totals.amountPaid, 30000);
  assert.equal(afterRefund.booking.totals.balanceDue, 70000);

  // CR/LF subject sanitization in schema + sendCustomEmail
  const parsedCustom = sendCustomEmailBodySchema.parse({
    toEmail: 'Huesped@Ejemplo.CL',
    subject: 'Check-in confirmado\r\nBcc: evil@attacker.cl\nX-Inject: 1',
    message: 'Bienvenido a Brisas.',
    bookingId: 'bq-7k3m9p',
  });
  assert.equal(parsedCustom.subject, 'Check-in confirmado Bcc: evil@attacker.cl X-Inject: 1');
  assert.equal(/[\r\n]/.test(parsedCustom.subject), false);

  // sendCustomEmail resolves both BQ-XXXXXX (case-insensitive) and UUID
  const actor = { id: ids.owner1Id, fullName: 'Ana Riquelme', email: 'riquelmeana214@gmail.com' };
  const byCode = await adminService.sendCustomEmail(actor, parsedCustom);
  assert.equal(byCode.email.bookingId, ids.confirmedBookingId);
  assert.equal(byCode.email.bookingCode, 'BQ-7K3M9P');
  assert.equal(/[\r\n]/.test(byCode.email.subject), false);

  const byUuid = await adminService.sendCustomEmail(actor, {
    toEmail: 'huesped@ejemplo.cl',
    subject: 'Recordatorio salida',
    message: 'Check-out a las 12:00 hrs.',
    bookingId: ids.confirmedBookingId,
  });
  assert.equal(byUuid.email.bookingId, ids.confirmedBookingId);
  assert.equal(byUuid.email.bookingCode, 'BQ-7K3M9P');
  assert.equal(state.events.filter((e) => e.event_type === 'email_sent').length, 2);

  await assert.rejects(
    () =>
      adminService.sendCustomEmail(actor, {
        toEmail: 'huesped@ejemplo.cl',
        subject: 'Reserva inexistente',
        message: 'Mensaje',
        bookingId: 'BQ-NOEX99',
      }),
    (err) => err.statusCode === 404 && err.code === 'NOT_FOUND'
  );

  // Self-demotion, self-deactivation, and last active owner guards
  await assert.rejects(
    () => adminService.updateTeamMember(ids.owner1Id, ids.owner1Id, { role: 'staff' }),
    (err) => err.statusCode === 409 && err.code === 'CANNOT_DEMOTE_SELF'
  );
  await assert.rejects(
    () => adminService.updateTeamMember(ids.owner1Id, ids.owner1Id, { isActive: false }),
    (err) => err.statusCode === 409 && err.code === 'CANNOT_DEACTIVATE_SELF'
  );
  await assert.rejects(
    () => adminService.updateTeamMember(ids.staffId, ids.owner1Id, { role: 'staff' }),
    (err) => err.statusCode === 409 && err.code === 'LAST_ACTIVE_OWNER'
  );
  await assert.rejects(
    () => adminService.updateTeamMember(ids.staffId, ids.owner1Id, { isActive: false }),
    (err) => err.statusCode === 409 && err.code === 'LAST_ACTIVE_OWNER'
  );

  // Add second active owner -> demoting first owner by second owner now succeeds
  state.adminUsers.push({
    id: ids.owner2Id,
    email: 'socio@brisas.cl',
    full_name: 'Socio',
    role: 'owner',
    is_active: true,
    password_hash: hashAdminPassword('SocioPass2026!'),
    password_updated_at: null,
    created_at: new Date(),
    updated_at: new Date(),
  });
  const demoted = await adminService.updateTeamMember(ids.owner2Id, ids.owner1Id, { role: 'staff' });
  assert.equal(demoted.user.role, 'staff');
});

// ============================================================================
// BLACK-BOX TESTS (CAJA NEGRA — EXPRESS ROUTER CONTRACT INVOCATION)
// ============================================================================

test('[Caja Negra] Public pricing contract: POST /api/quote rejects forged total/price, bad guests, and checkOut <= checkIn', async () => {
  const app = createApp();

  const baseQuote = {
    accommodationSlug: 'brisa-marina',
    checkIn: '2027-04-10',
    checkOut: '2027-04-12',
    guests: 2,
  };

  for (const invalidPayload of [
    { ...baseQuote, total: 1 },
    { ...baseQuote, price: 100 },
    { ...baseQuote, guests: 0 },
    { ...baseQuote, guests: -3 },
    { ...baseQuote, guests: 21 },
    { ...baseQuote, checkOut: '2027-04-10' },
    { ...baseQuote, checkOut: '2027-04-09' },
  ]) {
    const res = await invokeAppWithoutSocket(app, {
      method: 'POST',
      url: '/api/quote',
      jsonBody: invalidPayload,
    });
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  }
});

test('[Caja Negra] Public booking contract: POST /api/bookings rejects unaccepted terms, invalid RUT, forged status, and GET /api/bookings/:code denies unauthenticated enumeration', async () => {
  const app = createApp();

  const validPayload = {
    accommodationSlug: 'brisa-marina',
    checkIn: '2027-04-10',
    checkOut: '2027-04-12',
    guests: 2,
    extras: [],
    paymentMode: 'deposit',
    customer: {
      fullName: 'Camila Rojas',
      email: 'camila@ejemplo.cl',
      phone: '+56 9 1234 5678',
    },
    acceptTerms: true,
  };

  const termsRejected = await invokeAppWithoutSocket(app, {
    method: 'POST',
    url: '/api/bookings',
    jsonBody: { ...validPayload, acceptTerms: false },
  });
  assert.equal(termsRejected.statusCode, 400);
  assert.equal(termsRejected.body.error.code, 'VALIDATION_ERROR');

  const rutRejected = await invokeAppWithoutSocket(app, {
    method: 'POST',
    url: '/api/bookings',
    jsonBody: {
      ...validPayload,
      customer: { ...validPayload.customer, rut: '12345678-0' },
    },
  });
  assert.equal(rutRejected.statusCode, 400);
  assert.equal(rutRejected.body.error.code, 'VALIDATION_ERROR');

  const statusForged = await invokeAppWithoutSocket(app, {
    method: 'POST',
    url: '/api/bookings',
    jsonBody: { ...validPayload, status: 'confirmed' },
  });
  assert.equal(statusForged.statusCode, 400);
  assert.equal(statusForged.body.error.code, 'VALIDATION_ERROR');

  // Unauthenticated GET /api/bookings/:code returns 404 without hitting DB or leaking existence
  const noAuth = await invokeAppWithoutSocket(app, {
    method: 'GET',
    url: '/api/bookings/BQ-9A8B7C',
  });
  assert.equal(noAuth.statusCode, 404);
  assert.equal(noAuth.body.error.code, 'NOT_FOUND');

  // Query token bypass attempt (?t=...) must also return 404
  const queryBypass = await invokeAppWithoutSocket(app, {
    method: 'GET',
    url: '/api/bookings/BQ-9A8B7C?t=forgedtoken12345678901234',
  });
  assert.equal(queryBypass.statusCode, 404);
  assert.equal(queryBypass.body.error.code, 'NOT_FOUND');
});

test('[Caja Negra] Admin API contract: auth (401), CSRF (403), uniform login errors, and staff RBAC (403)', async () => {
  const { ids, router } = createAdminStateHarness();

  // 1. Unauthenticated protected GET endpoints -> 401 UNAUTHORIZED
  for (const endpoint of [
    '/api/admin/bookings',
    '/api/admin/payments',
    '/api/admin/emails',
    '/api/admin/profile',
  ]) {
    const res = await invokeAdminApi(router, { method: 'GET', url: endpoint });
    assert.equal(res.statusCode, 401, `${endpoint} should return 401`);
    assert.equal(res.body.error.code, 'UNAUTHORIZED');
  }

  // 2. Mutating requests without X-Requested-With: fetch -> 403 FORBIDDEN
  for (const mutation of [
    {
      method: 'POST',
      url: '/api/admin/auth/login',
      jsonBody: { email: 'riquelmeana214@gmail.com', password: 'OwnerPass2026!' },
    },
    {
      method: 'PATCH',
      url: '/api/admin/profile',
      jsonBody: { fullName: 'Ana Modificada' },
    },
    {
      method: 'POST',
      url: `/api/admin/bookings/${ids.confirmedBookingId}/status`,
      jsonBody: { status: 'completed' },
    },
  ]) {
    const res = await invokeAdminApi(router, mutation);
    assert.equal(res.statusCode, 403, `${mutation.url} without CSRF header should return 403`);
    assert.equal(res.body.error.code, 'FORBIDDEN');
  }

  // 3. Invalid login credentials return uniform 401 error message (no email enumeration)
  const unknownUserRes = await invokeAdminApi(router, {
    method: 'POST',
    url: '/api/admin/auth/login',
    headers: { 'x-requested-with': 'fetch' },
    jsonBody: { email: 'desconocido@ejemplo.cl', password: 'SomePassword123' },
  });
  const wrongPwRes = await invokeAdminApi(router, {
    method: 'POST',
    url: '/api/admin/auth/login',
    headers: { 'x-requested-with': 'fetch' },
    jsonBody: { email: 'riquelmeana214@gmail.com', password: 'WrongPassword!' },
  });
  const inactiveRes = await invokeAdminApi(router, {
    method: 'POST',
    url: '/api/admin/auth/login',
    headers: { 'x-requested-with': 'fetch' },
    jsonBody: { email: 'inactivo@brisas.cl', password: 'InactivePass2026!' },
  });

  for (const res of [unknownUserRes, wrongPwRes, inactiveRes]) {
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.error.code, 'UNAUTHORIZED');
  }
  assert.equal(unknownUserRes.body.error.message, wrongPwRes.body.error.message);
  assert.equal(wrongPwRes.body.error.message, inactiveRes.body.error.message);

  // 4. Staff RBAC restrictions -> 403 FORBIDDEN on owner-only endpoints
  const staffToken = signAdminSessionToken(
    { sub: ids.staffId, email: 'recepcion@brisas.cl', role: 'staff', pv: 'init' },
    TEST_ADMIN_SECRET,
    12
  );
  const staffHeaders = {
    cookie: `${ADMIN_SESSION_COOKIE}=${staffToken}`,
    'x-requested-with': 'fetch',
  };

  const staffTeamGet = await invokeAdminApi(router, {
    method: 'GET',
    url: '/api/admin/team',
    headers: staffHeaders,
  });
  assert.equal(staffTeamGet.statusCode, 403);
  assert.equal(staffTeamGet.body.error.code, 'FORBIDDEN');

  const staffRefundPost = await invokeAdminApi(router, {
    method: 'POST',
    url: `/api/admin/payments/${ids.flowPaymentId}/refund`,
    headers: staffHeaders,
    jsonBody: { reason: 'Intento no autorizado de staff' },
  });
  assert.equal(staffRefundPost.statusCode, 403);
  assert.equal(staffRefundPost.body.error.code, 'FORBIDDEN');
});

test('[Caja Negra] Admin API validation & state-conflict contract: invalid UUID (400), Flow void (409), invalid status transition (409)', async () => {
  const { ids, router } = createAdminStateHarness();

  const ownerToken = signAdminSessionToken(
    { sub: ids.owner1Id, email: 'riquelmeana214@gmail.com', role: 'owner', pv: 'init' },
    TEST_ADMIN_SECRET,
    12
  );
  const ownerHeaders = {
    cookie: `${ADMIN_SESSION_COOKIE}=${ownerToken}`,
    'x-requested-with': 'fetch',
  };

  // Invalid UUID parameters -> 400 VALIDATION_ERROR
  const badBookingUuid = await invokeAdminApi(router, {
    method: 'GET',
    url: '/api/admin/bookings/not-a-valid-uuid',
    headers: ownerHeaders,
  });
  assert.equal(badBookingUuid.statusCode, 400);
  assert.equal(badBookingUuid.body.error.code, 'VALIDATION_ERROR');

  const badPaymentUuid = await invokeAdminApi(router, {
    method: 'POST',
    url: '/api/admin/payments/bad-uuid/void',
    headers: ownerHeaders,
    jsonBody: { reason: 'Motivo válido' },
  });
  assert.equal(badPaymentUuid.statusCode, 400);
  assert.equal(badPaymentUuid.body.error.code, 'VALIDATION_ERROR');

  const badEmailUuid = await invokeAdminApi(router, {
    method: 'GET',
    url: '/api/admin/emails/12345',
    headers: ownerHeaders,
  });
  assert.equal(badEmailUuid.statusCode, 400);
  assert.equal(badEmailUuid.body.error.code, 'VALIDATION_ERROR');

  // Voiding Flow payment -> 409 CANNOT_VOID_FLOW_PAYMENT
  const voidFlowRes = await invokeAdminApi(router, {
    method: 'POST',
    url: `/api/admin/payments/${ids.flowPaymentId}/void`,
    headers: ownerHeaders,
    jsonBody: { reason: 'Intento anular Flow' },
  });
  assert.equal(voidFlowRes.statusCode, 409);
  assert.equal(voidFlowRes.body.error.code, 'CANNOT_VOID_FLOW_PAYMENT');

  // Invalid booking status transitions -> 409 INVALID_STATUS_TRANSITION
  const reopenCancelled = await invokeAdminApi(router, {
    method: 'POST',
    url: `/api/admin/bookings/${ids.cancelledBookingId}/status`,
    headers: ownerHeaders,
    jsonBody: { status: 'confirmed', notifyCustomer: false },
  });
  assert.equal(reopenCancelled.statusCode, 409);
  assert.equal(reopenCancelled.body.error.code, 'INVALID_STATUS_TRANSITION');

  const revertConfirmed = await invokeAdminApi(router, {
    method: 'POST',
    url: `/api/admin/bookings/${ids.confirmedBookingId}/status`,
    headers: ownerHeaders,
    jsonBody: { status: 'pending_payment', notifyCustomer: false },
  });
  assert.equal(revertConfirmed.statusCode, 409);
  assert.equal(revertConfirmed.body.error.code, 'INVALID_STATUS_TRANSITION');
});

// ============================================================================
// HARDENING REGRESSION TESTS (QA REPORT REMEDIATION)
// ============================================================================

test('[Hardening] parseEnv: FLOW_MOCK and AUTH_DEV_BYPASS default to false and ALLOWED_HOSTS_LIST is derived', () => {
  const devEnv = parseEnv({
    NODE_ENV: 'development',
    CLIENT_PUBLIC_URL: 'https://brisashospedaje.vercel.app',
    API_PUBLIC_URL: 'https://api.brisashospedaje.cl',
    BOOKING_SESSION_SECRET: 'booking-dedicated-secret-0123456789',
  });
  assert.equal(devEnv.FLOW_MOCK, false);
  assert.equal(devEnv.AUTH_DEV_BYPASS, false);
  assert.equal(devEnv.BOOKING_SESSION_SECRET, 'booking-dedicated-secret-0123456789');
  assert.ok(devEnv.ALLOWED_HOSTS_LIST.includes('brisashospedaje.vercel.app'));
  assert.ok(devEnv.ALLOWED_HOSTS_LIST.includes('api.brisashospedaje.cl'));

  const vercelPreviewEnv = parseEnv({
    VERCEL: '1',
    VERCEL_ENV: 'preview',
    VERCEL_URL: 'brisas-git-preview.vercel.app',
  });
  assert.equal(vercelPreviewEnv.FLOW_MOCK, false);
  assert.equal(vercelPreviewEnv.AUTH_DEV_BYPASS, false);
  assert.ok(vercelPreviewEnv.ALLOWED_HOSTS_LIST.includes('brisas-git-preview.vercel.app'));
});

test('[Hardening] WhatsApp webhook: HMAC-SHA256 verification, strict Zod payload, and production verify_token guard', async () => {
  const appSecret = 'wa-app-secret-0123456789abcdef';
  const bodyObj = { object: 'whatsapp_business_account', entry: [{ id: 'ent-1', changes: [] }] };
  const rawBuf = Buffer.from(JSON.stringify(bodyObj), 'utf8');
  const validSig = `sha256=${crypto.createHmac('sha256', appSecret).update(rawBuf).digest('hex')}`;

  assert.equal(
    verifyWhatsAppSignature({ rawBody: rawBuf, signatureHeader: validSig, appSecret }),
    true
  );
  assert.equal(
    verifyWhatsAppSignature({
      rawBody: rawBuf,
      signatureHeader: 'sha256=' + '0'.repeat(64),
      appSecret,
    }),
    false
  );
  assert.equal(
    verifyWhatsAppSignature({ rawBody: rawBuf, signatureHeader: validSig, appSecret: '' }),
    false
  );

  // Unconfigured secret -> 503 fail closed
  const unconfiguredApp = express();
  unconfiguredApp.use(
    express.json({
      verify(req, _res, buf) {
        req.rawBody = buf;
      },
    })
  );
  unconfiguredApp.use(
    '/api',
    createChatRouter({
      config: {
        NODE_ENV: 'production',
        WHATSAPP_APP_SECRET: '',
        WHATSAPP_VERIFY_TOKEN: 'brisas-whatsapp-verify-token',
      },
    })
  );
  unconfiguredApp.use(errorHandler);

  const defaultVerifyInProd = await invokeAppWithoutSocket(unconfiguredApp, {
    method: 'GET',
    url: '/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=brisas-whatsapp-verify-token&hub.challenge=ch1',
  });
  assert.equal(defaultVerifyInProd.statusCode, 503);
  assert.equal(defaultVerifyInProd.body.error.code, 'WEBHOOK_NOT_CONFIGURED');

  const unsignedPostRes = await invokeAppWithoutSocket(unconfiguredApp, {
    method: 'POST',
    url: '/api/webhooks/whatsapp',
    jsonBody: bodyObj,
  });
  assert.equal(unsignedPostRes.statusCode, 503);
  assert.equal(unsignedPostRes.body.error.code, 'WEBHOOK_NOT_CONFIGURED');

  // Configured secret -> enforces HMAC and Zod
  const securedApp = express();
  securedApp.use(
    express.json({
      verify(req, _res, buf) {
        req.rawBody = buf;
      },
    })
  );
  securedApp.use(
    '/api',
    createChatRouter({
      config: {
        NODE_ENV: 'production',
        WHATSAPP_APP_SECRET: appSecret,
        WHATSAPP_VERIFY_TOKEN: 'custom-prod-wa-verify-token',
      },
    })
  );
  securedApp.use(errorHandler);

  const validVerifyProd = await invokeAppWithoutSocket(securedApp, {
    method: 'GET',
    url: '/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=custom-prod-wa-verify-token&hub.challenge=ok-99',
  });
  assert.equal(validVerifyProd.statusCode, 200);
  assert.equal(validVerifyProd.body, 'ok-99');

  const badSigPost = await invokeAppWithoutSocket(securedApp, {
    method: 'POST',
    url: '/api/webhooks/whatsapp',
    headers: { 'x-hub-signature-256': `sha256=${'a'.repeat(64)}` },
    jsonBody: bodyObj,
  });
  assert.equal(badSigPost.statusCode, 403);
  assert.equal(badSigPost.body.error.code, 'INVALID_SIGNATURE');

  const validSigBadBody = { ...bodyObj, unexpectedKey: 'nope' };
  const badBodyRaw = Buffer.from(JSON.stringify(validSigBadBody), 'utf8');
  const validSigForBadBody = `sha256=${crypto.createHmac('sha256', appSecret).update(badBodyRaw).digest('hex')}`;
  const strictZodReject = await invokeAppWithoutSocket(securedApp, {
    method: 'POST',
    url: '/api/webhooks/whatsapp',
    headers: { 'x-hub-signature-256': validSigForBadBody },
    jsonBody: validSigBadBody,
  });
  assert.equal(strictZodReject.statusCode, 400);
  assert.equal(strictZodReject.body.error.code, 'VALIDATION_ERROR');

  const validSigPost = await invokeAppWithoutSocket(securedApp, {
    method: 'POST',
    url: '/api/webhooks/whatsapp',
    headers: { 'x-hub-signature-256': validSig },
    jsonBody: bodyObj,
  });
  assert.equal(validSigPost.statusCode, 200);
});

test('[Hardening] Incidents & emails: category enum and CR/LF header injection sanitization', () => {
  const invalidCategory = createIncidentBodySchema.safeParse({
    category: 'categoria_inventada\r\nBcc: evil@attacker.tld',
    customerName: 'Ana\r\nBcc: evil@attacker.tld',
    customerPhone: '+56 9 1234 5678',
    description: 'Se corto la luz en la cabaña 2',
  });
  assert.equal(invalidCategory.success, false);

  const validIncident = createIncidentBodySchema.safeParse({
    category: 'agua_caliente',
    customerName: 'Ana\r\nRiquelme',
    customerPhone: '+56 9 1234 5678',
    description: 'No sale agua caliente en la ducha',
  });
  assert.equal(validIncident.success, true);
  assert.equal(validIncident.data.customerName.includes('\r'), false);
  assert.equal(validIncident.data.customerName.includes('\n'), false);

  const renderedAlert = renderOwnerIncidentAlert({
    ticketCode: 'INC-101\r\nBcc: evil@attacker.tld',
    category: 'otro',
    priority: 'alta',
    customerName: 'Carlos\r\nSubject: Hijacked',
    customerPhone: '+56 9 1234 5678',
    description: 'Prueba alerta',
  });
  assert.equal(renderedAlert.subject.includes('\r'), false);
  assert.equal(renderedAlert.subject.includes('\n'), false);
});

test('[Hardening] enforceHttps: blocks poisoned Host headers and untrusted hosts outside ALLOWED_HOSTS_LIST', () => {
  const mw = createEnforceHttpsMiddleware({
    FORCE_HTTPS: true,
    ALLOWED_HOSTS_LIST: ['brisashospedaje.vercel.app'],
  });

  for (const poisonedHost of ['evil.com@brisashospedaje.vercel.app', 'evil.com/path', 'attacker.tld']) {
    const { req, res } = createMockReqRes({
      method: 'GET',
      url: '/reservar',
      headers: { host: poisonedHost },
      secure: false,
    });
    let nextCalled = false;
    mw(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.error.code, 'INVALID_HOST');
  }

  let redirected = null;
  let okNextCalled = false;
  const { req: okReq, res: okRes } = createMockReqRes({
    method: 'GET',
    url: '/reservar?unit=brisa-marina',
    headers: { host: 'brisashospedaje.vercel.app' },
    secure: false,
  });
  okRes.redirect = (code, target) => {
    redirected = { code, target };
    return okRes;
  };
  mw(okReq, okRes, () => {
    okNextCalled = true;
  });
  assert.equal(okNextCalled, false);
  assert.deepEqual(redirected, {
    code: 308,
    target: 'https://brisashospedaje.vercel.app/reservar?unit=brisa-marina',
  });
});

test('[Hardening] Admin logout revokes session_version server-side and cancellation requires reason', async () => {
  const { ids, state, router } = createAdminStateHarness();

  const loginRes = await invokeAdminApi(router, {
    method: 'POST',
    url: '/api/admin/auth/login',
    headers: { 'x-requested-with': 'fetch' },
    jsonBody: { email: 'riquelmeana214@gmail.com', password: 'OwnerPass2026!' },
  });
  assert.equal(loginRes.statusCode, 200);
  const rawSetCookie = loginRes.res.getHeader('set-cookie')[0];
  assert.ok(rawSetCookie.includes('SameSite=Strict'));
  const sessionCookie = decodeURIComponent(rawSetCookie.split(';')[0]);

  const meBeforeLogout = await invokeAdminApi(router, {
    method: 'GET',
    url: '/api/admin/auth/me',
    headers: { cookie: rawSetCookie.split(';')[0] },
  });
  assert.equal(meBeforeLogout.statusCode, 200);

  const logoutRes = await invokeAdminApi(router, {
    method: 'POST',
    url: '/api/admin/auth/logout',
    headers: {
      cookie: rawSetCookie.split(';')[0],
      'x-requested-with': 'fetch',
    },
  });
  assert.equal(logoutRes.statusCode, 204);
  const ownerRow = state.adminUsers.find((u) => u.id === ids.owner1Id);
  assert.equal(ownerRow.session_version, 2);
  assert.ok(sessionCookie.includes(ADMIN_SESSION_COOKIE));

  // Previously issued cookie must now be rejected (401) because session_version incremented
  const meAfterLogout = await invokeAdminApi(router, {
    method: 'GET',
    url: '/api/admin/auth/me',
    headers: { cookie: rawSetCookie.split(';')[0] },
  });
  assert.equal(meAfterLogout.statusCode, 401);
  assert.equal(meAfterLogout.body.error.code, 'UNAUTHORIZED');

  // Cancelled status requires reason >= 3 chars in backend schema
  assert.equal(
    transitionBookingStatusBodySchema.safeParse({ status: 'cancelled', reason: '' }).success,
    false
  );
  assert.equal(
    transitionBookingStatusBodySchema.safeParse({ status: 'cancelled', reason: 'ab' }).success,
    false
  );
  assert.equal(
    transitionBookingStatusBodySchema.safeParse({
      status: 'cancelled',
      reason: 'Cliente solicitó anulación',
    }).success,
    true
  );
});

test('[Hardening] Admin payment void/refund flags requires_attention when confirmed booking drops below amountDueNow', async () => {
  const { ids, state, adminService } = createAdminStateHarness();
  const actor = { id: ids.owner1Id, email: 'riquelmeana214@gmail.com', role: 'owner' };

  const firstVoid = await adminService.voidPayment(actor, ids.transferPaymentId, {
    reason: 'Ajuste parcial de transferencia',
  });
  assert.equal(firstVoid.booking.totals.amountPaid, 55000);
  assert.equal(firstVoid.booking.requiresAttention, false);

  const secondVoid = await adminService.voidPayment(actor, ids.cashPaymentId, {
    reason: 'Anulación de efectivo: queda bajo abono requerido',
  });
  assert.equal(secondVoid.booking.totals.amountPaid, 30000);
  assert.equal(secondVoid.booking.requiresAttention, true);

  const bookingInState = state.bookings.find((b) => b.id === ids.confirmedBookingId);
  assert.equal(bookingInState.requires_attention, true);
  assert.ok(bookingInState.attention_reason.includes('abono requerido'));
});

test('[Hardening] Cron sweep endpoint enforces Bearer CRON_SECRET and rejects dev secret in production', async () => {
  const executedQueries = [];
  const mockDb = async (sql) => {
    executedQueries.push(sql);
    if (sql.includes("SET status = 'expired'::booking_status")) {
      return { rows: [{ id: '33333333-3333-4333-8333-999999999991' }] };
    }
    if (sql.includes("SET status = 'completed'::booking_status")) {
      return { rows: [{ id: '33333333-3333-4333-8333-999999999992' }] };
    }
    return { rows: [] };
  };

  const unconfiguredProdCron = express();
  unconfiguredProdCron.use(
    '/api',
    createCronRouter({
      dbQuery: mockDb,
      runTx: (fn) => fn({ query: mockDb }),
      config: { NODE_ENV: 'production', CRON_SECRET: 'dev-cron-secret' },
    })
  );
  unconfiguredProdCron.use(errorHandler);

  const res503 = await invokeAppWithoutSocket(unconfiguredProdCron, {
    method: 'GET',
    url: '/api/cron/sweep',
    headers: { authorization: 'Bearer dev-cron-secret' },
  });
  assert.equal(res503.statusCode, 503);
  assert.equal(res503.body.error.code, 'CRON_NOT_CONFIGURED');

  const prodCronApp = express();
  prodCronApp.use(
    '/api',
    createCronRouter({
      dbQuery: mockDb,
      runTx: (fn) => fn({ query: mockDb }),
      config: { NODE_ENV: 'production', CRON_SECRET: 'prod-cron-secret-987654321' },
    })
  );
  prodCronApp.use(errorHandler);

  const res401 = await invokeAppWithoutSocket(prodCronApp, {
    method: 'GET',
    url: '/api/cron/sweep',
    headers: { authorization: 'Bearer wrong-token' },
  });
  assert.equal(res401.statusCode, 401);

  const res200 = await invokeAppWithoutSocket(prodCronApp, {
    method: 'GET',
    url: '/api/cron/sweep',
    headers: { authorization: 'Bearer prod-cron-secret-987654321' },
  });
  assert.equal(res200.statusCode, 200);
  assert.equal(res200.body.ok, true);
  assert.equal(res200.body.expiredCount, 1);
  assert.equal(res200.body.completedCount, 1);
  assert.ok(executedQueries.some((sql) => sql.includes('booking_expired')));
  assert.ok(executedQueries.some((sql) => sql.includes('booking_completed')));
});

test('[Hardening] bookingCookie tokens verify strictly against dedicated BOOKING_SESSION_SECRET', () => {
  const token = createSignedBookingSessionToken(
    'BQ-HARD01',
    'hash-value-001',
    'dedicated-booking-secret-123456'
  );
  assert.equal(
    verifySignedBookingSessionToken(
      'BQ-HARD01',
      'hash-value-001',
      token,
      'dedicated-booking-secret-123456'
    ),
    true
  );
  assert.equal(
    verifySignedBookingSessionToken(
      'BQ-HARD01',
      'hash-value-001',
      token,
      'different-flow-secret-654321'
    ),
    false
  );
});
