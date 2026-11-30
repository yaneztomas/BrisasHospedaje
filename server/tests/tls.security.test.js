import assert from 'node:assert/strict';
import test from 'node:test';
import { parseEnv } from '../src/config/env.js';
import { loadDatabaseCa, resolveSslConfig } from '../src/db/pool.js';
import {
  createEnforceHttpsMiddleware,
  isSecureRequest,
} from '../src/middleware/enforceHttps.js';
import { createMailer } from '../src/modules/emails/mailer.js';

function createHttpMock({
  method = 'GET',
  url = '/api/locations',
  headers = {},
  secure = false,
  ip = '203.0.113.10',
} = {}) {
  const req = {
    method,
    url,
    originalUrl: url,
    path: url.split('?')[0],
    headers,
    secure,
    ip,
    socket: { encrypted: secure, remoteAddress: ip },
    id: 'req-tls-test',
  };

  let nextCalled = false;
  const res = {
    statusCode: 200,
    redirectTarget: null,
    body: null,
    redirect(code, target) {
      this.statusCode = code;
      this.redirectTarget = target;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };

  return {
    req,
    res,
    next: () => {
      nextCalled = true;
    },
    wasNextCalled: () => nextCalled,
  };
}

test('parseEnv enforces HTTPS URLs in production and pairs TLS_CERT_PATH with TLS_KEY_PATH', () => {
  assert.throws(
    () =>
      parseEnv({
        NODE_ENV: 'production',
        FLOW_MOCK: 'false',
        CLIENT_PUBLIC_URL: 'http://brisas.vercel.app',
        API_PUBLIC_URL: 'https://brisas.vercel.app',
      }),
    /CLIENT_PUBLIC_URL debe usar https:\/\//
  );

  assert.throws(
    () =>
      parseEnv({
        NODE_ENV: 'development',
        TLS_CERT_PATH: '/certs/cert.pem',
      }),
    /TLS_CERT_PATH y TLS_KEY_PATH deben definirse juntos/
  );

  const prodEnv = parseEnv({
    NODE_ENV: 'production',
    FLOW_MOCK: 'false',
    CLIENT_PUBLIC_URL: 'https://brisas.vercel.app',
    API_PUBLIC_URL: 'https://brisas.vercel.app',
    SMTP_HOST: 'smtp.gmail.com',
    SMTP_PORT: '465',
    SMTP_SECURE: 'true',
  });

  assert.equal(prodEnv.FORCE_HTTPS, true);
  assert.equal(prodEnv.HSTS_MAX_AGE, 31536000);
  assert.equal(prodEnv.DATABASE_SSL_REJECT_UNAUTHORIZED, true);
  assert.equal(prodEnv.SMTP_REQUIRE_TLS, true);
  assert.equal(prodEnv.SMTP_TLS_REJECT_UNAUTHORIZED, true);
});

test('resolveSslConfig defaults to strict TLS 1.2 validation on Neon and loads inline CA PEM', () => {
  const inlinePem = '-----BEGIN CERTIFICATE-----\\nABC\\n-----END CERTIFICATE-----';
  const loadedCa = loadDatabaseCa(inlinePem);
  assert.equal(loadedCa, '-----BEGIN CERTIFICATE-----\nABC\n-----END CERTIFICATE-----');

  const strictNeon = resolveSslConfig(
    'postgres://u:p@ep-cool-pooler.us-east-2.aws.neon.tech/neondb',
    undefined,
    { ca: loadedCa }
  );
  assert.deepEqual(strictNeon, {
    rejectUnauthorized: true,
    minVersion: 'TLSv1.2',
    ca: loadedCa,
  });

  const relaxedNeon = resolveSslConfig(
    'postgres://u:p@ep-cool.us-east-2.aws.neon.tech/neondb',
    true,
    { rejectUnauthorized: false }
  );
  assert.deepEqual(relaxedNeon, {
    rejectUnauthorized: false,
    minVersion: 'TLSv1.2',
  });

  assert.equal(resolveSslConfig('postgres://brisas:brisas@localhost:5432/brisas'), false);
});

test('enforceHttps redirects GET with 308, rejects POST with 426, and allows forwarded https or loopback health', () => {
  const mw = createEnforceHttpsMiddleware({ FORCE_HTTPS: true });

  const insecureGet = createHttpMock({
    method: 'GET',
    url: '/reservar?unit=brisa-marina',
    headers: { host: 'brisas.cl' },
  });
  mw(insecureGet.req, insecureGet.res, insecureGet.next);
  assert.equal(insecureGet.wasNextCalled(), false);
  assert.equal(insecureGet.res.statusCode, 308);
  assert.equal(insecureGet.res.redirectTarget, 'https://brisas.cl/reservar?unit=brisa-marina');

  const insecurePost = createHttpMock({
    method: 'POST',
    url: '/api/bookings',
    headers: { host: 'brisas.cl' },
  });
  mw(insecurePost.req, insecurePost.res, insecurePost.next);
  assert.equal(insecurePost.wasNextCalled(), false);
  assert.equal(insecurePost.res.statusCode, 426);
  assert.equal(insecurePost.res.body.error.code, 'HTTPS_REQUIRED');

  const proxiedHttps = createHttpMock({
    method: 'POST',
    url: '/api/bookings',
    headers: { host: 'brisas.cl', 'x-forwarded-proto': 'https, http' },
  });
  assert.equal(isSecureRequest(proxiedHttps.req), true);
  mw(proxiedHttps.req, proxiedHttps.res, proxiedHttps.next);
  assert.equal(proxiedHttps.wasNextCalled(), true);

  const loopbackHealth = createHttpMock({
    method: 'GET',
    url: '/api/health',
    headers: { host: '127.0.0.1:4000' },
    ip: '127.0.0.1',
  });
  mw(loopbackHealth.req, loopbackHealth.res, loopbackHealth.next);
  assert.equal(loopbackHealth.wasNextCalled(), true);

  const devMw = createEnforceHttpsMiddleware({ FORCE_HTTPS: false });
  const devPost = createHttpMock({ method: 'POST', url: '/api/bookings' });
  devMw(devPost.req, devPost.res, devPost.next);
  assert.equal(devPost.wasNextCalled(), true);
});

test('createMailer configures strict TLS 1.2 for production SMTP and preserves local Mailpit without TLS', () => {
  const prodMailer = createMailer({
    NODE_ENV: 'production',
    SMTP_MODE: 'smtp',
    SMTP_HOST: 'smtp.gmail.com',
    SMTP_PORT: 465,
    SMTP_SECURE: true,
    SMTP_REQUIRE_TLS: true,
    SMTP_TLS_REJECT_UNAUTHORIZED: true,
    SMTP_USER: 'owner@gmail.com',
    SMTP_PASS: 'app-password',
  });

  assert.equal(prodMailer.options.requireTLS, true);
  assert.deepEqual(prodMailer.options.tls, {
    minVersion: 'TLSv1.2',
    rejectUnauthorized: true,
  });

  const localMailer = createMailer({
    NODE_ENV: 'development',
    SMTP_MODE: 'smtp',
    SMTP_HOST: 'localhost',
    SMTP_PORT: 1025,
    SMTP_SECURE: false,
    SMTP_REQUIRE_TLS: false,
    SMTP_TLS_REJECT_UNAUTHORIZED: true,
    SMTP_USER: '',
    SMTP_PASS: '',
  });

  assert.equal(localMailer.options.requireTLS, undefined);
  assert.equal(localMailer.options.tls, undefined);
});

test('parseEnv auto-derives HTTPS public URLs and deduplicated CORS origins on Vercel', () => {
  const vercelEnv = parseEnv({
    NODE_ENV: 'production',
    FLOW_MOCK: 'false',
    VERCEL: '1',
    VERCEL_URL: 'brisas-preview-123.vercel.app',
    VERCEL_PROJECT_PRODUCTION_URL: 'brisas-quisquenas.vercel.app',
    POSTGRES_URL: 'postgres://u:p@ep-cool-pooler.us-east-2.aws.neon.tech/neondb',
  });

  assert.equal(vercelEnv.IS_VERCEL, true);
  assert.equal(vercelEnv.CLIENT_PUBLIC_URL, 'https://brisas-quisquenas.vercel.app');
  assert.equal(vercelEnv.API_PUBLIC_URL, 'https://brisas-quisquenas.vercel.app');
  assert.equal(vercelEnv.DATABASE_SSL, true);
  assert.ok(vercelEnv.CORS_ORIGINS_LIST.includes('https://brisas-quisquenas.vercel.app'));
  assert.ok(vercelEnv.CORS_ORIGINS_LIST.includes('https://brisas-preview-123.vercel.app'));
});

test('parseEnv and resolveSslConfig keep TLS enforced on Neon URLs even when DATABASE_SSL is false locally', () => {
  const mixedLocalEnv = parseEnv({
    NODE_ENV: 'development',
    DATABASE_URL:
      'postgres://u:p@ep-cool-pooler.sa-east-1.aws.neon.tech/neondb?sslmode=require',
    DATABASE_SSL: 'false',
  });

  assert.equal(mixedLocalEnv.IS_NEON, true);
  assert.equal(mixedLocalEnv.DATABASE_SSL, true);
  assert.equal(mixedLocalEnv.HEALTHCHECK_DB_PING, false);

  const neonSsl = resolveSslConfig(
    'postgres://u:p@ep-cool-pooler.sa-east-1.aws.neon.tech/neondb?sslmode=require',
    false
  );
  assert.deepEqual(neonSsl, {
    rejectUnauthorized: true,
    minVersion: 'TLSv1.2',
  });
});
