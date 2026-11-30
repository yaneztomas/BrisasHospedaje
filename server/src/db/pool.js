import pg from 'pg';
import { env } from '../config/env.js';

const { Pool, types } = pg;

types.setTypeParser(1082, (val) => val);

let poolInstance = null;

export function getDatabaseUrl() {
  if (env.NODE_ENV === 'test' && env.DATABASE_URL_TEST) {
    return env.DATABASE_URL_TEST;
  }
  return env.DATABASE_URL;
}

export function getPool() {
  if (!poolInstance) {
    poolInstance = new Pool({
      connectionString: getDatabaseUrl(),
      ssl: env.DATABASE_SSL ? { rejectUnauthorized: false } : false,
      max: env.DATABASE_POOL_MAX,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });

    poolInstance.on('error', (err) => {
      if (env.NODE_ENV !== 'test') {
        console.error('[pg:pool] Error inesperado en cliente inactivo:', err.message);
      }
    });
  }
  return poolInstance;
}

export async function query(text, params = []) {
  return getPool().query(text, params);
}

export async function checkDbHealth() {
  try {
    await getPool().query('SELECT 1');
    return 'ok';
  } catch {
    return 'unavailable';
  }
}

export async function closePool() {
  if (poolInstance) {
    const closing = poolInstance;
    poolInstance = null;
    await closing.end();
  }
}
