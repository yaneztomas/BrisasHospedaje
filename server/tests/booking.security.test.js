import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import {
  BOOKING_SESSION_COOKIE,
  clearBookingSessionCookie,
  createSignedBookingSessionToken,
  encodeBookingCookieValue,
  extractBookingTokenFromCookie,
  parseCookieHeader,
  setBookingSessionCookie,
  verifySignedBookingSessionToken,
} from '../src/lib/bookingCookie.js';
import { createBookingsRouter } from '../src/modules/bookings/bookings.routes.js';
import { createBookingBodySchema } from '../src/modules/bookings/bookings.schemas.js';
import { buildReturnRedirectUrl } from '../src/modules/payments/payments.routes.js';
import { quoteBodySchema } from '../src/modules/pricing/pricing.schemas.js';

function createHeaderCollector() {
  const headers = new Map();
  return {
    headers,
    append(name, value) {
      const key = name.toLowerCase();
      const prev = headers.get(key);
      if (!prev) headers.set(key, [value]);
      else prev.push(value);
    },
    getHeader(name) {
      const vals = headers.get(name.toLowerCase());
      return vals ? vals : undefined;
    },
    setHeader(name, value) {
      const key = name.toLowerCase();
      headers.set(key, Array.isArray(value) ? value : [value]);
    },
  };
}

test('bookingCookie sets HttpOnly, SameSite=Lax, Secure in production/HTTPS and binds token strictly to booking code', () => {
  const resProd = createHeaderCollector();
  setBookingSessionCookie(
    { headers: {} },
    resProd,
    { code: 'BQ-AAA111', accessToken: 'tok_secret_1234567890' },
    { FORCE_HTTPS: true, NODE_ENV: 'production' }
  );

  const setCookieList = resProd.headers.get('set-cookie');
  assert.equal(setCookieList.length, 1);
  const raw = setCookieList[0];
  assert.ok(raw.startsWith(`${BOOKING_SESSION_COOKIE}=BQ-AAA111.tok_secret_1234567890`));
  assert.ok(raw.includes('Path=/api/bookings'));
  assert.ok(raw.includes('HttpOnly'));
  assert.ok(raw.includes('SameSite=Lax'));
  assert.ok(raw.includes('Secure'));

  const cookiePair = raw.split(';')[0];
  assert.equal(
    extractBookingTokenFromCookie({ headers: { cookie: cookiePair } }, 'BQ-AAA111'),
    'tok_secret_1234567890'
  );
  assert.equal(
    extractBookingTokenFromCookie({ headers: { cookie: cookiePair } }, 'BQ-BBB222'),
    ''
  );

  const resDevHttp = createHeaderCollector();
  setBookingSessionCookie(
    { headers: {}, secure: false, socket: { encrypted: false } },
    resDevHttp,
    { code: 'BQ-AAA111', accessToken: 'tok_dev_123456' },
    { FORCE_HTTPS: false, NODE_ENV: 'development' }
  );
  const devCookie = resDevHttp.headers.get('set-cookie')[0];
  assert.ok(devCookie.includes('HttpOnly'));
  assert.ok(!devCookie.includes('Secure'));

  const resCleared = createHeaderCollector();
  clearBookingSessionCookie(
    { headers: {} },
    resCleared,
    { FORCE_HTTPS: true, NODE_ENV: 'production' }
  );
  assert.ok(resCleared.headers.get('set-cookie')[0].includes('Max-Age=0'));

  const parsed = parseCookieHeader(`other=abc%3D1; ${cookiePair}`);
  assert.equal(parsed.other, 'abc=1');
  assert.equal(parsed[BOOKING_SESSION_COOKIE], encodeBookingCookieValue('BQ-AAA111', 'tok_secret_1234567890'));
});

test('strict Zod schemas reject mass-assignment or forged pricing/payment fields', () => {
  const validBooking = {
    accommodationSlug: 'brisa-marina',
    checkIn: '2027-03-10',
    checkOut: '2027-03-12',
    guests: 2,
    extras: [{ slug: 'piscina', quantity: 1 }],
    paymentMode: 'deposit',
    customer: {
      fullName: 'Lucía Vargas',
      email: 'lucia@ejemplo.cl',
      phone: '+56 9 1234 5678',
    },
    acceptTerms: true,
  };

  assert.equal(createBookingBodySchema.safeParse(validBooking).success, true);

  const forgedBooking = {
    ...validBooking,
    status: 'confirmed',
    amountPaid: 0,
    totalAmount: 1,
    paid: true,
  };
  assert.equal(createBookingBodySchema.safeParse(forgedBooking).success, false);

  const forgedCustomer = {
    ...validBooking,
    customer: {
      ...validBooking.customer,
      role: 'owner',
    },
  };
  assert.equal(createBookingBodySchema.safeParse(forgedCustomer).success, false);

  const forgedQuote = {
    accommodationSlug: 'brisa-marina',
    checkIn: '2027-03-10',
    checkOut: '2027-03-12',
    guests: 2,
    total: 10,
  };
  assert.equal(quoteBodySchema.safeParse(forgedQuote).success, false);
});

test('buildReturnRedirectUrl returns only clean relative paths without payment flags or tokens', () => {
  assert.equal(
    buildReturnRedirectUrl({ result: 'paid', booking: { code: 'BQ-7K3M9P' }, accessToken: 'secret' }),
    '/reserva/BQ-7K3M9P'
  );
  assert.equal(buildReturnRedirectUrl({ result: 'error', booking: null }), '/reservar');
  assert.equal(buildReturnRedirectUrl(null), '/reservar');
});

test('booking routes enforce rate limiters, reject query token bypass, and reject extra JSON keys', async () => {
  const router = createBookingsRouter();
  const getLayer = router.stack.find((l) => l.route?.path === '/bookings/:code' && l.route.methods.get);
  const sessionLayer = router.stack.find(
    (l) => l.route?.path === '/bookings/:code/session' && l.route.methods.post
  );
  assert.ok(getLayer && getLayer.route.stack.length >= 3);
  assert.ok(sessionLayer && sessionLayer.route.stack.length >= 3);

  const app = createApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });

  try {
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    const queryBypassRes = await fetch(`${baseUrl}/api/bookings/BQ-TEST01?t=abcdefghijklmnopqrstuv`);
    assert.equal(queryBypassRes.status, 404);

    const forgedBodyRes = await fetch(`${baseUrl}/api/bookings/BQ-TEST01/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: 'valid-length-token-123456',
        status: 'confirmed',
      }),
    });
    assert.equal(forgedBodyRes.status, 400);
    const forgedBodyJson = await forgedBodyRes.json();
    assert.equal(forgedBodyJson.error.code, 'VALIDATION_ERROR');

    const forgedCreateRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accommodationSlug: 'brisa-marina',
        checkIn: '2027-03-10',
        checkOut: '2027-03-12',
        guests: 2,
        customer: {
          fullName: 'Test Usuario',
          email: 'test@ejemplo.cl',
          phone: '+56 9 1234 5678',
        },
        acceptTerms: true,
        status: 'confirmed',
        amountDueNow: 0,
      }),
    });
    assert.equal(forgedCreateRes.status, 400);
    const forgedCreateJson = await forgedCreateRes.json();
    assert.equal(forgedCreateJson.error.code, 'VALIDATION_ERROR');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('signed booking session cookie binds to accessTokenHash, rejects tampering or wrong code', () => {
  const tokenHash = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2';
  const secret = 'test-flow-secret-key';
  const signedToken = createSignedBookingSessionToken('bq-sec123', tokenHash, secret);

  assert.ok(signedToken.startsWith('s.'));
  assert.equal(verifySignedBookingSessionToken('BQ-SEC123', tokenHash, signedToken, secret), true);
  assert.equal(verifySignedBookingSessionToken('BQ-OTHER1', tokenHash, signedToken, secret), false);
  assert.equal(
    verifySignedBookingSessionToken('BQ-SEC123', tokenHash, `${signedToken.slice(0, -1)}0`, secret),
    false
  );

  const resCollector = createHeaderCollector();
  setBookingSessionCookie(
    { headers: {} },
    resCollector,
    { code: 'BQ-SEC123', accessTokenHash: tokenHash },
    { FORCE_HTTPS: true, NODE_ENV: 'production', FLOW_SECRET_KEY: secret }
  );

  const setCookie = resCollector.headers.get('set-cookie')[0];
  assert.ok(setCookie.includes('HttpOnly'));
  assert.ok(setCookie.includes('SameSite=Lax'));
  assert.ok(setCookie.includes('Secure'));
  const extracted = extractBookingTokenFromCookie(
    { headers: { cookie: setCookie.split(';')[0] } },
    'BQ-SEC123'
  );
  assert.equal(extracted, signedToken);
  assert.equal(verifySignedBookingSessionToken('BQ-SEC123', tokenHash, extracted, secret), true);
});
