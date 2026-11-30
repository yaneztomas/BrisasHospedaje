import { setTimeout as delay } from 'node:timers/promises';
import { closePool, getDirectPool } from '../src/db/pool.js';
import { runMigrations } from './migrate.js';
import { runSeed } from './seed.js';

const MAX_RETRIES = 15;
const RETRY_DELAY_MS = 2000;

async function waitForDatabase() {
  const pool = getDirectPool();
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      await pool.query('SELECT 1');
      console.log(`[db:start] PostgreSQL disponible (intento ${attempt}/${MAX_RETRIES}).`);
      return;
    } catch (err) {
      console.warn(
        `[db:start] Esperando PostgreSQL (intento ${attempt}/${MAX_RETRIES}): ${err.message}`
      );
      if (attempt === MAX_RETRIES) {
        throw err;
      }
      await delay(RETRY_DELAY_MS);
    }
  }
}

async function main() {
  await waitForDatabase();
  const migrationSummary = await runMigrations();
  console.log(
    `[db:start] Migraciones completadas. Aplicadas: ${migrationSummary.applied.length}, omitidas: ${migrationSummary.skipped.length}.`
  );
  const seedSummary = await runSeed();
  console.log('[db:start] Seed completado:', JSON.stringify(seedSummary));
  await import('../src/index.js');
}

main().catch(async (err) => {
  console.error('[db:start] Falló el arranque del backend:', err);
  await closePool().catch(() => {});
  process.exit(1);
});
