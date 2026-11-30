import { env } from './config/env.js';
import { createApp } from './app.js';
import { closePool } from './db/pool.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(
    `[brisas-api] Servidor escuchando en http://localhost:${env.PORT} (${env.NODE_ENV}, FLOW_MOCK=${env.FLOW_MOCK})`
  );
});

async function shutdown(signal) {
  console.log(`[brisas-api] Recibido ${signal}, cerrando servidor...`);
  server.close(async () => {
    await closePool();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
