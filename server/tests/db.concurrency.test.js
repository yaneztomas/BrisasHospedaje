import assert from 'node:assert/strict';
import test from 'node:test';
import { isNeonUrl, parseEnv } from '../src/config/env.js';
import {
  isNeonConnectionString,
  isPooledConnectionString,
  isReadOnlyQuery,
  isTransientDbError,
  query as dbQueryWithRetry,
  resolveSslConfig,
} from '../src/db/pool.js';
import { withSavepoint, withTransaction } from '../src/db/tx.js';
import { clearCache, getCacheStats, getOrSet, invalidateCache } from '../src/lib/cache.js';
import { AppError } from '../src/lib/errors.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createBooking } from '../src/modules/bookings/bookings.service.js';

function createMockResponse() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

test('parseEnv auto-configures Neon URLs, SSL, unpooled URL and free-tier pool defaults', () => {
  const neonEnv = parseEnv({
    NODE_ENV: 'production',
    FLOW_MOCK: 'false',
    CLIENT_PUBLIC_URL: 'https://brisas.vercel.app',
    API_PUBLIC_URL: 'https://brisas.vercel.app',
    POSTGRES_URL: 'postgres://user:pass@ep-green-wave-123-pooler.us-east-2.aws.neon.tech/neondb',
    POSTGRES_URL_NON_POOLING: 'postgres://user:pass@ep-green-wave-123.us-east-2.aws.neon.tech/neondb',
  });

  assert.equal(isNeonUrl(neonEnv.DATABASE_URL), true);
  assert.equal(neonEnv.IS_NEON, true);
  assert.equal(neonEnv.DATABASE_SSL, true);
  assert.equal(neonEnv.FORCE_HTTPS, true);
  assert.equal(neonEnv.DATABASE_POOL_MAX, 5);
  assert.equal(neonEnv.DATABASE_POOL_IDLE_MS, 10000);
  assert.equal(neonEnv.DATABASE_CONNECT_TIMEOUT_MS, 15000);
  assert.equal(neonEnv.HEALTHCHECK_DB_PING, false);
  assert.equal(
    neonEnv.DATABASE_URL_UNPOOLED,
    'postgres://user:pass@ep-green-wave-123.us-east-2.aws.neon.tech/neondb'
  );
  assert.equal(isPooledConnectionString(neonEnv.DATABASE_URL), true);
  assert.equal(isNeonConnectionString(neonEnv.DATABASE_URL_UNPOOLED), true);
  assert.deepEqual(resolveSslConfig(neonEnv.DATABASE_URL), {
    rejectUnauthorized: true,
    minVersion: 'TLSv1.2',
  });

  const localEnv = parseEnv({
    NODE_ENV: 'development',
    DATABASE_URL: 'postgres://brisas:brisas@localhost:5432/brisas',
  });

  assert.equal(localEnv.IS_NEON, false);
  assert.equal(localEnv.DATABASE_SSL, false);
  assert.equal(localEnv.HEALTHCHECK_DB_PING, true);
  assert.equal(resolveSslConfig(localEnv.DATABASE_URL), false);
});

test('cache getOrSet deduplicates concurrent requests and respects invalidation and zero TTL', async () => {
  clearCache();
  let calls = 0;

  const loader = async () => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return { count: calls };
  };

  const results = await Promise.all(
    Array.from({ length: 10 }, () => getOrSet('catalog:test', 60_000, loader))
  );

  assert.equal(calls, 1);
  for (const item of results) {
    assert.deepEqual(item, { count: 1 });
  }
  assert.equal(getCacheStats().entries, 1);

  invalidateCache('catalog:');
  assert.equal(getCacheStats().entries, 0);

  const reloaded = await getOrSet('catalog:test', 60_000, loader);
  assert.equal(calls, 2);
  assert.deepEqual(reloaded, { count: 2 });

  const uncached = await getOrSet('catalog:bypass', 0, loader);
  assert.equal(calls, 3);
  assert.deepEqual(uncached, { count: 3 });

  clearCache();
});

test('pool query retries read-only SELECT once on transient error and never retries writes', async () => {
  assert.equal(isReadOnlyQuery('SELECT * FROM accommodations'), true);
  assert.equal(isReadOnlyQuery('WITH cte AS (SELECT 1) SELECT * FROM cte'), true);
  assert.equal(isReadOnlyQuery('SELECT * FROM accommodations FOR UPDATE'), false);
  assert.equal(isReadOnlyQuery('INSERT INTO bookings VALUES (1)'), false);

  let readAttempts = 0;
  const fakePool = {
    async query() {
      readAttempts += 1;
      if (readAttempts === 1) {
        const err = new Error('connection terminated unexpectedly');
        err.code = 'ECONNRESET';
        throw err;
      }
      return { rows: [{ ok: 1 }] };
    },
  };

  const res = await dbQueryWithRetry('SELECT 1', [], {
    pool: fakePool,
    retries: 1,
    retryDelayMs: 1,
  });
  assert.equal(readAttempts, 2);
  assert.deepEqual(res.rows, [{ ok: 1 }]);

  let writeAttempts = 0;
  const failingWritePool = {
    async query() {
      writeAttempts += 1;
      const err = new Error('socket hang up');
      err.code = 'ECONNRESET';
      throw err;
    },
  };

  await assert.rejects(
    () =>
      dbQueryWithRetry('UPDATE bookings SET status = $1', ['expired'], {
        pool: failingWritePool,
        retries: 2,
        retryDelayMs: 1,
      }),
    /socket hang up/
  );
  assert.equal(writeAttempts, 1);
});

test('withTransaction applies BEGIN, local timeouts, COMMIT, nested savepoints, retries and eviction', async () => {
  const executedSql = [];
  const releasedFlags = [];
  let attemptCount = 0;

  const mockPool = {
    async connect() {
      attemptCount += 1;
      const currentAttempt = attemptCount;
      return {
        async query(sql, params) {
          executedSql.push({ attempt: currentAttempt, sql: sql.trim(), params });
          if (currentAttempt === 1 && sql.includes('WORK')) {
            const err = new Error('could not serialize access due to concurrent update');
            err.code = '40001';
            throw err;
          }
          return { rows: [{ ok: true }] };
        },
        release(destroyErr) {
          releasedFlags.push(Boolean(destroyErr));
        },
      };
    },
  };

  const out = await withTransaction(
    async (client) => {
      await client.query('WORK');
      const nested = await withTransaction(
        async (innerClient) => {
          await innerClient.query('INNER_WORK');
          return 'done';
        },
        client
      );
      return nested;
    },
    {
      pool: mockPool,
      isolationLevel: 'READ COMMITTED',
      lockTimeoutMs: 4000,
      statementTimeoutMs: 9000,
      maxRetries: 2,
      retryBaseDelayMs: 1,
    }
  );

  assert.equal(out, 'done');
  assert.equal(attemptCount, 2);
  assert.deepEqual(releasedFlags, [false, false]);

  const attempt2Sql = executedSql
    .filter((entry) => entry.attempt === 2)
    .map((entry) => entry.sql);
  assert.equal(attempt2Sql[0], 'BEGIN ISOLATION LEVEL READ COMMITTED');
  assert.ok(attempt2Sql[1].includes("set_config('lock_timeout'"));
  assert.ok(attempt2Sql[3].startsWith('SAVEPOINT sp_nested_'));
  assert.ok(attempt2Sql[5].startsWith('RELEASE SAVEPOINT sp_nested_'));
  assert.equal(attempt2Sql[6], 'COMMIT');

  let evicted = null;
  const brokenPool = {
    async connect() {
      return {
        async query(sql) {
          if (sql.includes('EXPLODE')) {
            const err = new Error('the database system is starting up');
            err.code = '57P03';
            assert.equal(isTransientDbError(err), true);
            throw err;
          }
          return { rows: [] };
        },
        release(destroyErr) {
          evicted = Boolean(destroyErr);
        },
      };
    },
  };

  await assert.rejects(
    () =>
      withTransaction(
        async (client) => {
          await client.query('EXPLODE');
        },
        { pool: brokenPool, maxRetries: 0 }
      ),
    /starting up/
  );
  assert.equal(evicted, true);

  const rollbackStatements = [];
  const fakeSavepointClient = {
    async query(sql) {
      rollbackStatements.push(sql.trim());
      if (sql === 'FAIL') throw new AppError(409, 'DATES_UNAVAILABLE', 'ocupado');
    },
  };
  await assert.rejects(
    () =>
      withSavepoint(fakeSavepointClient, 'sp_custom', async (c) => {
        await c.query('FAIL');
      }),
    (err) => err instanceof AppError && err.code === 'DATES_UNAVAILABLE'
  );
  assert.deepEqual(rollbackStatements, [
    'SAVEPOINT sp_custom',
    'FAIL',
    'ROLLBACK TO SAVEPOINT sp_custom',
  ]);
});

test('errorHandler maps PostgreSQL concurrency, lock, timeout and availability errors cleanly', () => {
  const cases = [
    { code: '23P01', expectedStatus: 409, expectedCode: 'DATES_UNAVAILABLE' },
    { code: '55P03', expectedStatus: 409, expectedCode: 'BOOKING_BUSY' },
    { code: '40001', expectedStatus: 409, expectedCode: 'CONCURRENCY_CONFLICT' },
    { code: '40P01', expectedStatus: 409, expectedCode: 'CONCURRENCY_CONFLICT' },
    { code: '57014', expectedStatus: 503, expectedCode: 'DB_TIMEOUT' },
    { code: '53300', expectedStatus: 503, expectedCode: 'DB_UNAVAILABLE' },
    { code: 'ECONNRESET', expectedStatus: 503, expectedCode: 'DB_UNAVAILABLE' },
  ];

  for (const c of cases) {
    const req = { id: `req-${c.code}` };
    const res = createMockResponse();
    const err = new Error('pg failure');
    err.code = c.code;
    errorHandler(err, req, res, () => {});
    assert.equal(res.statusCode, c.expectedStatus);
    assert.equal(res.body.error.code, c.expectedCode);
    assert.equal(res.body.error.requestId, req.id);
  }
});

test('createBooking serializes two concurrent clients on same cabin/dates and recovers from code collision via ON CONFLICT', async () => {
  let lockChain = Promise.resolve();
  let activeHolders = 0;
  let maxConcurrentHolders = 0;
  let committedRange = null;
  let forceDuplicateCodeOnce = true;
  let generatedSeq = 0;
  const sqlSeen = [];

  async function serializedTx(fn) {
    let releaseLock;
    const prevLock = lockChain;
    lockChain = new Promise((resolve) => {
      releaseLock = resolve;
    });
    await prevLock;

    activeHolders += 1;
    maxConcurrentHolders = Math.max(maxConcurrentHolders, activeHolders);
    let txRange = null;

    const client = {
      async query(sql, params = []) {
        const text = sql.replace(/\s+/g, ' ').trim();
        sqlSeen.push(text);

        if (text.includes('FOR UPDATE OF a')) {
          await new Promise((resolve) => setTimeout(resolve, 15));
          return {
            rows: [
              {
                id: 'acc-1',
                slug: 'brisa-marina',
                type: 'cabin',
                name: 'Cabaña Brisa Marina',
                capacity_min: 2,
                capacity_max: 3,
                base_price_per_night: 45000,
                min_nights: 1,
                location_slug: 'complejo-av-francia',
                location_name: 'Complejo Av. Francia',
              },
            ],
          };
        }

        if (text.startsWith('INSERT INTO customers')) {
          return { rows: [{ id: 'cust-1' }] };
        }

        if (text.startsWith('INSERT INTO bookings')) {
          assert.ok(text.includes('ON CONFLICT (code) DO NOTHING'));
          if (forceDuplicateCodeOnce) {
            forceDuplicateCodeOnce = false;
            return { rows: [] };
          }
          if (committedRange) {
            const err = new Error('exclusion violation');
            err.code = '23P01';
            throw err;
          }
          txRange = { checkIn: params[3], checkOut: params[4] };
          return {
            rows: [
              {
                id: 'bk-1',
                code: params[0],
                status: 'pending_payment',
                check_in: params[3],
                check_out: params[4],
                nights: 2,
                guests: params[5],
                lodging_total: params[12],
                extras_total: params[13],
                discount_total: params[14],
                total_amount: params[15],
                payment_mode: params[6],
                deposit_percent: params[16],
                amount_due_now: params[17],
                amount_paid: 0,
                currency: 'CLP',
                expires_at: params[21],
              },
            ],
          };
        }

        if (text.startsWith('INSERT INTO payments')) {
          return {
            rows: [
              {
                id: 'pay-1',
                commerce_order: params[2],
                amount: params[1],
              },
            ],
          };
        }

        return { rows: [] };
      },
    };

    try {
      const result = await fn(client);
      if (txRange) {
        committedRange = txRange;
      }
      return result;
    } finally {
      activeHolders -= 1;
      releaseLock();
    }
  }

  const sharedDeps = {
    query: async () => ({ rows: [] }),
    withTransaction: serializedTx,
    listActiveExtras: async () => [],
    getBusinessSettings: async () => ({
      depositPercent: 50,
      holdMinutes: 30,
      paymentMode: 'customer_choice',
      minLeadDays: 0,
      maxAdvanceDays: 365,
    }),
    getSeasonalRatesForAccommodation: async () => [],
    getUnavailableNightsForAccommodation: async () =>
      committedRange ? ['2027-02-10', '2027-02-11'] : [],
    expireOverdueBookingsForAccommodation: async () => [],
    generateBookingCode: () => {
      generatedSeq += 1;
      return generatedSeq === 1 ? 'BQ-DUP001' : `BQ-OK000${generatedSeq}`;
    },
    createFlowPayment: async ({ commerceOrder }) => ({
      token: `tok-${commerceOrder}`,
      flowOrder: 9001,
      redirectUrl: `https://sandbox.flow.cl/pay/${commerceOrder}`,
    }),
  };

  const basePayload = {
    accommodationSlug: 'brisa-marina',
    checkIn: '2027-02-10',
    checkOut: '2027-02-12',
    guests: 2,
    extras: [],
    paymentMode: 'deposit',
  };

  const [r1, r2] = await Promise.allSettled([
    createBooking(
      {
        ...basePayload,
        customer: {
          fullName: 'Cliente Uno',
          email: 'uno@ejemplo.cl',
          phone: '+56911111111',
          rut: '11.111.111-1',
        },
      },
      { deps: sharedDeps }
    ),
    createBooking(
      {
        ...basePayload,
        customer: {
          fullName: 'Cliente Dos',
          email: 'dos@ejemplo.cl',
          phone: '+56922222222',
          rut: '11.111.111-1',
        },
      },
      { deps: sharedDeps }
    ),
  ]);

  assert.equal(maxConcurrentHolders, 1);
  assert.equal(r1.status, 'fulfilled');
  assert.equal(r1.value.booking.code, 'BQ-OK0002');
  assert.equal(r2.status, 'rejected');
  assert.equal(r2.reason.statusCode, 409);
  assert.equal(r2.reason.code, 'DATES_UNAVAILABLE');
  assert.ok(sqlSeen.some((s) => s.includes('ON CONFLICT (email) DO UPDATE')));
});
