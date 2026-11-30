import fs from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { attachDatabasePool } from '@vercel/functions';
import pg from 'pg';
import { env } from '../config/env.js';

const { Pool, types } = pg;

types.setTypeParser(1082, (val) => val);

let poolInstance = null;
let directPoolInstance = null;

const TRANSIENT_PG_CODES = new Set([
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
  '57P01',
  '57P02',
  '57P03',
  '53300',
]);

const TRANSIENT_NODE_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EPIPE',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ENETUNREACH',
]);

export function isNeonConnectionString(url) {
  return /neon\.tech/i.test(String(url || ''));
}

export function isPooledConnectionString(url) {
  return /-pooler\.|pgbouncer=true/i.test(String(url || ''));
}

export function loadDatabaseCa(caValue) {
  if (!caValue) {
    return undefined;
  }
  const text = String(caValue).trim();
  if (!text) {
    return undefined;
  }
  if (text.includes('-----BEGIN')) {
    return text.replace(/\\n/g, '\n');
  }
  return fs.readFileSync(text, 'utf8');
}

export function resolveSslConfig(url, explicitSsl, options = {}) {
  const urlRequiresSsl = /neon\.tech|sslmode=(require|verify-ca|verify-full)/i.test(
    String(url || '')
  );
  const sslEnabled =
    urlRequiresSsl || (typeof explicitSsl === 'boolean' ? explicitSsl : false);

  if (!sslEnabled) {
    return false;
  }

  const rejectUnauthorized =
    typeof options.rejectUnauthorized === 'boolean' ? options.rejectUnauthorized : true;

  const sslConfig = {
    rejectUnauthorized,
    minVersion: 'TLSv1.2',
  };

  if (options.ca) {
    sslConfig.ca = options.ca;
  }

  return sslConfig;
}

export function isTransientDbError(err) {
  if (!err) return false;
  if (TRANSIENT_PG_CODES.has(err.code) || TRANSIENT_NODE_CODES.has(err.code)) {
    return true;
  }
  const message = String(err.message || '');
  return /connection terminated unexpectedly|timeout exceeded when trying to connect|the database system is starting up|endpoint is not available|control plane request failed|socket hang up/i.test(
    message
  );
}

export function getDatabaseUrl({ direct = false } = {}) {
  if (env.NODE_ENV === 'test' && env.DATABASE_URL_TEST) {
    return env.DATABASE_URL_TEST;
  }
  if (direct && env.DATABASE_URL_UNPOOLED) {
    return env.DATABASE_URL_UNPOOLED;
  }
  return env.DATABASE_URL;
}

function buildPoolConfig({ direct = false } = {}) {
  const connectionString = getDatabaseUrl({ direct });
  return {
    connectionString,
    ssl: resolveSslConfig(connectionString, direct ? undefined : env.DATABASE_SSL, {
      rejectUnauthorized: env.DATABASE_SSL_REJECT_UNAUTHORIZED,
      ca: loadDatabaseCa(env.DATABASE_SSL_CA),
    }),
    max: direct ? 2 : env.DATABASE_POOL_MAX,
    idleTimeoutMillis: env.DATABASE_POOL_IDLE_MS,
    connectionTimeoutMillis: env.DATABASE_CONNECT_TIMEOUT_MS,
    allowExitOnIdle: true,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    application_name: direct ? 'brisas_direct' : 'brisas_api',
  };
}

export function getPool() {
  if (!poolInstance) {
    poolInstance = new Pool(buildPoolConfig({ direct: false }));
    if (process.env.VERCEL) {
      attachDatabasePool(poolInstance);
    }

    poolInstance.on('error', (err) => {
      if (env.NODE_ENV !== 'test') {
        console.error('[pg:pool] Error inesperado en cliente inactivo:', err.message);
      }
    });
  }
  return poolInstance;
}

export function getDirectPool() {
  const directUrl = getDatabaseUrl({ direct: true });
  const runtimeUrl = getDatabaseUrl({ direct: false });
  if (!directUrl || directUrl === runtimeUrl) {
    return getPool();
  }

  if (!directPoolInstance) {
    directPoolInstance = new Pool(buildPoolConfig({ direct: true }));
    directPoolInstance.on('error', (err) => {
      if (env.NODE_ENV !== 'test') {
        console.error('[pg:direct-pool] Error inesperado en cliente inactivo:', err.message);
      }
    });
  }
  return directPoolInstance;
}

export function getPoolStats() {
  const runtimeUrl = getDatabaseUrl({ direct: false });
  const pooledUrl = isPooledConnectionString(runtimeUrl);

  if (!poolInstance) {
    return {
      initialized: false,
      total: 0,
      idle: 0,
      waiting: 0,
      max: env.DATABASE_POOL_MAX,
      neon: env.IS_NEON,
      pooledUrl,
    };
  }

  return {
    initialized: true,
    total: poolInstance.totalCount,
    idle: poolInstance.idleCount,
    waiting: poolInstance.waitingCount,
    max: env.DATABASE_POOL_MAX,
    neon: env.IS_NEON,
    pooledUrl,
  };
}

export function isReadOnlyQuery(text) {
  const normalized = String(text || '').trim().replace(/\s+/g, ' ').toUpperCase();
  if (!/^(SELECT|WITH)\b/.test(normalized)) {
    return false;
  }
  return !/\b(INSERT|UPDATE|DELETE|MERGE|CREATE|ALTER|DROP|TRUNCATE|FOR UPDATE|FOR SHARE)\b/.test(
    normalized
  );
}

export async function query(text, params = [], options = {}) {
  const {
    retries = 1,
    retryable,
    retryDelayMs = 250,
    pool = null,
  } = options || {};

  const allowRetry = typeof retryable === 'boolean' ? retryable : isReadOnlyQuery(text);
  const maxAttempts = allowRetry ? Math.max(0, Number(retries) || 0) : 0;
  const targetPool = pool || getPool();

  for (let attempt = 0; attempt <= maxAttempts; attempt += 1) {
    try {
      return await targetPool.query(text, params);
    } catch (err) {
      if (attempt < maxAttempts && isTransientDbError(err)) {
        await delay(retryDelayMs * (attempt + 1));
        continue;
      }
      throw err;
    }
  }
}

export async function checkDbHealth({ force = false } = {}) {
  if (!force && !env.HEALTHCHECK_DB_PING) {
    return 'idle';
  }

  try {
    await query('SELECT 1', [], { retries: 1, retryable: true, retryDelayMs: 300 });
    return 'ok';
  } catch {
    return 'unavailable';
  }
}

export async function closePool() {
  const closings = [];
  if (poolInstance) {
    const target = poolInstance;
    poolInstance = null;
    closings.push(target.end());
  }
  if (directPoolInstance) {
    const target = directPoolInstance;
    directPoolInstance = null;
    closings.push(target.end());
  }
  if (closings.length > 0) {
    await Promise.all(closings);
  }
}
