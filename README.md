# Cabañas Brisas Quisqueñas — Plataforma Web y Motor de Reservas

Monorepo con la landing en React, módulo de agendamiento por ubicaciones, calendario de disponibilidad en tiempo real, pasarela de pago Flow (con modo simulador local), bot-chat WhatsApp con gestión de incidencias, notificaciones por correo con Nodemailer y base de datos relacional PostgreSQL.

## Requisitos

- **Node.js** 20.19+ y **npm** 10+ (para desarrollo y pruebas locales)
- **Docker Desktop** (para desplegar los 4 servicios completos: PostgreSQL, Mailpit, API Express y Frontend React + Nginx)

## Despliegue completo en Docker Desktop (Recomendado)

Con Docker Desktop abierto en Windows:

```powershell
npm run docker:up
# o manualmente (en carpetas con caracteres especiales en Windows como "ñ", usar builder clásico):
$env:DOCKER_BUILDKIT="0"; $env:COMPOSE_DOCKER_CLI_BUILD="0"; docker compose up -d --build
```

Esto construye y levanta 4 contenedores conectados en red interna:
1. **`brisas_postgres`** (`postgres:16-alpine`, puerto `5432`) — base de datos relacional persistida en volumen `pgdata`.
2. **`brisas_mailpit`** (`axllent/mailpit`, puertos `1025` SMTP y `8025` web UI) — captura los correos enviados al cliente y al propietario (`riquelmeana214@gmail.com`).
3. **`brisas_api`** (`server/Dockerfile`, puerto `4000`) — espera PostgreSQL, aplica automáticamente las migraciones (`001`..`005`) + seed idempotente, y levanta la API Express.
4. **`brisas_web`** (`client/Dockerfile`, puerto `5173`) — compila el frontend React con Vite y lo sirve mediante Nginx con proxy `/api/*` hacia `api:4000`.

Para detener los contenedores conservando los datos:
```powershell
npm run docker:down
```

## Desarrollo local (sin Docker para Node)

```powershell
npm install
npm run db:up        # levanta solo Postgres + Mailpit en Docker
npm run db:migrate
npm run db:seed
npm run dev          # corre API Express (:4000) + Vite (:5173)
```

## URLs del despliegue

- **Sitio Web React + Wizard de Reservas:** http://localhost:5173
- **API Express Healthcheck:** http://localhost:4000/api/health (y vía Nginx en http://localhost:5173/api/health)
- **Mailpit (correos de reservas e incidencias):** http://localhost:8025

## Bot-Chat WhatsApp y Webhook

- **Widget web interactivo**: accesible desde el botón flotante de WhatsApp en todas las páginas; responde consultas (`POST /api/chat/messages`) y registra tickets `INC-XXXXXX` de incidencias (`POST /api/chat/incidents`) enviando alerta automática al propietario por Nodemailer.
- **Webhook WhatsApp Cloud API**: `GET /api/webhooks/whatsapp` (verificación) y `POST /api/webhooks/whatsapp` (recepción de mensajes usando el mismo motor `botEngine.js`).

## Pruebas locales

```powershell
npm test
npm run build
```
