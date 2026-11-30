import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closePool, getDirectPool } from '../src/db/pool.js';
import { invalidateCache } from '../src/lib/cache.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../migrations');
const MIGRATION_LOCK_KEY = 74829103;

export async function runMigrations({
  migrationsDir = MIGRATIONS_DIR,
  logger = console,
  pool = null,
} = {}) {
  const targetPool = pool || getDirectPool();
  const client = await targetPool.connect();
  let lockAcquired = false;

  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    lockAcquired = true;

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    const entries = await fs.readdir(migrationsDir, { withFileTypes: true });
    const files = entries
      .filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b));

    const { rows: appliedRows } = await client.query(
      'SELECT filename FROM schema_migrations ORDER BY filename ASC'
    );
    const appliedSet = new Set(appliedRows.map((row) => row.filename));

    const applied = [];
    const skipped = [];

    for (const filename of files) {
      if (appliedSet.has(filename)) {
        skipped.push(filename);
        continue;
      }

      const fullPath = path.join(migrationsDir, filename);
      const sql = await fs.readFile(fullPath, 'utf8');

      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
        await client.query('COMMIT');
        applied.push(filename);
        logger?.info?.(`[db:migrate] Aplicada migración ${filename}`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Error al aplicar migración ${filename}: ${err.message}`, { cause: err });
      }
    }

    if (applied.length > 0) {
      invalidateCache();
    }

    return { applied, skipped };
  } finally {
    if (lockAcquired) {
      await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]).catch(() => {});
    }
    client.release();
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);

if (isMain) {
  runMigrations()
    .then(({ applied, skipped }) => {
      console.log(
        `[db:migrate] Completado. Aplicadas: ${applied.length}, omitidas: ${skipped.length}.`
      );
    })
    .catch((err) => {
      console.error('[db:migrate] Falló:', err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closePool();
    });
}
