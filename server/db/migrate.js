import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closePool, getPool } from '../src/db/pool.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../migrations');

export async function runMigrations({ migrationsDir = MIGRATIONS_DIR, logger = console } = {}) {
  const pool = getPool();
  const client = await pool.connect();

  try {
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

    return { applied, skipped };
  } finally {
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
