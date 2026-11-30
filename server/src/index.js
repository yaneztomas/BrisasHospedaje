import fs from 'node:fs';
import https from 'node:https';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { closePool } from './db/pool.js';

const app = createApp();
const hasTlsFiles = Boolean(env.TLS_CERT_PATH && env.TLS_KEY_PATH);

const server = hasTlsFiles
  ? https.createServer(
      {
        cert: fs.readFileSync(env.TLS_CERT_PATH),
        key: fs.readFileSync(env.TLS_KEY_PATH),
        minVersion: 'TLSv1.2',
      },
      app
    )
  : app;

const runningServer = server.listen(env.PORT, () => {
  const protocol = hasTlsFiles ? 'https' : 'http';
  console.log(
    `[brisas-api] Servidor escuchando en ${protocol}://localhost:${env.PORT} (${env.NODE_ENV}, FLOW_MOCK=${env.FLOW_MOCK}, HTTPS=${hasTlsFiles || env.FORCE_HTTPS})`
  );
});

async function shutdown(signal) {
  console.log(`[brisas-api] Recibido ${signal}, cerrando servidor...`);
  runningServer.close(async () => {
    await closePool();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
