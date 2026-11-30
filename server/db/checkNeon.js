import { env } from '../src/config/env.js';
import {
  closePool,
  getDatabaseUrl,
  getDirectPool,
  getPool,
  isNeonConnectionString,
  isPooledConnectionString,
} from '../src/db/pool.js';

function getSafeHost(connectionString) {
  try {
    return new URL(connectionString).host;
  } catch {
    return 'unknown-host';
  }
}

async function inspectChannel(label, pool, connectionString) {
  const { rows: metaRows } = await pool.query(
    'SELECT version() AS version, current_database() AS database_name'
  );

  let sslInfo = { ssl: Boolean(env.DATABASE_SSL), tlsVersion: null };
  try {
    const { rows: sslRows } = await pool.query(
      'SELECT ssl, version AS tls_version FROM pg_stat_ssl WHERE pid = pg_backend_pid()'
    );
    if (sslRows.length > 0) {
      sslInfo = {
        ssl: Boolean(sslRows[0].ssl),
        tlsVersion: sslRows[0].tls_version || null,
      };
    }
  } catch {
  }

  return {
    channel: label,
    host: getSafeHost(connectionString),
    database: metaRows[0]?.database_name || null,
    isNeon: isNeonConnectionString(connectionString),
    isPooled: isPooledConnectionString(connectionString),
    sslActive: sslInfo.ssl,
    tlsVersion: sslInfo.tlsVersion,
    serverVersion: String(metaRows[0]?.version || '').split(',')[0],
  };
}

async function main() {
  const runtimeUrl = getDatabaseUrl({ direct: false });
  const directUrl = getDatabaseUrl({ direct: true });

  const pooledReport = await inspectChannel('pooled_runtime', getPool(), runtimeUrl);
  const directReport =
    directUrl && directUrl !== runtimeUrl
      ? await inspectChannel('direct_unpooled', getDirectPool(), directUrl)
      : { ...pooledReport, channel: 'direct_unpooled (shared)' };

  const schemaPool = getDirectPool();
  const { rows: extRows } = await schemaPool.query(
    "SELECT extname FROM pg_extension WHERE extname IN ('btree_gist', 'citext') ORDER BY extname ASC"
  );

  const { rows: regRows } = await schemaPool.query(
    "SELECT to_regclass('public.locations') AS locations_table"
  );
  const schemaMigrated = Boolean(regRows[0]?.locations_table);

  let counts = null;
  if (schemaMigrated) {
    const { rows: countRows } = await schemaPool.query(`
      SELECT
        (SELECT count(*)::int FROM locations) AS locations,
        (SELECT count(*)::int FROM accommodations) AS accommodations,
        (SELECT count(*)::int FROM extras) AS extras,
        (SELECT count(*)::int FROM reviews) AS reviews,
        (SELECT count(*)::int FROM bookings) AS bookings,
        (SELECT count(*)::int FROM app_settings) AS settings
    `);
    counts = countRows[0];
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        pooled: pooledReport,
        direct: directReport,
        extensions: extRows.map((r) => r.extname),
        schemaMigrated,
        counts,
      },
      null,
      2
    )
  );
}

main()
  .catch((err) => {
    console.error('[db:check] Falló verificación de base de datos:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool().catch(() => {});
  });
