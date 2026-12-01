import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import {
  ADMIN_SESSION_COOKIE,
  clearAdminSessionCookie,
  extractAdminSessionToken,
  getPasswordVersion,
  hashAdminPassword,
  setAdminSessionCookie,
  signAdminSessionToken,
  verifyAdminPassword,
  verifyAdminSessionToken,
} from '../src/lib/adminAuth.js';
import { csrfGuard } from '../src/middleware/csrfGuard.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createRequireAdmin, requireOwner } from '../src/middleware/requireAdmin.js';
import { createAdminRouter } from '../src/modules/admin/admin.routes.js';
import {
  changePasswordBodySchema,
  createManualPaymentBodySchema,
  createTeamMemberBodySchema,
  devLoginBodySchema,
  listBookingsQuerySchema,
  listEmailsQuerySchema,
  listPaymentsQuerySchema,
  loginBodySchema,
  paymentReasonBodySchema,
  resendBookingEmailBodySchema,
  retryEmailBodySchema,
  sendCustomEmailBodySchema,
  transitionBookingStatusBodySchema,
  updateBookingNotesBodySchema,
  updateProfileBodySchema,
  updateTeamMemberBodySchema,
  uuidParamsSchema,
} from '../src/modules/admin/admin.schemas.js';
import { createAdminService } from '../src/modules/admin/admin.service.js';
import {
  BOOKING_STATUS_META,
  canTransitionBookingStatus,
  getAllowedNextStatuses,
} from '../src/modules/admin/bookingStatus.js';
import { createEmailService } from '../src/modules/emails/email.service.js';
import { renderAdminCustomMessage } from '../src/modules/emails/templates/adminCustomMessage.js';
import { renderCustomerBookingCancelled } from '../src/modules/emails/templates/customerBookingCancelled.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEST_SECRET = 'test-admin-session-secret-0123456789';

function createMockReqRes({
  method = 'GET',
  url = '/admin/auth/me',
  headers = {},
  body = undefined,
  query = {},
  params = {},
  secure = false,
} = {}) {
  const normalizedHeaders = {};
  for (const [k, v] of Object.entries(headers)) {
    normalizedHeaders[k.toLowerCase()] = v;
  }

  const req = {
    method,
    url,
    originalUrl: `/api${url}`,
    path: url.split('?')[0],
    headers: normalizedHeaders,
    body,
    query,
    params,
    ip: '127.0.0.1',
    app: { get: () => false },
    secure,
    socket: { encrypted: secure, remoteAddress: '127.0.0.1' },
    id: 'req-admin-test',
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
    end() {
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

function invokeRouter(router, { method = 'GET', url = '/admin/auth/me', headers = {}, body = undefined } = {}) {
  return new Promise((resolve) => {
    const { req, res } = createMockReqRes({ method, url, headers, body });
    const origJson = res.json.bind(res);
    const origEnd = res.end.bind(res);

    res.json = (payload) => {
      const out = origJson(payload);
      resolve({ req, res, statusCode: res.statusCode, body: res.body });
      return out;
    };
    res.end = () => {
      const out = origEnd();
      resolve({ req, res, statusCode: res.statusCode, body: res.body });
      return out;
    };

    router.handle(req, res, (err) => {
      if (err) {
        errorHandler(err, req, res, () => {});
        if (!res.isEnded()) {
          resolve({ req, res, statusCode: res.statusCode, body: res.body });
        }
        return;
      }
      resolve({ req, res, statusCode: res.statusCode, body: res.body });
    });
  });
}

test('hashAdminPassword & verifyAdminPassword use scrypt format, random salt, and timing-safe checks', () => {
  const hash1 = hashAdminPassword('BrisasAdmin2026!');
  const hash2 = hashAdminPassword('BrisasAdmin2026!');

  assert.notEqual(hash1, hash2);
  assert.match(hash1, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.equal(verifyAdminPassword('BrisasAdmin2026!', hash1), true);
  assert.equal(verifyAdminPassword('BrisasAdmin2026!', hash2), true);
  assert.equal(verifyAdminPassword('WrongPassword!', hash1), false);
  assert.equal(verifyAdminPassword('', hash1), false);

  const tamperedHash = `${hash1.slice(0, -1)}${hash1.endsWith('0') ? '1' : '0'}`;
  assert.equal(verifyAdminPassword('BrisasAdmin2026!', tamperedHash), false);
  assert.equal(verifyAdminPassword('BrisasAdmin2026!', 'bcrypt$invalid$hash'), false);
  assert.equal(verifyAdminPassword('BrisasAdmin2026!', null), false);
});

test('admin session tokens sign, verify, reject tampering/expiry, and configure secure cookies', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const token = signAdminSessionToken(
    { sub: userId, email: 'RiquelmeAna214@gmail.com', role: 'owner', pv: 'init' },
    TEST_SECRET,
    12
  );

  const decoded = verifyAdminSessionToken(token, TEST_SECRET);
  assert.ok(decoded);
  assert.equal(decoded.sub, userId);
  assert.equal(decoded.email, 'riquelmeana214@gmail.com');
  assert.equal(decoded.role, 'owner');
  assert.equal(decoded.pv, 'init');

  assert.equal(verifyAdminSessionToken(token, 'another-secret-key-0123456789'), null);
  const [payloadPart, sigPart] = token.split('.');
  const flippedPayload = Buffer.from(
    JSON.stringify({ ...decoded, role: 'staff' }),
    'utf8'
  ).toString('base64url');
  assert.equal(verifyAdminSessionToken(`${flippedPayload}.${sigPart}`, TEST_SECRET), null);
  const corruptedChar = sigPart.endsWith('A') ? 'B' : 'A';
  assert.equal(
    verifyAdminSessionToken(`${payloadPart}.${sigPart.slice(0, -1)}${corruptedChar}`, TEST_SECRET),
    null
  );

  const expiredToken = signAdminSessionToken(
    { sub: userId, email: 'ana@brisas.cl', role: 'owner', pv: 'init' },
    TEST_SECRET,
    -1
  );
  assert.equal(verifyAdminSessionToken(expiredToken, TEST_SECRET), null);

  const { req: prodReq, res: prodRes } = createMockReqRes();
  setAdminSessionCookie(prodReq, prodRes, token, {
    NODE_ENV: 'production',
    FORCE_HTTPS: true,
    ADMIN_SESSION_HOURS: 12,
  });
  const prodCookie = prodRes.getHeader('set-cookie')[0];
  assert.ok(prodCookie.startsWith(`${ADMIN_SESSION_COOKIE}=`));
  assert.ok(prodCookie.includes('Path=/api/admin'));
  assert.ok(prodCookie.includes('HttpOnly'));
  assert.ok(prodCookie.includes('SameSite=Strict'));
  assert.ok(prodCookie.includes('Secure'));

  const extracted = extractAdminSessionToken({
    headers: { cookie: prodCookie.split(';')[0] },
  });
  assert.equal(extracted, token);

  const { req: devReq, res: devRes } = createMockReqRes({ secure: false });
  setAdminSessionCookie(devReq, devRes, token, {
    NODE_ENV: 'development',
    FORCE_HTTPS: false,
    ADMIN_SESSION_HOURS: 6,
  });
  const devCookie = devRes.getHeader('set-cookie')[0];
  assert.ok(devCookie.includes('Max-Age=21600'));
  assert.ok(devCookie.includes('HttpOnly'));
  assert.ok(!devCookie.includes('Secure'));

  const { res: clearRes } = createMockReqRes();
  clearAdminSessionCookie(prodReq, clearRes, { NODE_ENV: 'production', FORCE_HTTPS: true });
  const clearedCookie = clearRes.getHeader('set-cookie')[0];
  assert.ok(clearedCookie.includes('Max-Age=0'));
  assert.ok(clearedCookie.includes('Path=/api/admin'));
  assert.ok(clearedCookie.includes('Secure'));
});

test('booking status state machine enforces exact transitions and metadata', () => {
  assert.deepEqual(getAllowedNextStatuses('pending_payment'), ['confirmed', 'cancelled', 'expired']);
  assert.deepEqual(getAllowedNextStatuses('expired'), ['confirmed', 'pending_payment', 'cancelled']);
  assert.deepEqual(getAllowedNextStatuses('confirmed'), ['completed', 'cancelled']);
  assert.deepEqual(getAllowedNextStatuses('cancelled'), []);
  assert.deepEqual(getAllowedNextStatuses('completed'), []);

  assert.equal(canTransitionBookingStatus('pending_payment', 'confirmed'), true);
  assert.equal(canTransitionBookingStatus('expired', 'pending_payment'), true);
  assert.equal(canTransitionBookingStatus('confirmed', 'completed'), true);
  assert.equal(canTransitionBookingStatus('cancelled', 'confirmed'), false);
  assert.equal(canTransitionBookingStatus('completed', 'cancelled'), false);
  assert.equal(canTransitionBookingStatus('confirmed', 'pending_payment'), false);
  assert.equal(canTransitionBookingStatus('confirmed', 'confirmed'), false);
  assert.equal(canTransitionBookingStatus('unknown', 'confirmed'), false);
  assert.equal(BOOKING_STATUS_META.cancelled.isTerminal, true);
  assert.equal(BOOKING_STATUS_META.confirmed.occupiesDates, true);
});

test('strict admin Zod schemas accept valid inputs and reject extra/forged keys', () => {
  const validUuid = '11111111-1111-4111-8111-111111111111';

  assert.equal(uuidParamsSchema.safeParse({ id: validUuid }).success, true);
  assert.equal(uuidParamsSchema.safeParse({ id: 'not-a-uuid' }).success, false);
  assert.equal(uuidParamsSchema.safeParse({ id: validUuid, extra: 1 }).success, false);

  assert.equal(
    loginBodySchema.safeParse({ email: 'Ana@Ejemplo.CL', password: 'secret' }).success,
    true
  );
  assert.equal(
    loginBodySchema.safeParse({ email: 'ana@ejemplo.cl', password: 'secret', role: 'owner' }).success,
    false
  );

  assert.equal(devLoginBodySchema.safeParse({}).success, true);
  assert.equal(devLoginBodySchema.safeParse({ role: 'owner' }).success, false);

  assert.equal(
    updateProfileBodySchema.safeParse({ fullName: 'Ana', phone: '+56 9 1111 2222' }).success,
    true
  );
  assert.equal(
    updateProfileBodySchema.safeParse({ fullName: 'Ana', role: 'owner', isActive: true }).success,
    false
  );

  assert.equal(
    changePasswordBodySchema.safeParse({
      currentPassword: 'old-password',
      newPassword: 'new-password-123',
    }).success,
    true
  );
  assert.equal(
    changePasswordBodySchema.safeParse({
      currentPassword: 'old',
      newPassword: 'short',
    }).success,
    false
  );

  assert.equal(
    createTeamMemberBodySchema.safeParse({
      email: 'staff@brisas.cl',
      role: 'staff',
      password: 'StaffPassword2026!',
    }).success,
    true
  );
  assert.equal(
    createTeamMemberBodySchema.safeParse({
      email: 'staff@brisas.cl',
      role: 'superadmin',
      password: 'StaffPassword2026!',
    }).success,
    false
  );

  assert.equal(
    updateTeamMemberBodySchema.safeParse({ role: 'owner', isActive: true }).success,
    true
  );
  assert.equal(
    updateTeamMemberBodySchema.safeParse({ passwordHash: 'scrypt$...' }).success,
    false
  );

  const parsedList = listBookingsQuerySchema.parse({
    status: '',
    attention: 'true',
    page: '2',
    pageSize: '25',
  });
  assert.equal(parsedList.status, undefined);
  assert.equal(parsedList.attention, true);
  assert.equal(parsedList.page, 2);
  assert.equal(listBookingsQuerySchema.safeParse({ sortBy: 'password_hash' }).success, false);

  assert.equal(
    updateBookingNotesBodySchema.safeParse({ adminNotes: 'Llega tarde', requiresAttention: false })
      .success,
    true
  );
  assert.equal(
    updateBookingNotesBodySchema.safeParse({ totalAmount: 0 }).success,
    false
  );

  assert.equal(
    transitionBookingStatusBodySchema.safeParse({ status: 'confirmed', notifyCustomer: false })
      .success,
    true
  );
  assert.equal(
    transitionBookingStatusBodySchema.safeParse({ status: 'confirmed', amountPaid: 999 }).success,
    false
  );

  assert.equal(
    createManualPaymentBodySchema.safeParse({ provider: 'transfer', amount: 45000 }).success,
    true
  );
  assert.equal(
    createManualPaymentBodySchema.safeParse({ provider: 'flow', amount: 45000 }).success,
    false
  );

  assert.equal(
    resendBookingEmailBodySchema.safeParse({ template: 'customer_booking_confirmed' }).success,
    true
  );
  assert.equal(
    resendBookingEmailBodySchema.safeParse({ template: 'owner_incident_alert' }).success,
    false
  );

  assert.equal(listPaymentsQuerySchema.safeParse({ provider: 'cash', status: 'paid' }).success, true);
  assert.equal(listPaymentsQuerySchema.safeParse({ extra: 'x' }).success, false);

  assert.equal(paymentReasonBodySchema.safeParse({ reason: 'Duplicado' }).success, true);
  assert.equal(paymentReasonBodySchema.safeParse({ reason: 'ok' }).success, false);

  assert.equal(listEmailsQuerySchema.safeParse({ status: 'failed', bookingId: validUuid }).success, true);
  assert.equal(listEmailsQuerySchema.safeParse({ foo: 'bar' }).success, false);

  const customMail = sendCustomEmailBodySchema.parse({
    toEmail: 'Huesped@Ejemplo.CL',
    subject: 'Hola\r\nBcc: attacker@evil.com',
    message: 'Nos vemos el viernes a las 15:00 hrs.',
  });
  assert.equal(customMail.toEmail, 'huesped@ejemplo.cl');
  assert.equal(customMail.subject.includes('\r'), false);
  assert.equal(customMail.subject.includes('\n'), false);

  assert.equal(retryEmailBodySchema.safeParse({}).success, true);
  assert.equal(retryEmailBodySchema.safeParse({ force: true }).success, false);
});

test('csrfGuard enforces X-Requested-With: fetch and application/json on non-empty mutations', async () => {
  const { req: getReq, res: getRes } = createMockReqRes({ method: 'GET' });
  const getResult = await runMiddleware(csrfGuard, getReq, getRes);
  assert.equal(getResult.nextCalled, true);

  const { req: missingHeaderReq, res: missingHeaderRes } = createMockReqRes({
    method: 'POST',
    headers: { 'content-type': 'application/json', 'content-length': '2' },
    body: {},
  });
  const missingRes = await runMiddleware(csrfGuard, missingHeaderReq, missingHeaderRes);
  assert.equal(missingRes.nextCalled, false);
  assert.equal(missingRes.err.statusCode, 403);
  assert.equal(missingRes.err.code, 'FORBIDDEN');

  const { req: emptyLogoutReq, res: emptyLogoutRes } = createMockReqRes({
    method: 'POST',
    headers: { 'x-requested-with': 'Fetch' },
  });
  const emptyLogoutResult = await runMiddleware(csrfGuard, emptyLogoutReq, emptyLogoutRes);
  assert.equal(emptyLogoutResult.nextCalled, true);

  const { req: textBodyReq, res: textBodyRes } = createMockReqRes({
    method: 'PATCH',
    headers: {
      'x-requested-with': 'fetch',
      'content-type': 'text/plain',
      'content-length': '15',
    },
    body: { fullName: 'X' },
  });
  const textBodyResult = await runMiddleware(csrfGuard, textBodyReq, textBodyRes);
  assert.equal(textBodyResult.nextCalled, false);
  assert.equal(textBodyResult.err.statusCode, 403);
  assert.equal(textBodyResult.err.code, 'FORBIDDEN');

  const { req: validPostReq, res: validPostRes } = createMockReqRes({
    method: 'POST',
    headers: {
      'x-requested-with': 'fetch',
      'content-type': 'application/json; charset=utf-8',
      'content-length': '20',
    },
    body: { email: 'a@b.cl' },
  });
  const validRes = await runMiddleware(csrfGuard, validPostReq, validPostRes);
  assert.equal(validRes.nextCalled, true);
});

test('requireAdmin and requireOwner enforce session integrity, pv rotation, active status, and RBAC', async () => {
  const ownerId = '11111111-1111-4111-8111-111111111111';
  const staffId = '22222222-2222-4222-8222-222222222222';
  const passwordUpdatedAt = new Date('2026-12-01T12:00:00.000Z');

  const users = new Map([
    [
      ownerId,
      {
        id: ownerId,
        email: 'riquelmeana214@gmail.com',
        full_name: 'Ana Riquelme',
        picture_url: null,
        role: 'owner',
        is_active: true,
        phone: '+56 9 6250 5955',
        job_title: 'Propietaria',
        notes: null,
        password_hash: 'SECRET_MUST_NOT_LEAK',
        password_updated_at: passwordUpdatedAt,
        last_login_at: null,
        created_at: new Date(),
        updated_at: new Date(),
      },
    ],
    [
      staffId,
      {
        id: staffId,
        email: 'recepcion@brisas.cl',
        full_name: 'Recepción',
        picture_url: null,
        role: 'staff',
        is_active: true,
        phone: null,
        job_title: 'Staff',
        notes: null,
        password_updated_at: null,
        last_login_at: null,
        created_at: new Date(),
        updated_at: new Date(),
      },
    ],
  ]);

  const requireAdmin = createRequireAdmin({
    config: { ADMIN_SESSION_SECRET: TEST_SECRET },
    dbQuery: async (_sql, [id]) => {
      const user = users.get(id);
      if (!user) return { rows: [] };
      const { password_hash: _ignored, ...safeRow } = user;
      return { rows: [safeRow] };
    },
  });

  // Missing cookie -> 401
  const noCookie = createMockReqRes();
  const r1 = await runMiddleware(requireAdmin, noCookie.req, noCookie.res);
  assert.equal(r1.err.statusCode, 401);
  assert.equal(r1.err.code, 'UNAUTHORIZED');

  // Valid owner token with matching pv -> passes & attaches req.admin without password_hash
  const ownerToken = signAdminSessionToken(
    {
      sub: ownerId,
      email: 'riquelmeana214@gmail.com',
      role: 'owner',
      pv: getPasswordVersion(passwordUpdatedAt),
    },
    TEST_SECRET,
    12
  );
  const validOwner = createMockReqRes({
    headers: { cookie: `${ADMIN_SESSION_COOKIE}=${ownerToken}` },
  });
  const r2 = await runMiddleware(requireAdmin, validOwner.req, validOwner.res);
  assert.equal(r2.nextCalled, true);
  assert.equal(validOwner.req.admin.id, ownerId);
  assert.equal(validOwner.req.admin.passwordHash, undefined);
  assert.equal(validOwner.req.admin.password_hash, undefined);

  const ownerCheck = await runMiddleware(requireOwner, validOwner.req, validOwner.res);
  assert.equal(ownerCheck.nextCalled, true);

  // Stale pv after password rotation -> 401
  const staleToken = signAdminSessionToken(
    { sub: ownerId, email: 'riquelmeana214@gmail.com', role: 'owner', pv: 'init' },
    TEST_SECRET,
    12
  );
  const staleReq = createMockReqRes({
    headers: { cookie: `${ADMIN_SESSION_COOKIE}=${staleToken}` },
  });
  const r3 = await runMiddleware(requireAdmin, staleReq.req, staleReq.res);
  assert.equal(r3.err.statusCode, 401);

  // Inactive user -> 401
  users.get(staffId).is_active = false;
  const staffToken = signAdminSessionToken(
    { sub: staffId, email: 'recepcion@brisas.cl', role: 'staff', pv: 'init' },
    TEST_SECRET,
    12
  );
  const inactiveReq = createMockReqRes({
    headers: { cookie: `${ADMIN_SESSION_COOKIE}=${staffToken}` },
  });
  const r4 = await runMiddleware(requireAdmin, inactiveReq.req, inactiveReq.res);
  assert.equal(r4.err.statusCode, 401);

  // Active staff fails requireOwner -> 403
  users.get(staffId).is_active = true;
  const activeStaff = createMockReqRes({
    headers: { cookie: `${ADMIN_SESSION_COOKIE}=${staffToken}` },
  });
  await runMiddleware(requireAdmin, activeStaff.req, activeStaff.res);
  const staffOwnerCheck = await runMiddleware(requireOwner, activeStaff.req, activeStaff.res);
  assert.equal(staffOwnerCheck.err.statusCode, 403);
  assert.equal(staffOwnerCheck.err.code, 'FORBIDDEN');
});

test('customerBookingCancelled and adminCustomMessage templates render safely with XSS escaping', () => {
  const cancelled = renderCustomerBookingCancelled({
    code: 'BQ-9X2K1M',
    accommodationName: 'Cabaña Sol Poniente',
    locationName: 'Complejo Av. Francia',
    locationAddress: 'Av. Francia 0149, El Quisco',
    checkIn: '2027-02-10',
    checkOut: '2027-02-13',
    nights: 3,
    guests: 4,
    customerName: 'Camila <script>alert(1)</script>',
    totalAmount: 210000,
    amountPaid: 105000,
    cancellationReason: 'Cambio de fecha <img src=x onerror=alert(2)>',
    cancellationText: 'Cancelación con 7+ días: 100% devolución.',
  });

  assert.ok(cancelled.subject.includes('BQ-9X2K1M'));
  assert.ok(cancelled.html.includes('Cabaña Sol Poniente'));
  assert.ok(cancelled.html.includes('$105.000 CLP'));
  assert.equal(cancelled.html.includes('<script>alert(1)</script>'), false);
  assert.equal(cancelled.html.includes('<img src=x onerror=alert(2)>'), false);
  assert.ok(cancelled.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(cancelled.text.includes('BQ-9X2K1M'));

  const custom = renderAdminCustomMessage({
    subject: 'Instrucciones de llegada\r\nInjected: Header',
    message: 'Hola!\nTu clave es 1234.\n<script>xss()</script>',
    recipientName: '<b>Rodrigo</b>',
    bookingCode: 'BQ-112233',
    accommodationName: 'Casa Independiente',
    senderName: 'Ana <script>x</script>',
  });

  assert.equal(custom.subject.includes('\r'), false);
  assert.equal(custom.subject.includes('\n'), false);
  assert.equal(custom.html.includes('<script>'), false);
  assert.ok(custom.html.includes('&lt;script&gt;xss()&lt;/script&gt;'));
  assert.ok(custom.html.includes('&lt;b&gt;Rodrigo&lt;/b&gt;'));
  assert.ok(custom.text.includes('BQ-112233'));
});

test('emailService persists html_body & text_body and registers new templates', async () => {
  const inserted = [];
  const jsonTransport = nodemailer.createTransport({ jsonTransport: true });
  const emailService = createEmailService({
    dbQuery: async (sql, params) => {
      if (sql.includes('INSERT INTO email_logs')) {
        const id = `log-${inserted.length + 1}`;
        inserted.push({ sql, params, id });
        return { rows: [{ id }] };
      }
      return { rows: [] };
    },
    getTransporter: () => jsonTransport,
    config: {
      EMAIL_ENABLED: true,
      MAIL_FROM: 'Brisas <riquelmeana214@gmail.com>',
      OWNER_NOTIFICATION_EMAIL: 'riquelmeana214@gmail.com',
      CLIENT_PUBLIC_URL: 'http://localhost:5173',
    },
  });

  const customRes = await emailService.sendAdminCustomEmail({
    toEmail: 'huesped@ejemplo.cl',
    subject: 'Bienvenida a Brisas',
    message: 'Check-in desde las 15:00 hrs.',
    bookingId: '33333333-3333-4333-8333-333333333333',
    bookingCode: 'BQ-123456',
    adminUserId: '11111111-1111-4111-8111-111111111111',
  });

  assert.equal(customRes.status, 'sent');
  assert.equal(customRes.logId, 'log-1');
  assert.ok(inserted[0].sql.includes('html_body, text_body'));
  assert.ok(inserted[0].params[5].includes('Check-in desde las 15:00 hrs.'));
  assert.ok(inserted[0].params[6].includes('Check-in desde las 15:00 hrs.'));
});

test('admin router and service enforce auth, dev-login blocking, password rotation, team protection, payments & emails without sockets', async () => {
  const ownerId = '11111111-1111-4111-8111-111111111111';
  const staffId = '22222222-2222-4222-8222-222222222222';
  const bookingId = '33333333-3333-4333-8333-333333333333';
  const flowPaymentId = '44444444-4444-4444-8444-444444444444';
  const manualPaymentId = '55555555-5555-4555-8555-555555555555';
  const emailLogId = '66666666-6666-4666-8666-666666666666';

  const state = {
    adminUsers: [
      {
        id: ownerId,
        email: 'riquelmeana214@gmail.com',
        full_name: 'Ana Riquelme',
        picture_url: null,
        role: 'owner',
        is_active: true,
        phone: '+56 9 6250 5955',
        job_title: 'Propietaria',
        notes: null,
        password_hash: hashAdminPassword('BrisasAdmin2026!'),
        password_updated_at: null,
        last_login_at: null,
        created_at: new Date(),
        updated_at: new Date(),
      },
      {
        id: staffId,
        email: 'staff@brisas.cl',
        full_name: 'Staff',
        picture_url: null,
        role: 'staff',
        is_active: true,
        phone: null,
        job_title: 'Recepción',
        notes: null,
        password_hash: hashAdminPassword('StaffSecret2026!'),
        password_updated_at: null,
        last_login_at: null,
        created_at: new Date(),
        updated_at: new Date(),
      },
    ],
    booking: {
      id: bookingId,
      code: 'BQ-7K3M9P',
      customer_id: '77777777-7777-4777-8777-777777777777',
      accommodation_id: '88888888-8888-4888-8888-888888888888',
      accommodation_slug: 'brisa-marina',
      accommodation_name: 'Cabaña Brisa Marina',
      accommodation_type: 'cabin',
      location_id: '99999999-9999-4999-8999-999999999999',
      location_slug: 'complejo-av-francia',
      location_name: 'Complejo Av. Francia',
      location_address: 'Av. Francia 0149, El Quisco',
      cover_image: '/img/cabana-habitacion2.jpg',
      check_in: '2027-02-10',
      check_out: '2027-02-12',
      nights: 2,
      guests: 2,
      status: 'pending_payment',
      source: 'web',
      payment_mode: 'deposit',
      contact_name: 'Marcela Gómez',
      contact_email: 'marcela@ejemplo.cl',
      contact_phone: '+56 9 1234 5678',
      contact_rut: '12345678-5',
      customer_notes: null,
      admin_notes: null,
      currency: 'CLP',
      lodging_total: 90000,
      extras_total: 0,
      discount_total: 0,
      total_amount: 90000,
      deposit_percent: 50,
      amount_due_now: 45000,
      amount_paid: 0,
      price_breakdown: {},
      access_token_hash: 'old-hash',
      expires_at: new Date(Date.now() + 1800_000),
      confirmed_at: null,
      cancelled_at: null,
      cancellation_reason: null,
      expired_at: null,
      completed_at: null,
      requires_attention: false,
      attention_reason: null,
      created_at: new Date(),
      updated_at: new Date(),
    },
    payments: [
      {
        id: flowPaymentId,
        booking_id: bookingId,
        provider: 'flow',
        status: 'paid',
        amount: 45000,
        currency: 'CLP',
        commerce_order: 'BQ-7K3M9P-1',
        flow_token: 'ftok-1',
        flow_order: 1001,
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
        id: manualPaymentId,
        booking_id: bookingId,
        provider: 'transfer',
        status: 'paid',
        amount: 45000,
        currency: 'CLP',
        commerce_order: null,
        flow_token: null,
        flow_order: null,
        flow_status: null,
        payment_url: null,
        method_detail: 'Transferencia bancaria',
        reference: 'TRF-999',
        notes: null,
        paid_at: new Date(),
        registered_by_admin_id: ownerId,
        created_at: new Date(),
        updated_at: new Date(),
      },
    ],
    events: [],
    emails: [
      {
        id: emailLogId,
        booking_id: bookingId,
        booking_code: 'BQ-7K3M9P',
        customer_name: 'Marcela Gómez',
        template: 'admin_custom_message',
        to_email: 'marcela@ejemplo.cl',
        subject: 'Recordatorio',
        status: 'failed',
        dedupe_key: null,
        provider_message_id: null,
        error: 'Temporary SMTP glitch',
        metadata: {},
        html_body: '<p>Recordatorio</p>',
        text_body: 'Recordatorio',
        sent_at: null,
        created_at: new Date(),
      },
    ],
  };

  async function mockQuery(sql, params = []) {
    if (sql.includes('FROM app_settings')) {
      return { rows: [] };
    }
    if (sql.includes('FROM admin_users') && sql.includes('WHERE email = $1')) {
      const found = state.adminUsers.find((u) => u.email === String(params[0]).toLowerCase());
      return { rows: found ? [{ ...found }] : [] };
    }
    if (sql.includes('FROM admin_users') && sql.includes('WHERE id = $1')) {
      const found = state.adminUsers.find((u) => u.id === params[0]);
      return { rows: found ? [{ ...found }] : [] };
    }
    if (sql.includes('FROM admin_users') && sql.includes("WHERE role = 'owner'::admin_role")) {
      return { rows: state.adminUsers.filter((u) => u.role === 'owner' && u.is_active) };
    }
    if (sql.includes('UPDATE admin_users') && sql.includes('password_updated_at = now()')) {
      const found = state.adminUsers.find((u) => u.id === params[0]);
      found.password_hash = params[1];
      found.password_updated_at = new Date(Date.now() + 1000);
      return { rows: [{ ...found }] };
    }
    if (sql.includes('UPDATE admin_users') && sql.includes('last_login_at = now()')) {
      const found = state.adminUsers.find((u) => u.id === params[0]);
      found.last_login_at = new Date();
      return { rows: [{ ...found }] };
    }
    if (sql.includes('FROM bookings b') && sql.includes('WHERE b.id = $1')) {
      return { rows: params[0] === state.booking.id ? [{ ...state.booking }] : [] };
    }
    if (sql.includes('FROM bookings WHERE id = $1')) {
      return { rows: params[0] === state.booking.id ? [{ ...state.booking }] : [] };
    }
    if (sql.includes('FROM booking_extras')) {
      return { rows: [] };
    }
    if (sql.includes('FROM payments p') && sql.includes('WHERE p.booking_id = $1')) {
      return { rows: state.payments.map((p) => ({ ...p })) };
    }
    if (sql.includes('FROM booking_events be')) {
      return { rows: state.events.map((e) => ({ ...e })) };
    }
    if (sql.includes('FROM email_logs') && sql.includes('WHERE booking_id = $1')) {
      return { rows: state.emails.map((e) => ({ ...e })) };
    }
    if (sql.includes('FROM email_logs el') && sql.includes('WHERE el.id = $1')) {
      const found = state.emails.find((e) => e.id === params[0]);
      return { rows: found ? [{ ...found }] : [] };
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
      state.booking.amount_paid = params[1];
      return { rows: [] };
    }
    if (sql.includes('UPDATE payments') && sql.includes('SET status = $2::payment_status')) {
      const found = state.payments.find((p) => p.id === params[0]);
      found.status = params[1];
      found.notes = params[2];
      return { rows: [{ ...found }] };
    }
    if (sql.includes('INSERT INTO booking_events')) {
      state.events.push({
        id: state.events.length + 1,
        booking_id: params[0],
        event_type: params[1],
        from_status: params[2],
        to_status: params[3],
        actor_type: 'admin',
        admin_user_id: params[4],
        data: JSON.parse(params[5]),
        created_at: new Date(),
      });
      return { rows: [] };
    }
    if (sql.includes('UPDATE email_logs')) {
      const found = state.emails.find((e) => e.id === params[0]);
      if (found) {
        if (sql.includes("status = 'sent'")) {
          found.status = 'sent';
          found.provider_message_id = params[1];
          found.error = null;
          found.sent_at = new Date();
        }
      }
      return { rows: [] };
    }
    return { rows: [] };
  }

  const fakeTx = async (fn) => fn({ query: mockQuery });
  const fakeConfig = {
    NODE_ENV: 'test',
    FORCE_HTTPS: false,
    ADMIN_SESSION_SECRET: TEST_SECRET,
    ADMIN_SESSION_HOURS: 12,
    AUTH_DEV_BYPASS: false,
    EMAIL_ENABLED: true,
    SMTP_MODE: 'json',
    SMTP_HOST: 'localhost',
    SMTP_PORT: 1025,
    MAIL_FROM: 'Brisas <riquelmeana214@gmail.com>',
    CLIENT_PUBLIC_URL: 'http://localhost:5173',
  };

  const jsonTransport = nodemailer.createTransport({ jsonTransport: true });
  const emailSvc = createEmailService({
    dbQuery: mockQuery,
    getTransporter: () => jsonTransport,
    config: fakeConfig,
  });

  const adminSvc = createAdminService({
    dbQuery: mockQuery,
    runTx: fakeTx,
    emailService: emailSvc,
    config: fakeConfig,
  });

  const router = createAdminRouter({
    dbQuery: mockQuery,
    config: fakeConfig,
    service: adminSvc,
  });

  // 1. Login sets cookie & security headers
  const loginRes = await invokeRouter(router, {
    method: 'POST',
    url: '/admin/auth/login',
    headers: {
      'x-requested-with': 'fetch',
      'content-type': 'application/json',
      'content-length': '60',
    },
    body: { email: 'riquelmeana214@gmail.com', password: 'BrisasAdmin2026!' },
  });
  assert.equal(loginRes.statusCode, 200);
  assert.equal(loginRes.body.user.role, 'owner');
  assert.equal(loginRes.body.user.passwordHash, undefined);
  assert.equal(loginRes.res.getHeader('cache-control'), 'no-store, private');
  assert.equal(loginRes.res.getHeader('vary'), 'Cookie');
  const setCookieHeader = loginRes.res.getHeader('set-cookie')[0];
  const cookiePair = setCookieHeader.split(';')[0];

  // 2. dev-login blocked with 404 when AUTH_DEV_BYPASS=false
  const devLoginRes = await invokeRouter(router, {
    method: 'POST',
    url: '/admin/auth/dev-login',
    headers: {
      'x-requested-with': 'fetch',
      'content-type': 'application/json',
      'content-length': '2',
    },
    body: {},
  });
  assert.equal(devLoginRes.statusCode, 404);

  // 3. Password change rotates cookie and invalidates old session token
  const pwRes = await invokeRouter(router, {
    method: 'POST',
    url: '/admin/profile/password',
    headers: {
      cookie: cookiePair,
      'x-requested-with': 'fetch',
      'content-type': 'application/json',
      'content-length': '80',
    },
    body: {
      currentPassword: 'BrisasAdmin2026!',
      newPassword: 'NewOwnerPassword2026!',
    },
  });
  assert.equal(pwRes.statusCode, 200);
  assert.equal(pwRes.body.ok, true);
  const rotatedCookiePair = pwRes.res.getHeader('set-cookie')[0].split(';')[0];
  assert.notEqual(rotatedCookiePair, cookiePair);

  // Old cookie must now be rejected with 401!
  const staleMeRes = await invokeRouter(router, {
    method: 'GET',
    url: '/admin/auth/me',
    headers: { cookie: cookiePair },
  });
  assert.equal(staleMeRes.statusCode, 401);

  // Rotated cookie passes
  const freshMeRes = await invokeRouter(router, {
    method: 'GET',
    url: '/admin/auth/me',
    headers: { cookie: rotatedCookiePair },
  });
  assert.equal(freshMeRes.statusCode, 200);
  assert.equal(freshMeRes.body.user.email, 'riquelmeana214@gmail.com');

  // 4. Last active owner & self-demotion protection
  await assert.rejects(
    () => adminSvc.updateTeamMember(ownerId, ownerId, { isActive: false }),
    (err) => err.code === 'CANNOT_DEACTIVATE_SELF' && err.statusCode === 409
  );
  await assert.rejects(
    () => adminSvc.updateTeamMember(ownerId, ownerId, { role: 'staff' }),
    (err) => err.code === 'CANNOT_DEMOTE_SELF' && err.statusCode === 409
  );
  await assert.rejects(
    () => adminSvc.updateTeamMember(staffId, ownerId, { role: 'staff' }),
    (err) => err.code === 'LAST_ACTIVE_OWNER' && err.statusCode === 409
  );

  // 5. Void rejects flow payment, succeeds on manual payment and recalculates amount_paid
  await assert.rejects(
    () =>
      adminSvc.voidPayment(
        { id: ownerId, role: 'owner' },
        flowPaymentId,
        { reason: 'No debe permitir anular Flow' }
      ),
    (err) => err.code === 'CANNOT_VOID_FLOW_PAYMENT' && err.statusCode === 409
  );

  const voidResult = await adminSvc.voidPayment(
    { id: ownerId, role: 'owner' },
    manualPaymentId,
    { reason: 'Transferencia reversada' }
  );
  assert.equal(voidResult.payment.status, 'voided');
  assert.equal(voidResult.booking.totals.amountPaid, 45000);

  // 6. Refund works for Flow payment by owner and recalculates amount_paid to 0
  const refundResult = await adminSvc.refundPayment(
    { id: ownerId, role: 'owner' },
    flowPaymentId,
    { reason: 'Devolución acordada' }
  );
  assert.equal(refundResult.payment.status, 'refunded');
  assert.equal(refundResult.booking.totals.amountPaid, 0);

  // Staff cannot access refund endpoint via router -> 403 FORBIDDEN
  const staffToken = signAdminSessionToken(
    { sub: staffId, email: 'staff@brisas.cl', role: 'staff', pv: 'init' },
    TEST_SECRET,
    12
  );
  const staffRefundRes = await invokeRouter(router, {
    method: 'POST',
    url: `/admin/payments/${flowPaymentId}/refund`,
    headers: {
      cookie: `${ADMIN_SESSION_COOKIE}=${staffToken}`,
      'x-requested-with': 'fetch',
      'content-type': 'application/json',
      'content-length': '30',
    },
    body: { reason: 'Intento de staff' },
  });
  assert.equal(staffRefundRes.statusCode, 403);
  assert.equal(staffRefundRes.body.error.code, 'FORBIDDEN');

  // 7. Retry email updates failed log -> sent
  const retryRes = await invokeRouter(router, {
    method: 'POST',
    url: `/admin/emails/${emailLogId}/retry`,
    headers: {
      cookie: rotatedCookiePair,
      'x-requested-with': 'fetch',
      'content-type': 'application/json',
      'content-length': '2',
    },
    body: {},
  });
  assert.equal(retryRes.statusCode, 200);
  assert.equal(retryRes.body.email.status, 'sent');
  assert.equal(retryRes.body.email.error, null);
});

test('status transition maps Postgres 23P01 exclusion constraint to 409 DATES_UNAVAILABLE', async () => {
  const bookingId = '33333333-3333-4333-8333-333333333333';
  const adminSvc = createAdminService({
    dbQuery: async () => ({ rows: [] }),
    runTx: async (fn) =>
      fn({
        query: async (sql) => {
          if (sql.includes('SELECT * FROM bookings WHERE id = $1 FOR UPDATE')) {
            return {
              rows: [
                {
                  id: bookingId,
                  accommodation_id: '88888888-8888-4888-8888-888888888888',
                  check_in: '2027-02-10',
                  check_out: '2027-02-12',
                  status: 'expired',
                },
              ],
            };
          }
          if (sql.includes('FROM date_blocks')) {
            return { rows: [] };
          }
          if (sql.includes('UPDATE bookings')) {
            const pgErr = new Error('conflicting key value violates exclusion constraint');
            pgErr.code = '23P01';
            throw pgErr;
          }
          return { rows: [] };
        },
      }),
  });

  await assert.rejects(
    () =>
      adminSvc.transitionBookingStatus(
        { id: '11111111-1111-4111-8111-111111111111' },
        bookingId,
        { status: 'confirmed', notifyCustomer: false }
      ),
    (err) => err.statusCode === 409 && err.code === 'DATES_UNAVAILABLE'
  );
});

test('createManualPayment confirms pending_payment booking and triggers confirmation emails', async () => {
  const ownerId = '11111111-1111-4111-8111-111111111111';
  const bookingId = '33333333-3333-4333-8333-333333333333';
  const newPaymentId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  const state = {
    booking: {
      id: bookingId,
      code: 'BQ-MAN123',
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
      check_in: '2027-04-10',
      check_out: '2027-04-12',
      nights: 2,
      guests: 2,
      status: 'pending_payment',
      source: 'web',
      payment_mode: 'deposit',
      contact_name: 'Carlos Muñoz',
      contact_email: 'carlos@ejemplo.cl',
      contact_phone: '+56 9 8888 7777',
      contact_rut: null,
      customer_notes: null,
      admin_notes: null,
      currency: 'CLP',
      lodging_total: 90000,
      extras_total: 0,
      discount_total: 0,
      total_amount: 90000,
      deposit_percent: 50,
      amount_due_now: 45000,
      amount_paid: 0,
      price_breakdown: {},
      access_token_hash: 'initial-hash',
      expires_at: new Date(Date.now() + 1800_000),
      confirmed_at: null,
      cancelled_at: null,
      cancellation_reason: null,
      expired_at: null,
      completed_at: null,
      requires_attention: false,
      attention_reason: null,
      created_at: new Date(),
      updated_at: new Date(),
    },
    payments: [],
    events: [],
    emails: [],
  };

  async function mockQuery(sql, params = []) {
    if (sql.includes('FROM app_settings')) return { rows: [] };
    if (sql.includes('FROM bookings WHERE id = $1')) {
      return { rows: params[0] === bookingId ? [{ ...state.booking }] : [] };
    }
    if (sql.includes('FROM bookings b') && sql.includes('WHERE b.id = $1')) {
      return { rows: params[0] === bookingId ? [{ ...state.booking }] : [] };
    }
    if (sql.includes('FROM booking_extras')) return { rows: [] };
    if (sql.includes('FROM booking_events')) return { rows: [...state.events] };
    if (sql.includes('FROM email_logs') && sql.includes('WHERE booking_id = $1')) {
      return { rows: [...state.emails] };
    }
    if (sql.includes('INSERT INTO payments')) {
      const payment = {
        id: newPaymentId,
        booking_id: params[0],
        provider: params[1],
        status: 'paid',
        amount: params[2],
        currency: 'CLP',
        commerce_order: null,
        flow_token: null,
        flow_order: null,
        flow_status: null,
        payment_url: null,
        method_detail: params[3],
        reference: params[4],
        notes: params[5],
        paid_at: params[6],
        registered_by_admin_id: params[7],
        created_at: new Date(),
        updated_at: new Date(),
      };
      state.payments.push(payment);
      return { rows: [payment] };
    }
    if (sql.includes("WHERE booking_id = $1 AND status = 'paid'::payment_status")) {
      const sum = state.payments
        .filter((p) => p.status === 'paid')
        .reduce((acc, p) => acc + Number(p.amount), 0);
      return { rows: [{ total_paid: sum }] };
    }
    if (sql.startsWith('UPDATE bookings SET amount_paid = $2')) {
      state.booking.amount_paid = params[1];
      return { rows: [] };
    }
    if (sql.includes("SET status = 'confirmed'::booking_status")) {
      state.booking.status = 'confirmed';
      state.booking.confirmed_at = new Date();
      state.booking.expires_at = null;
      return { rows: [] };
    }
    if (sql.includes('UPDATE bookings SET access_token_hash = $1')) {
      state.booking.access_token_hash = params[0];
      return { rows: [] };
    }
    if (sql.includes('INSERT INTO booking_events')) {
      state.events.push({
        id: state.events.length + 1,
        booking_id: params[0],
        event_type: params[1],
        from_status: params[2],
        to_status: params[3],
        actor_type: 'admin',
        admin_user_id: params[4],
        data: JSON.parse(params[5]),
        created_at: new Date(),
      });
      return { rows: [] };
    }
    if (sql.includes('FROM payments') && sql.includes('WHERE')) {
      return { rows: [...state.payments] };
    }
    if (sql.includes('INSERT INTO email_logs')) {
      const id = `email-${state.emails.length + 1}`;
      state.emails.push({
        id,
        booking_id: params[0],
        template: params[1],
        to_email: params[2],
        subject: params[3],
        status: 'sent',
        dedupe_key: params[4] || null,
        metadata: {},
        html_body: params[6] || params[5],
        text_body: params[7] || params[6],
        sent_at: new Date(),
        created_at: new Date(),
      });
      return { rows: [{ id }] };
    }
    return { rows: [] };
  }

  const jsonTransport = nodemailer.createTransport({ jsonTransport: true });
  const emailSvc = createEmailService({
    dbQuery: mockQuery,
    getTransporter: () => jsonTransport,
    config: {
      EMAIL_ENABLED: true,
      MAIL_FROM: 'Brisas <riquelmeana214@gmail.com>',
      OWNER_NOTIFICATION_EMAIL: 'riquelmeana214@gmail.com',
      CLIENT_PUBLIC_URL: 'http://localhost:5173',
    },
  });

  const adminSvc = createAdminService({
    dbQuery: mockQuery,
    runTx: async (fn) => fn({ query: mockQuery }),
    emailService: emailSvc,
    config: {
      ADMIN_SESSION_SECRET: TEST_SECRET,
      ADMIN_SESSION_HOURS: 12,
      CLIENT_PUBLIC_URL: 'http://localhost:5173',
    },
  });

  const result = await adminSvc.createManualPayment(
    { id: ownerId, role: 'owner' },
    bookingId,
    { provider: 'transfer', amount: 45000, reference: 'TRF-2027-01', notes: 'BancoEstado' }
  );

  assert.equal(result.payment.provider, 'transfer');
  assert.equal(result.payment.status, 'paid');
  assert.equal(result.booking.status, 'confirmed');
  assert.equal(result.booking.totals.amountPaid, 45000);
  assert.equal(result.booking.totals.balanceDue, 45000);
  assert.equal(state.events[0].event_type, 'payment_confirmed');
  assert.equal(state.events[0].to_status, 'confirmed');
  assert.equal(state.emails.length, 2);
  assert.equal(state.emails[0].template, 'customer_booking_confirmed');
  assert.equal(state.emails[1].template, 'owner_payment_confirmed');
});

test('createApp mounts /api/admin cleanly without leaking csrfGuard to public routes', async () => {
  const app = createApp();

  const adminRes = await new Promise((resolve) => {
    const { req, res } = createMockReqRes({
      method: 'GET',
      url: '/api/admin/auth/me',
    });
    req.originalUrl = '/api/admin/auth/me';
    res.json = (payload) => {
      res.body = payload;
      resolve({ statusCode: res.statusCode, body: payload, headers: res.headers });
      return res;
    };
    app.handle(req, res, (err) => {
      if (err) errorHandler(err, req, res, () => {});
      resolve({ statusCode: res.statusCode, body: res.body, headers: res.headers });
    });
  });
  assert.equal(adminRes.statusCode, 401);
  assert.equal(adminRes.body.error.code, 'UNAUTHORIZED');
  assert.equal(adminRes.headers.get('cache-control'), 'no-store, private');

  const publicBookingRes = await new Promise((resolve) => {
    const rawJson = JSON.stringify({});
    const streamReq = Readable.from([Buffer.from(rawJson, 'utf8')]);
    const { req: baseReq, res } = createMockReqRes({
      method: 'POST',
      url: '/api/bookings',
      headers: {
        'content-type': 'application/json',
        'content-length': String(Buffer.byteLength(rawJson)),
      },
    });
    const req = Object.assign(streamReq, baseReq);
    req.originalUrl = '/api/bookings';
    res.json = (payload) => {
      res.body = payload;
      resolve({ statusCode: res.statusCode, body: payload });
      return res;
    };
    app.handle(req, res, (err) => {
      if (err) errorHandler(err, req, res, () => {});
      resolve({ statusCode: res.statusCode, body: res.body });
    });
  });
  assert.equal(publicBookingRes.statusCode, 400);
  assert.equal(publicBookingRes.body.error.code, 'VALIDATION_ERROR');
});

test('parseEnv forbids AUTH_DEV_BYPASS in production and vercel.json marks /admin noindex', () => {
  assert.throws(
    () =>
      parseEnv({
        NODE_ENV: 'production',
        FLOW_MOCK: 'false',
        AUTH_DEV_BYPASS: 'true',
        CLIENT_PUBLIC_URL: 'https://brisas.vercel.app',
        API_PUBLIC_URL: 'https://brisas.vercel.app',
      }),
    /AUTH_DEV_BYPASS=true está prohibido/
  );

  const vercelJson = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, '../../vercel.json'), 'utf8')
  );
  const adminHeader = vercelJson.headers.find((h) => h.source === '/admin');
  const adminWildcardHeader = vercelJson.headers.find((h) => h.source === '/admin/(.*)');
  assert.ok(adminHeader);
  assert.ok(adminWildcardHeader);
  assert.deepEqual(adminHeader.headers, [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }]);
  assert.deepEqual(adminWildcardHeader.headers, [
    { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
  ]);
});
