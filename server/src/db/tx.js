import { setTimeout as delay } from 'node:timers/promises';
import { env } from '../config/env.js';
import { AppError } from '../lib/errors.js';
import { getPool, isTransientDbError } from './pool.js';

let savepointSeq = 0;

const VALID_ISOLATION_LEVELS = new Set([
  'READ COMMITTED',
  'REPEATABLE READ',
  'SERIALIZABLE',
]);

const RETRYABLE_TX_CODES = new Set(['40001', '40P01']);

function nextSavepointName(prefix = 'sp_tx') {
  savepointSeq = (savepointSeq + 1) % 1_000_000_000;
  return `${prefix}_${savepointSeq}`;
}

export async function withSavepoint(client, name, fn) {
  const safeName = /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(String(name || ''))
    ? name
    : nextSavepointName('sp');

  await client.query(`SAVEPOINT ${safeName}`);
  try {
    const result = await fn(client);
    await client.query(`RELEASE SAVEPOINT ${safeName}`);
    return result;
  } catch (err) {
    try {
      await client.query(`ROLLBACK TO SAVEPOINT ${safeName}`);
    } catch {
    }
    throw err;
  }
}

function shouldRetryTransaction(err, committed, attempt, maxRetries) {
  if (committed || attempt >= maxRetries) {
    return false;
  }
  if (err instanceof AppError) {
    return false;
  }
  if (err?.code === '23P01' || err?.code === '23505' || err?.code === '55P03') {
    return false;
  }
  return RETRYABLE_TX_CODES.has(err?.code) || isTransientDbError(err);
}

export async function withTransaction(fn, optionsOrClient = null) {
  const isClientInstance =
    optionsOrClient !== null &&
    typeof optionsOrClient === 'object' &&
    typeof optionsOrClient.query === 'function';

  if (isClientInstance) {
    return withSavepoint(optionsOrClient, nextSavepointName('sp_nested'), fn);
  }

  const {
    client: existingClient = null,
    pool = null,
    isolationLevel = null,
    lockTimeoutMs = env.DATABASE_LOCK_TIMEOUT_MS,
    statementTimeoutMs = env.DATABASE_STATEMENT_TIMEOUT_MS,
    maxRetries = 2,
    retryBaseDelayMs = 40,
  } = optionsOrClient || {};

  if (existingClient) {
    return withSavepoint(existingClient, nextSavepointName('sp_nested'), fn);
  }

  const upperIsolation = isolationLevel ? String(isolationLevel).toUpperCase() : null;
  if (upperIsolation && !VALID_ISOLATION_LEVELS.has(upperIsolation)) {
    throw new Error(`Nivel de aislamiento inválido: ${isolationLevel}`);
  }

  const targetPool = pool || getPool();
  const beginSql = upperIsolation ? `BEGIN ISOLATION LEVEL ${upperIsolation}` : 'BEGIN';

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const client = await targetPool.connect();
    let committed = false;
    let destroyOnRelease = false;

    try {
      await client.query(beginSql);
      if (lockTimeoutMs > 0 || statementTimeoutMs > 0) {
        const lockVal = lockTimeoutMs > 0 ? `${Math.round(lockTimeoutMs)}ms` : '0';
        const stmtVal = statementTimeoutMs > 0 ? `${Math.round(statementTimeoutMs)}ms` : '0';
        await client.query(
          "SELECT set_config('lock_timeout', $1, true), set_config('statement_timeout', $2, true)",
          [lockVal, stmtVal]
        );
      }

      const result = await fn(client);
      await client.query('COMMIT');
      committed = true;
      return result;
    } catch (err) {
      if (isTransientDbError(err)) {
        destroyOnRelease = true;
      }

      if (!committed) {
        try {
          await client.query('ROLLBACK');
        } catch {
          destroyOnRelease = true;
        }
      }

      if (shouldRetryTransaction(err, committed, attempt, maxRetries)) {
        const jitter = retryBaseDelayMs > 0 ? Math.floor(Math.random() * retryBaseDelayMs) : 0;
        await delay((retryBaseDelayMs + jitter) * (attempt + 1));
        continue;
      }

      throw err;
    } finally {
      client.release(destroyOnRelease ? new Error('Descartando conexión transitoria dañada') : undefined);
    }
  }
}
