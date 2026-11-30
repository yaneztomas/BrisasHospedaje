# Arquitectura — Cabañas Brisas Quisqueñas (v1)

> Documento de especificación técnica para la etapa 2 del sitio: landing en React + motor de reservas con pago Flow + panel de administración.
> Es la **fuente de verdad del contrato** entre frontend y backend. Cualquier cambio de contrato (endpoints, shapes JSON, tablas) se hace mediante PR que modifique este archivo.
>
> Convenciones: documentación en español; identificadores de código en inglés. Montos siempre en **CLP enteros** (sin decimales). Fechas de estadía como `YYYY-MM-DD` (sin zona horaria); instantes como ISO-8601 UTC (`2026-12-01T18:30:00.000Z`). Zona horaria de negocio: `America/Santiago`.

---

## Índice

1. [Visión general y decisiones clave](#1-visión-general-y-decisiones-clave)
2. [Estructura de carpetas](#2-estructura-de-carpetas)
3. [Frontend](#3-frontend)
4. [Base de datos](#4-base-de-datos)
5. [Contrato REST API](#5-contrato-rest-api)
6. [Integración Flow](#6-integración-flow)
7. [Correos (Nodemailer)](#7-correos-nodemailer)
8. [Tareas programadas (expiración de reservas)](#8-tareas-programadas-expiración-de-reservas)
9. [Variables de entorno](#9-variables-de-entorno)
10. [Seguridad](#10-seguridad)
11. [Desarrollo local](#11-desarrollo-local)
12. [Despliegue](#12-despliegue)
13. [Plan de trabajo en paralelo (Frontend / Backend)](#13-plan-de-trabajo-en-paralelo-frontend--backend)
14. [Supuestos y preguntas abiertas para la dueña](#14-supuestos-y-preguntas-abiertas-para-la-dueña)

---

## 1. Visión general y decisiones clave

```mermaid
flowchart LR
  subgraph Navegador
    SPA["client/ React 18 + Vite (SPA)"]
  end
  subgraph Vercel
    FE["Proyecto Vercel 'brisas-web' (client/dist)"]
    API["Proyecto Vercel 'brisas-api' (Express como función serverless)"]
    CRON["Vercel Cron diario"]
  end
  DB[("PostgreSQL 16 (Neon, sa-east-1)")]
  FLOW["Flow.cl API"]
  SMTP["Gmail SMTP"]
  GH["GitHub Actions cron cada 10 min"]

  SPA -->|"/api/* (rewrite mismo origen)"| FE
  FE -->|proxy rewrite| API
  API --> DB
  API -->|payment/create, getStatus| FLOW
  FLOW -->|"urlConfirmation (webhook)"| API
  FLOW -->|"urlReturn (POST del navegador)"| API
  API -->|Nodemailer| SMTP
  CRON -->|GET /api/cron/sweep| API
  GH -->|GET /api/cron/sweep| API
```

| Tema | Decisión | Justificación |
|---|---|---|
| Monorepo | npm workspaces `client` + `server` | Un solo repo/CI; dependencias aisladas por carpeta; cada dev es dueño de una carpeta. |
| Frontend | React 18 + Vite 5 + react-router-dom 6 + TanStack Query 5 + react-hook-form + zod + react-day-picker 9 + date-fns 4 | Estándar, liviano, SPA desplegable estática en Vercel. TanStack Query da caché, estados de carga y `placeholderData` (fallback estático). |
| Backend | Node 20 + Express 5 (ESM) + `pg` (SQL a mano, capa repository) + zod | Express 5 propaga errores async nativamente. Sin ORM: necesitamos `daterange`, `EXCLUDE USING gist`, `FOR UPDATE` y transacciones explícitas; SQL plano es más simple y transparente. |
| Migraciones | **node-pg-migrate** con archivos **`.sql`** | Migraciones SQL puras (soporta sin fricción `CREATE EXTENSION btree_gist`, generated columns, exclusion constraints, enums). Prisma no modela exclusion constraints ni `daterange` (habría que usar SQL crudo y pelear con el drift); Knex obliga a `knex.raw` para todo lo interesante. node-pg-migrate usa el mismo driver `pg`, guarda estado en tabla `pgmigrations`, soporta `up/down` y bloqueo de concurrencia. |
| Pagos | Flow (`payment/create`, `payment/getStatus`), firma HMAC-SHA256 | Decisión de la dueña. Modo `FLOW_MOCK=true` para desarrollo local sin túnel. |
| Correo | Nodemailer (Gmail SMTP con app password) | Decisión de la dueña. En local: **Mailpit** (docker) captura todos los correos. Cambiar a otro SMTP (Brevo/Resend) es solo cambiar env. |
| Auth admin | Google Identity Services → ID token verificado con `google-auth-library` → allowlist `admin_users` → JWT en cookie `httpOnly` | Sin contraseñas que administrar. Bypass solo en desarrollo (`AUTH_DEV_BYPASS`). |
| Auth clientes | Sin cuentas. Código de reserva + token de acceso (link en el correo) | Decisión de la dueña. Guardamos solo el **hash SHA-256** del token. |
| Deploy | Frontend Vercel + **backend Express como función serverless en un segundo proyecto Vercel** + **Neon Postgres** (región São Paulo) | Ver §12. Mismo origen vía rewrite (`/api/*`) ⇒ cookies first-party sin CORS. Plan B documentado: mismo `app.js` en Render/Railway. |
| Expiración de reservas | Barrido "lazy" en cada operación de disponibilidad/creación + endpoint `/api/cron/sweep` (Vercel Cron diario + GitHub Actions cada 10 min) | En serverless no existe proceso permanente para `node-cron`. El barrido lazy garantiza corrección; el cron garantiza limpieza, recordatorios y conciliación. |
| CSS | Landing: **CSS plano por componente, copiando las clases existentes tal cual** desde `styles.css`. Páginas nuevas (reserva, admin): **CSS Modules** usando los mismos tokens | Paridad visual exacta con lo que la dueña ya aprobó, sin renombrar clases (cero riesgo de regresión). Las clases legacy ya tienen prefijos por sección (`cabana-`, `casa-`, `service-`…), por lo que no colisionan. Lo nuevo usa Modules para evitar colisiones futuras. |
| Mocks | **MSW v2** activado con `VITE_USE_MOCKS=true` y fixtures que siguen este contrato | El código de fetch real se ejecuta igual (MSW intercepta en el Service Worker); apagar mocks no requiere cambiar código. |

---

## 2. Estructura de carpetas

### 2.1 Raíz

```
/
├─ client/                    # Dueño: FRONTEND
├─ server/                    # Dueño: BACKEND
├─ docker-compose.yml         # Dueño: BACKEND (postgres:16 + mailpit)
├─ docs/
│  └─ ARQUITECTURA.md         # Dueño: arquitecto/dueña (cambios vía PR revisado por ambos devs)
├─ package.json               # Workspaces + scripts raíz (compartido, no tocar sin acuerdo)
├─ package-lock.json          # Compartido (ver regla de lockfile §13.5)
├─ .gitignore  .editorconfig  .nvmrc
├─ README.md
├─ .github/workflows/         # (futuro) ci.yml, cron-sweep.yml — arquitecto
├─ index.html  css/  js/  img/   # LEGACY estático actual (se mantiene funcionando)
└─ legacy/                    # (futuro) destino de index.html, css/, js/, img/ cuando React alcance paridad
```

> [!IMPORTANT]
> Los archivos estáticos actuales (`index.html`, `css/`, `js/`, `img/`) **no se mueven todavía**. El frontend **copia** `img/` a `client/public/img/`. Cuando la landing React alcance paridad visual aprobada por la dueña, se moverán a `legacy/` en un commit dedicado (`chore: mover sitio estático a legacy/`).

### 2.2 `client/`

```
client/
├─ package.json
├─ vite.config.js              # proxy /api -> http://localhost:4000 ; alias @ -> src
├─ vitest.config.js            # (o sección test en vite.config.js) jsdom
├─ eslint.config.js
├─ index.html                  # <head> migrado de index.html legacy L1-17 (meta, fuentes, favicon)
├─ vercel.json                 # rewrites /api/* -> API ; SPA fallback ; headers de seguridad
├─ .env.example
├─ public/
│  ├─ img/                     # copia de /img (logo.webp, hero-bg.jpg, quincho.jpg, …)
│  ├─ mockServiceWorker.js     # generado por `npx msw init public`
│  └─ robots.txt
└─ src/
   ├─ main.jsx                 # bootstrap: arranca MSW si VITE_USE_MOCKS, QueryClientProvider, Router
   ├─ App.jsx                  # <LightboxProvider> + <RouterProvider>
   ├─ router.jsx               # definición de rutas (ver §3.6)
   ├─ config.js                # lectura tipada de import.meta.env
   ├─ styles/
   │  ├─ tokens.css            # :root variables (styles.css L6-36)
   │  ├─ base.css              # reset, body, img, a, ul, .container, tipografía (L38-86)
   │  └─ animations.css        # .fade-in-up (L1598-1608) + keyframes compartidos
   ├─ api/
   │  ├─ http.js               # wrapper fetch: baseURL, JSON, credentials:'include', X-Requested-With, ApiError
   │  ├─ accommodations.js     # getAccommodations, getAccommodation, getAvailability
   │  ├─ catalog.js            # getExtras, getPublicConfig, searchAvailability
   │  ├─ bookings.js           # postQuote, createBooking, getBooking, retryPayment
   │  └─ admin/
   │     ├─ auth.js  dashboard.js  bookings.js  calendar.js  customers.js
   │     ├─ payments.js  accommodations.js  rates.js  extras.js  blocks.js
   │     └─ emailLogs.js  settings.js  adminUsers.js
   ├─ hooks/
   │  ├─ useScrolled.js        # navbar.scrolled (main.js L6-16)
   │  ├─ useInView.js          # IntersectionObserver una vez (main.js L62-78)
   │  ├─ useCarousel.js        # flechas loop, dots exactos, drag (main.js L156-260)
   │  ├─ useLightbox.js        # consumo de LightboxContext (main.js L121-154)
   │  ├─ useSmoothScroll.js    # scroll con offset de navbar (main.js L36-60)
   │  ├─ useLockBodyScroll.js
   │  ├─ useAccommodations.js  # TanStack Query + placeholderData fallback
   │  ├─ useAvailability.js  useQuote.js  usePublicConfig.js
   │  └─ useAdminSession.js
   ├─ context/
   │  ├─ LightboxContext.jsx
   │  ├─ BookingPrefillContext.jsx   # alojamiento preseleccionado desde "Consultar" (data-cabana)
   │  └─ AdminAuthContext.jsx
   ├─ data/
   │  ├─ accommodations.fallback.json  # mismo shape que GET /api/accommodations
   │  ├─ services.json                 # 5 servicios del carrusel en orden fijo
   │  ├─ gallery.json                  # 5 fotos de galería
   │  └─ site.js                       # dirección, teléfono, WhatsApp, correo, horario, URLs de mapa
   ├─ utils/
   │  ├─ formatCLP.js  dates.js  rut.js (validación/format RUT)  whatsapp.js (buildWhatsAppUrl)
   │  └─ cn.js
   ├─ components/
   │  ├─ layout/
   │  │  ├─ Navbar/Navbar.jsx + Navbar.css
   │  │  ├─ Footer/Footer.jsx + Footer.css
   │  │  ├─ WhatsAppButton/WhatsAppButton.jsx + WhatsAppButton.css
   │  │  ├─ Lightbox/Lightbox.jsx + Lightbox.css
   │  │  ├─ PublicLayout.jsx          # Navbar + <Outlet/> + Footer + WhatsAppButton
   │  │  └─ ScrollToHash.jsx          # al navegar a /#seccion desde otra ruta
   │  ├─ ui/
   │  │  ├─ SectionHeader/SectionHeader.jsx + SectionHeader.css   # .section-header/.section-tag/.divider
   │  │  ├─ FadeInUp.jsx              # wrapper que aplica .fade-in-up/.visible con useInView
   │  │  ├─ SpecsBox/SpecsBox.jsx + SpecsBox.css                  # .cabana-specs-box (cabañas y casa)
   │  │  ├─ Button.jsx  Spinner.jsx  Alert.jsx  Modal.jsx  Badge.jsx  Price.jsx  EmptyState.jsx
   │  │  └─ *.module.css
   │  ├─ landing/
   │  │  ├─ Hero/Hero.jsx + Hero.css
   │  │  ├─ About/About.jsx + About.css
   │  │  ├─ CabinsSection/CabinsSection.jsx + CabinsSection.css
   │  │  ├─ CabinsSection/CabinCard.jsx + CabinCard.css
   │  │  ├─ CasaIndependiente/CasaIndependiente.jsx + CasaIndependiente.css
   │  │  ├─ ServicesCarousel/ServicesCarousel.jsx + ServicesCarousel.css
   │  │  ├─ ServicesCarousel/ServiceCard.jsx + ServiceCard.css
   │  │  ├─ Gallery/Gallery.jsx + Gallery.css
   │  │  ├─ Contact/Contact.jsx + Contact.css
   │  │  ├─ Contact/ContactInfo.jsx
   │  │  ├─ Contact/BookingForm.jsx + BookingForm.css   # formulario "Solicitar Cotización"
   │  │  └─ LocationMap/LocationMap.jsx + LocationMap.css
   │  ├─ booking/
   │  │  ├─ BookingWizard.jsx + BookingWizard.module.css
   │  │  ├─ WizardStepper.jsx
   │  │  ├─ StepAccommodation.jsx
   │  │  ├─ StepDates.jsx            # AvailabilityCalendar
   │  │  ├─ AvailabilityCalendar.jsx # react-day-picker modo range, días deshabilitados
   │  │  ├─ StepGuestsExtras.jsx
   │  │  ├─ StepCustomer.jsx
   │  │  ├─ StepSummary.jsx
   │  │  ├─ PriceSummary.jsx
   │  │  └─ BookingStatusCard.jsx
   │  └─ admin/
   │     ├─ AdminLayout.jsx + .module.css   # sidebar + topbar, responsive (la dueña usará el celular)
   │     ├─ ProtectedRoute.jsx
   │     ├─ Sidebar.jsx  Topbar.jsx  StatCard.jsx  DataTable.jsx  Pagination.jsx  Filters.jsx
   │     ├─ StatusBadge.jsx  PaymentBadge.jsx  ConfirmDialog.jsx
   │     ├─ ManualBookingForm.jsx  RegisterPaymentForm.jsx  StatusChangeDialog.jsx
   │     ├─ CalendarTimeline.jsx       # filas = alojamientos, columnas = días
   │     ├─ AccommodationForm.jsx  SeasonalRateForm.jsx  ExtraForm.jsx  DateBlockForm.jsx
   │     └─ SettingsForm.jsx
   ├─ pages/
   │  ├─ LandingPage.jsx
   │  ├─ BookingPage.jsx            # /reservar/:slug?
   │  ├─ BookingStatusPage.jsx      # /reserva/:code?t=
   │  ├─ PaymentReturnPage.jsx      # /pago/retorno
   │  ├─ NotFoundPage.jsx
   │  └─ admin/
   │     ├─ AdminLoginPage.jsx  DashboardPage.jsx  BookingsPage.jsx  BookingDetailPage.jsx
   │     ├─ CalendarPage.jsx  CustomersPage.jsx  PaymentsPage.jsx  AccommodationsPage.jsx
   │     ├─ BlocksPage.jsx  EmailLogsPage.jsx  SettingsPage.jsx
   ├─ mocks/
   │  ├─ browser.js                 # setupWorker(...handlers)
   │  ├─ db.js                      # estado en memoria (reservas creadas en la sesión)
   │  ├─ handlers/public.js  handlers/admin.js
   │  └─ fixtures/
   │     ├─ accommodations.json  availability.json  extras.json  config.json  quote.json
   │     ├─ booking.json  dashboard.json  admin-bookings.json  calendar.json  customers.json
   │     ├─ payments.json  date-blocks.json  email-logs.json  settings.json  seasonal-rates.json
   └─ test/
      ├─ setup.js
      └─ *.test.jsx (hooks y componentes clave)
```

### 2.3 `server/`

```
server/
├─ package.json
├─ .env.example
├─ vercel.json                 # rewrites /(.*) -> /api ; crons ; región gru1
├─ api/
│  └─ index.js                 # entrada serverless: export default app
├─ migrations/                 # node-pg-migrate (.sql con -- Up Migration / -- Down Migration)
│  ├─ <ts>_extensions-enums-functions.sql
│  ├─ <ts>_admin-users-customers.sql
│  ├─ <ts>_catalog.sql                     # accommodations, accommodation_images, seasonal_rates, extras
│  ├─ <ts>_bookings.sql                    # bookings (+ exclusion), booking_extras, booking_events
│  ├─ <ts>_payments.sql
│  ├─ <ts>_date-blocks.sql
│  └─ <ts>_email-logs-settings.sql
├─ db/
│  ├─ init/01-create-test-db.sql   # montado en docker-entrypoint-initdb.d (crea brisas_test)
│  └─ seeds/
│     ├─ seed.js                   # idempotente (UPSERT por slug/email/key)
│     └─ data/accommodations.json  extras.json  settings.json
├─ src/
│  ├─ index.js                 # dev/Render: app.listen(PORT) + cron in-process opcional
│  ├─ app.js                   # createApp(): middlewares + rutas (sin listen)
│  ├─ config/env.js            # parse/validación zod de process.env (falla rápido)
│  ├─ db/
│  │  ├─ pool.js               # Pool pg (max bajo en serverless, ssl según env)
│  │  └─ tx.js                 # withTransaction(fn)
│  ├─ lib/
│  │  ├─ errors.js             # AppError + códigos
│  │  ├─ logger.js             # pino
│  │  ├─ dates.js              # todayInSantiago(), eachNight(), isoDate
│  │  ├─ money.js              # cálculos CLP enteros, depósito
│  │  ├─ bookingCode.js        # BQ-XXXXXX
│  │  └─ tokens.js             # randomToken(), sha256()
│  ├─ middleware/
│  │  ├─ requestId.js  errorHandler.js  notFound.js
│  │  ├─ validate.js           # validate({ body, query, params }) con zod
│  │  ├─ requireAdmin.js       # verifica cookie JWT + admin activo
│  │  ├─ requireOwnerRole.js
│  │  ├─ csrfGuard.js          # exige JSON + X-Requested-With en mutaciones admin
│  │  ├─ cronAuth.js           # Authorization: Bearer CRON_SECRET
│  │  └─ rateLimits.js
│  ├─ routes/
│  │  ├─ index.js              # monta /api/public…, /api/admin…, /api/payments…, /api/cron…
│  │  ├─ public.routes.js
│  │  └─ admin.routes.js
│  ├─ modules/
│  │  ├─ accommodations/  accommodations.{routes,service,repository,schemas}.js
│  │  ├─ availability/    availability.{service,repository,schemas}.js
│  │  ├─ pricing/         pricing.service.js  pricing.schemas.js
│  │  ├─ bookings/        bookings.{routes,service,repository,schemas}.js  bookingStatus.js (máquina de estados)
│  │  ├─ payments/        payments.{routes,service,repository,schemas}.js
│  │  │                   flow.client.js  flow.signature.js  flow.mock.js
│  │  ├─ customers/       customers.{routes,service,repository,schemas}.js
│  │  ├─ extras/          extras.{routes,service,repository,schemas}.js
│  │  ├─ seasonalRates/   seasonalRates.{routes,service,repository,schemas}.js
│  │  ├─ dateBlocks/      dateBlocks.{routes,service,repository,schemas}.js
│  │  ├─ dashboard/       dashboard.{routes,service,repository}.js
│  │  ├─ calendar/        calendar.{routes,service,repository}.js
│  │  ├─ auth/            auth.routes.js  google.js  session.js  auth.schemas.js
│  │  ├─ adminUsers/      adminUsers.{routes,service,repository,schemas}.js
│  │  ├─ settings/        settings.{routes,service,repository,schemas}.js
│  │  ├─ emails/          mailer.js  email.service.js  emailLogs.{routes,repository}.js
│  │  │  └─ templates/    layout.js  customerBookingReceived.js  customerBookingConfirmed.js
│  │  │                   customerPendingExpiring.js  customerBookingCancelled.js
│  │  │                   ownerNewBooking.js  ownerPaymentConfirmed.js  ownerAttentionRequired.js
│  │  ├─ cron/            cron.routes.js  sweep.service.js
│  │  └─ dev/             flowMock.routes.js   # solo si FLOW_MOCK=true y NODE_ENV!=production
│  └─ ...
└─ tests/
   ├─ helpers/ (testDb.js: migra brisas_test y trunca entre tests; factories.js)
   ├─ unit/    flow.signature.test.js  pricing.test.js  bookingStatus.test.js  rut.test.js
   ├─ db/      exclusion-constraint.test.js
   └─ api/     public.test.js  bookings.test.js  payments.webhook.test.js  admin.auth.test.js  admin.*.test.js
```

---

## 3. Frontend

### 3.1 Descomposición de `index.html` en componentes

Las líneas se refieren al `index.html` legacy actual (847 líneas). Cada componente reemplaza el bloque indicado y absorbe el comportamiento de `js/main.js` indicado.

| Componente | Líneas `index.html` | Comportamiento de `main.js` absorbido | Datos |
|---|---|---|---|
| `client/index.html` (head) | 1–17 | — | Meta title/description, Google Fonts (Montserrat 600–900, Inter 300–700, Playfair Display), favicon `/img/logo.webp` |
| `Navbar` | 23–51 | L6–16 → `useScrolled(40)` agrega `.scrolled`; L18–34 → estado local `menuOpen` (`.nav-links.active`, `.nav-toggle.open`), cerrar al hacer clic en un enlace; L36–60 → `useSmoothScroll` (offset = altura navbar − 5) | Enlaces estáticos. Fuera de `/`, los enlaces navegan a `/#seccion` (`ScrollToHash`). "Reservar Ahora" → `/reservar`. |
| `Hero` | 56–86 | Smooth scroll de "Ver cabañas" (#cabanas) y "Descubrir" (#nosotros) | Estático |
| `About` | 91–126 | L62–78 → `FadeInUp` sobre `.about-grid` | Estático |
| `CabinsSection` | 131–368 (encabezado 133–140, lista 142–366) | `FadeInUp` por tarjeta | `useAccommodations()` filtrando `type==='cabin'` ordenado por `sortOrder` |
| `CabinCard` | 145–202 (patrón; repetido 205–256, 259–310, 313–364) | Clic en foto → `useLightbox().open(src, caption)` (L144–151); botón "Consultar Cabaña" → `BookingPrefillContext.setAccommodation(slug)` + scroll a `#contacto` (L45–50) | Props: `accommodation`, `reverse = index % 2 === 1`, `id="cabana-{n}"` (anclas usadas por el footer) |
| `SpecsBox` | 164–200 (y 409–439 en casa) | — | `specsTitle`, `specs[] {label,value}` |
| `CasaIndependiente` | 373–443 | Lightbox en foto; "Consultar Casa" → prefill + scroll; `FadeInUp` sobre `.casa-card-showcase` | `useAccommodations()` con `type==='house'` (slug `casa-independiente`) |
| `ServicesCarousel` | 448–550 (flechas 462–464 y 542–544, track 467–539, dots 548) | L156–260 → `useCarousel(trackRef, { gap: 18, loop: true, dragMultiplier: 1.4 })` | `data/services.json` (orden fijo, ver §3.3) |
| `ServiceCard` | 470–481 (patrón; 484–495, 498–509, 512–523, 526–537) | — | `{ title, text, image, alt, kind: 'included' \| 'additional' }` → badge "Servicio Incluido" / "Servicio Adicional", clase `highlight-extra` si adicional |
| `Gallery` | 555–603 | `FadeInUp` por `.gallery-item`; **clic abre lightbox** (nuevo, coherente con "las fotos abren lightbox") | `data/gallery.json` (`span2` para la primera) |
| `Contact` | 608–730 | — | `data/site.js` |
| `ContactInfo` | 621–670 | — | Las 4 tarjetas con ícono (único lugar del sitio donde se permiten íconos antes del texto): Ubicación 📍, Teléfono & WhatsApp 📱, Correo ✉️, Atención ⏰ |
| `BookingForm` | 673–727 | L80–119 → `onSubmit` arma mensaje con `buildWhatsAppUrl()` y abre `wa.me/56962505955`; el select se precarga desde `BookingPrefillContext` | Opciones del select desde `useAccommodations()` (`value=slug`) + "Cualquiera disponible" |
| `LocationMap` | 735–763 | — | `data/site.js` (URL de Maps y de embed) |
| `Footer` | 768–817 | Smooth scroll en enlaces internos | Lista de alojamientos desde `useAccommodations()` |
| `WhatsAppButton` | 822–830 | — | SVG oficial inline (copiar `path` tal cual) |
| `Lightbox` | 835–842 | L121–154 → `LightboxContext` (`open(src, caption)`, `close()`), bloqueo de scroll del body, cierre por overlay y botón; **agregar** cierre con `Esc` y foco en botón cerrar | Global en `App.jsx` |
| (script) | 845 | Todo `main.js` queda repartido en hooks; no se importa `main.js` | — |

> [!NOTE]
> No existe sección de testimonios en el HTML actual (el selector `.testimonial-card` y `.amenity-card` de `main.js` L63 son restos sin uso). **No se crea** `Testimonials`; si la dueña lo pide luego, se agrega como componente nuevo.

**Hooks (firmas)**

```js
useScrolled(threshold = 40) -> boolean
useInView(ref, { threshold = 0.15, rootMargin = '0px 0px -40px 0px', once = true }) -> boolean
useSmoothScroll() -> (targetId: string) => void      // offset = navbar.offsetHeight - 5
useCarousel(trackRef, { gap = 18, loop = true, dragMultiplier = 1.4 }) -> {
  count, activeIndex, prev(), next(), goTo(i), isGrabbing,
  bind: { onMouseDown, onMouseMove }                 // mouseup se escucha en window
}
// Reglas de useCarousel (idénticas a main.js):
//  - step = ancho de la primera tarjeta + gap
//  - next(): si scrollLeft >= max - 15 -> scrollTo(0) ; si no scrollBy(step)
//  - prev(): si scrollLeft <= 15 -> scrollTo(max) ; si no scrollBy(-step)
//  - activeIndex = round(clamp(scrollLeft / max) * (count - 1)) ; si max <= 5 -> 0
//  - goTo(i) -> scrollTo((i / (count - 1)) * max)
//  - recalcular en 'scroll' (passive) y 'resize' ; recalcular a los 350 ms del montaje
//  - clase 'grabbing' durante el drag (desactiva scroll-snap)
useLightbox() -> { isOpen, src, caption, open(src, caption), close() }
useAccommodations() -> useQuery({ queryKey: ['accommodations'], queryFn, placeholderData: fallbackJson, staleTime: 5 min })
```

**Fallback de alojamientos:** la landing se renderiza de inmediato con `data/accommodations.fallback.json` (`placeholderData`) y se reemplaza con la respuesta de `GET /api/accommodations`. Si la API falla, se mantiene el fallback sin mostrar error (la landing nunca debe romperse por la API). El fallback tiene **exactamente el mismo shape** que la respuesta de la API (§5.3).

### 3.2 Restricciones de diseño que deben preservarse EXACTAMENTE

Estas decisiones ya fueron iteradas con la dueña; cualquier desviación es un bug.

1. **Hero:** logo oficial redondo (`/img/logo.webp`, fondo blanco, borde blanco 3.5px, 120px; 95px en ≤768px) **encima** del título.
2. **Título:** "CABAÑAS BRISAS QUISQUEÑAS" en Montserrat 800, uppercase, **todo blanco** (la parte `.highlight` también blanca; nada naranjo).
3. **Botones hero:** "Ver cabañas" = botón secundario glass (`.btn-secondary-hero`) a la izquierda; "Consultar Disponibilidad" = primario naranjo (`.btn-primary-hero`) a la derecha.
4. **Navbar** sólida `#0f2c42` con logo redondo blanco (52px) + "Brisas Quisqueñas / Hospedaje Costero".
5. **Sin íconos antes de palabras** en ningún lugar excepto las 4 tarjetas de la sección contacto (Ubicación, Teléfono/WhatsApp, Correo, Atención).
   - ⚠️ El HTML actual tiene 📍 en `index.html` L397 (`casa-location-highlight`) y L742 (encabezado del mapa). **En React se eliminan** (texto sin emoji). Ver pregunta abierta Q11.
6. Prohibido: "Unidad 01", "Modificable" (la clase `.specs-badge-edit` de styles.css L733–740 se descarta), "Clic para ampliar", badges con números sobre las fotos. En el footer el HTML actual lista "01. Brisa Marina…": en React se muestran **sin numeración** (Q11).
7. **Tarjeta de cabaña:** botón "Consultar Cabaña" en la misma fila que el título (`.cabana-title-row`); foto en columna de 380px alternando lado (`reverse` en pares); el borde inferior de la foto queda alineado con el borde inferior del box de especificaciones (grid `align-items: stretch`, imagen `height:100%; object-fit:cover`).
8. **Fotos abren lightbox** al hacer clic (cabañas, casa y galería). Sin texto "clic para ampliar"; solo `cursor: zoom-in`.
9. **Carrusel de servicios**, orden fijo:
   1. Zona de Parrillas & Quincho — incluido — `img/quincho.jpg`
   2. Piscina Privada — ADICIONAL — `img/piscina.jpg`
   3. Conectividad & Electrodomésticos — incluido — `img/cabana-habitacion3.jpg`
   4. Estacionamiento Privado — incluido — `img/hero-bg.jpg`
   5. Tinaja Caliente a Leña — ADICIONAL — `img/tinaja.jpg`
   Con flechas en loop, dots exactos según progreso real de scroll, y drag con mouse.
10. **About:** una sola imagen (tinaja) con badge "Tinaja Caliente Bajo las Estrellas" + lista simple sin íconos (guion `—` vía CSS).
11. **Paleta:** ocean `#0f2c42`, sand `#e9c46a`, terracotta `#e76f51` (+ las variables existentes de `tokens.css`).
12. Textos de la landing: copiar literalmente desde `index.html` (títulos, slogans, descripciones, specs). Los textos de alojamientos viven en la BD/fallback, el resto en JSX/JSON.

**Verificación de paridad (criterio de aceptación F1):** capturas lado a lado de `index.html` legacy vs `/` React en anchos 1440, 1024, 768 y 375 px; diferencias visibles = rechazo.

### 3.3 Estrategia CSS y mapeo `styles.css` → archivos

- `styles/tokens.css`, `styles/base.css`, `styles/animations.css` se importan una vez en `main.jsx`.
- Cada componente de landing importa su `.css` plano con **las mismas clases y reglas copiadas literalmente** (incluidas sus reglas responsive, movidas dentro de bloques `@media` en el mismo archivo).
- Lo nuevo (booking/admin/ui nuevos) usa `*.module.css` y solo consume variables de `tokens.css`. Prohibido redefinir clases legacy en Modules.
- Clases legacy sin uso que **no se migran:** `.hero-badge` (L313–330), `.hero-desc` (L381–388), `.specs-badge-edit` (L733–740).

| Líneas `styles.css` | Contenido | Archivo destino |
|---|---|---|
| 6–36 | `:root` variables | `src/styles/tokens.css` |
| 38–79 | Reset, `html`, `body`, `img`, `a`, `ul`, `.container` | `src/styles/base.css` |
| 81–86 | Tipografía `h1–h4`, `.serif-font` | `src/styles/base.css` |
| 88–125 | `.section-header`, `.section-tag`, `.divider`, `.section-subtitle` | `components/ui/SectionHeader/SectionHeader.css` |
| 127–272 + 1656–1674 | Navbar + menú móvil (@768) | `components/layout/Navbar/Navbar.css` |
| 274–476 (sin 313–330, 381–388) + 1614–1616 + 1676–1686 | Hero, botones hero, scroll indicator, `@keyframes bounceArrow` | `components/landing/Hero/Hero.css` |
| 478–572 + 1631–1636 + 1706–1708 | About | `components/landing/About/About.css` |
| 574–586 | `.cabanas-section`, `.cabanas-list` | `components/landing/CabinsSection/CabinsSection.css` |
| 588–704 + 1617–1630 | `.cabana-card`, columnas, título, botón, slogan, descripción | `components/landing/CabinsSection/CabinCard.css` |
| 706–775 (sin 733–740) + 1712–1714 | `.cabana-specs-box`, `.specs-*`, `.spec-*` | `components/ui/SpecsBox/SpecsBox.css` |
| 777–908 + 1640–1649 + 1653–1655 | Casa independiente | `components/landing/CasaIndependiente/CasaIndependiente.css` |
| 910–996 | Lightbox + `@keyframes zoomLightbox` | `components/layout/Lightbox/Lightbox.css` |
| 998–1056, 1155–1214 + 1691–1696 | Sección servicios, wrapper, track, flechas, dots | `components/landing/ServicesCarousel/ServicesCarousel.css` |
| 1057–1153 + 1687–1690 | `.service-card-*`, badges | `components/landing/ServicesCarousel/ServiceCard.css` |
| 1216–1273 + 1697–1702 | Galería | `components/landing/Gallery/Gallery.css` |
| 1275–1342 + 1703–1705 | Contacto (layout, info, mini-cards) | `components/landing/Contact/Contact.css` |
| 1344–1430 + 1709–1711 | Formulario (`.booking-form-card`, `.form-*`, `.btn-form-submit`) | `components/landing/Contact/BookingForm.css` |
| 1432–1495 | Mapa | `components/landing/LocationMap/LocationMap.css` |
| 1497–1570 + 1637–1639 + 1715–1717 | Footer | `components/layout/Footer/Footer.css` |
| 1572–1596 | Botón flotante WhatsApp | `components/layout/WhatsAppButton/WhatsAppButton.css` |
| 1598–1608 | `.fade-in-up`, `.visible` | `src/styles/animations.css` |

> Nota: el `background-image: url('../img/hero-bg.jpg')` del hero pasa a `url('/img/hero-bg.jpg')`.

### 3.4 Comportamiento de CTAs (decisión por defecto)

| CTA | Comportamiento React |
|---|---|
| Navbar "Reservar Ahora" | `/reservar` (wizard) |
| Hero "Consultar Disponibilidad" | `/reservar` (wizard) |
| Hero "Ver cabañas" | scroll a `#cabanas` |
| "Consultar Cabaña" / "Consultar Casa" | Igual que hoy: precarga el alojamiento en el formulario de contacto y hace scroll a `#contacto` |
| Formulario "Solicitar Cotización" | Se mantiene idéntico (abre WhatsApp). Bajo el botón se agrega un enlace de texto "¿Prefieres reservar y pagar en línea? Ver disponibilidad" → `/reservar/:slug?checkIn&checkOut` con lo ya ingresado. |

(Ver Q12: la dueña puede preferir que "Consultar Cabaña" lleve directo al wizard.)

### 3.5 Wizard de reserva `/reservar/:slug?`

Pasos (estado en URL `?checkIn=&checkOut=&guests=` + estado local; `sessionStorage` para no perderlo al recargar):

1. **Alojamiento** (se salta si viene `:slug`): tarjetas con foto, capacidad y precio "desde".
2. **Fechas:** `AvailabilityCalendar` (react-day-picker `mode="range"`, `numberOfMonths=2` desktop / 1 móvil, locale `es`). Días deshabilitados = `unavailableNights` de `GET /api/accommodations/:slug/availability` + días anteriores a hoy (Santiago). Regla: se puede **salir** (check-out) el día que empieza otra reserva; no se puede seleccionar un rango que contenga una noche ocupada. Muestra mínimo de noches.
3. **Huéspedes y extras:** huéspedes 1..`capacityMax`; extras de `GET /api/extras` (Piscina, Tinaja) con cantidad según `pricingUnit`. Cada cambio llama `POST /api/quote` (debounce 300 ms) y actualiza `PriceSummary`.
4. **Datos:** nombre y apellido, email, teléfono (+56), RUT opcional (validado con dígito verificador), comentarios, aceptación de políticas (checkbox obligatorio con link a la política de cancelación de `GET /api/config`).
5. **Resumen y pago:** desglose (noches × tarifa, extras, total, monto a pagar ahora — total o abono %, saldo). Si `paymentMode === 'customer_choice'` se ofrece elegir. Botón "Pagar con Flow" → `POST /api/bookings` (con header `Idempotency-Key` generado al entrar al paso) → guarda `{code, accessToken}` en `sessionStorage` → `window.location.assign(payment.redirectUrl)`.

Errores: `409 DATES_UNAVAILABLE` → volver al paso 2 con aviso y refrescar disponibilidad; `422` → mostrar mensaje; `502 PAYMENT_PROVIDER_ERROR` → aviso y reintentar.

**`/pago/retorno?code=&result=paid|pending|rejected`**: mensaje según `result`; si hay `accessToken` en `sessionStorage` para ese `code`, consulta `GET /api/bookings/:code` (polling cada 3 s hasta 30 s mientras `status==='pending_payment'`) y muestra enlace a `/reserva/:code?t=…`; si no, "Te enviamos un correo con el detalle".

**`/reserva/:code?t=token`**: `BookingStatusCard` con estado, fechas, alojamiento, extras, montos, pagos, horarios de check-in/out, dirección y WhatsApp; si `canRetryPayment` muestra "Pagar ahora" (`POST /api/bookings/:code/pay`).

### 3.6 Rutas

| Ruta | Página | Acceso |
|---|---|---|
| `/` | `LandingPage` | público |
| `/reservar/:slug?` | `BookingPage` | público |
| `/reserva/:code` | `BookingStatusPage` (requiere `?t=`) | token |
| `/pago/retorno` | `PaymentReturnPage` | público |
| `/admin/login` | `AdminLoginPage` | público |
| `/admin` | `DashboardPage` | admin |
| `/admin/reservas` | `BookingsPage` (lista + filtros + "Nueva reserva manual") | admin |
| `/admin/reservas/nueva` | `BookingDetailPage` en modo creación (formulario manual) | admin |
| `/admin/reservas/:id` | `BookingDetailPage` | admin |
| `/admin/calendario` | `CalendarPage` | admin |
| `/admin/clientes` | `CustomersPage` (+ drawer de detalle) | admin |
| `/admin/pagos` | `PaymentsPage` | admin |
| `/admin/alojamientos` | `AccommodationsPage` (precios, mínimo de noches, capacidad, fotos, temporadas, extras) | admin |
| `/admin/bloqueos` | `BlocksPage` | admin |
| `/admin/correos` | `EmailLogsPage` *(agregada: registro de notificaciones)* | admin |
| `/admin/ajustes` | `SettingsPage` *(agregada: abono %, minutos de retención, horarios, política)* | admin (rol owner) |
| `*` | `NotFoundPage` | público |

Las rutas admin se cargan con `React.lazy` (code-splitting) para no engordar la landing. `ProtectedRoute` consulta `GET /api/admin/auth/me`; 401 → redirige a `/admin/login?next=…`.

### 3.7 Login admin (frontend)

- `@react-oauth/google` `<GoogleOAuthProvider clientId={VITE_GOOGLE_CLIENT_ID}>` solo en el árbol `/admin/*`.
- `<GoogleLogin onSuccess={({credential}) => POST /api/admin/auth/google {credential}} />`.
- Si `VITE_AUTH_DEV_BYPASS=true`: se muestra además un botón "Entrar (modo desarrollo)" que llama `POST /api/admin/auth/dev-login`.
- Todas las llamadas usan `credentials: 'include'` y header `X-Requested-With: fetch`.

### 3.8 SEO y rendimiento

La landing pasa a SPA: se mantiene `<title>`/`<meta description>` en `client/index.html`, imágenes `loading="lazy"` (excepto logo/hero), y fuentes con `preconnect`. Opcional posterior: prerender estático de `/` (p. ej. `vite-plugin-prerender`) si el SEO cae. `robots.txt` bloquea `/admin`.

---

## 4. Base de datos

PostgreSQL 16. Extensiones: `btree_gist` (exclusión con `=` sobre uuid), `citext` (emails case-insensitive). `gen_random_uuid()` es nativo desde PG13.

### 4.1 Diagrama

```mermaid
erDiagram
  customers ||--o{ bookings : "hace"
  accommodations ||--o{ bookings : "se reserva"
  accommodations ||--o{ accommodation_images : "tiene"
  accommodations ||--o{ seasonal_rates : "tarifa"
  accommodations ||--o{ date_blocks : "bloqueos"
  bookings ||--o{ booking_extras : "incluye"
  extras ||--o{ booking_extras : "se usa en"
  bookings ||--o{ payments : "se paga con"
  bookings ||--o{ booking_events : "historial"
  bookings ||--o{ email_logs : "notifica"
  admin_users ||--o{ booking_events : "actor"
  admin_users ||--o{ payments : "registra"
  admin_users ||--o{ date_blocks : "crea"
```

### 4.2 Tablas

| Tabla | Propósito |
|---|---|
| `admin_users` | Allowlist de administradores (Google). Seed: `riquelmeana214@gmail.com` rol `owner`. |
| `customers` | Huéspedes (sin cuenta). Upsert por email. |
| `accommodations` | 4 cabañas + Casa Independiente; textos de la landing, specs, precio base, mínimo de noches, capacidad. |
| `accommodation_images` | Fotos por alojamiento (URL relativa `/img/...` o externa). |
| `seasonal_rates` | (Opcional) Tarifas por temporada que reemplazan el precio base por noche. |
| `extras` | Servicios adicionales pagados: piscina, tinaja. |
| `bookings` | Reservas con rango de estadía y restricción anti doble reserva. |
| `booking_extras` | Extras de cada reserva (snapshot de precio). |
| `booking_events` | Auditoría de cambios de estado y acciones. |
| `payments` | Pagos Flow / transferencia / efectivo. |
| `date_blocks` | Bloqueos de fechas (mantención, uso propio). |
| `email_logs` | Registro de correos enviados/fallidos con deduplicación. |
| `app_settings` | Parámetros de negocio editables (abono %, minutos de retención, horarios, política). |

### 4.3 DDL de referencia

> Se implementa en las migraciones listadas en §2.3. Todas las tablas con `updated_at` tienen el trigger `set_updated_at`.

```sql
-- ========== extensiones, enums, funciones ==========
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TYPE accommodation_type AS ENUM ('cabin', 'house');
CREATE TYPE booking_status     AS ENUM ('pending_payment', 'confirmed', 'cancelled', 'expired', 'completed');
CREATE TYPE booking_source     AS ENUM ('web', 'manual', 'whatsapp');
CREATE TYPE payment_mode       AS ENUM ('full', 'deposit');
CREATE TYPE payment_provider   AS ENUM ('flow', 'transfer', 'cash');
CREATE TYPE payment_status     AS ENUM ('pending', 'paid', 'rejected', 'cancelled', 'refunded', 'voided');
CREATE TYPE extra_pricing_unit AS ENUM ('per_stay', 'per_night', 'per_unit');
CREATE TYPE admin_role         AS ENUM ('owner', 'staff');
CREATE TYPE email_status       AS ENUM ('sent', 'failed', 'skipped');

CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

-- ========== admin_users / customers ==========
CREATE TABLE admin_users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         citext NOT NULL UNIQUE,
  full_name     text,
  picture_url   text,
  role          admin_role NOT NULL DEFAULT 'staff',
  is_active     boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE customers (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email      citext NOT NULL UNIQUE,
  full_name  text NOT NULL,
  phone      text NOT NULL,
  rut        text,                       -- normalizado '12345678-9'
  notes      text,                       -- notas internas admin
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ========== catálogo ==========
CREATE TABLE accommodations (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                 text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
  type                 accommodation_type NOT NULL,
  name                 text NOT NULL,              -- 'Cabaña Brisa Marina'
  slogan               text,
  description          text,
  tag_text             text,                       -- casa: 'Exclusividad & Amplitud'
  badge_text           text,                       -- casa: 'Gran Capacidad • Hasta 10 personas'
  location_note        text,                       -- casa: 'A solo 4 minutos de la playa de El Quisco'
  specs_title          text NOT NULL DEFAULT '¿Qué contempla esta cabaña?',
  specs                jsonb NOT NULL DEFAULT '[]'::jsonb,  -- [{ "label": "Capacidad", "value": "2 a 3 personas" }, ...] en orden
  capacity_min         smallint NOT NULL DEFAULT 1,
  capacity_max         smallint NOT NULL,
  bedrooms             smallint,
  bathrooms            smallint,
  base_price_per_night integer NOT NULL CHECK (base_price_per_night >= 0),
  min_nights           smallint NOT NULL DEFAULT 1 CHECK (min_nights >= 1),
  sort_order           smallint NOT NULL DEFAULT 0,
  is_active            boolean NOT NULL DEFAULT true,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CHECK (capacity_max >= capacity_min),
  CHECK (jsonb_typeof(specs) = 'array')
);

CREATE TABLE accommodation_images (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid NOT NULL REFERENCES accommodations(id) ON DELETE CASCADE,
  url              text NOT NULL,
  alt              text NOT NULL,
  caption          text,                  -- texto del lightbox
  sort_order       smallint NOT NULL DEFAULT 0,
  is_cover         boolean NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX accommodation_images_one_cover ON accommodation_images (accommodation_id) WHERE is_cover;
CREATE INDEX accommodation_images_acc_idx ON accommodation_images (accommodation_id, sort_order);

CREATE TABLE seasonal_rates (             -- OPCIONAL: si no hay filas, se usa base_price_per_night
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid NOT NULL REFERENCES accommodations(id) ON DELETE CASCADE,
  name             text NOT NULL,         -- 'Temporada alta verano 2027'
  start_date       date NOT NULL,         -- inclusive
  end_date         date NOT NULL,         -- inclusive (última noche con esta tarifa)
  period           daterange GENERATED ALWAYS AS (daterange(start_date, end_date, '[]')) STORED,
  price_per_night  integer NOT NULL CHECK (price_per_night >= 0),
  min_nights       smallint CHECK (min_nights >= 1),   -- NULL = usa el del alojamiento
  is_active        boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date),
  CONSTRAINT seasonal_rates_no_overlap EXCLUDE USING gist (accommodation_id WITH =, period WITH &&) WHERE (is_active)
);

CREATE TABLE extras (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug         text NOT NULL UNIQUE,      -- 'piscina' | 'tinaja'
  name         text NOT NULL,
  description  text,
  price        integer NOT NULL CHECK (price >= 0),
  pricing_unit extra_pricing_unit NOT NULL,   -- per_stay: precio fijo por estadía; per_night: × noches; per_unit: × cantidad (p.ej. sesiones de tinaja)
  max_quantity smallint NOT NULL DEFAULT 1 CHECK (max_quantity >= 1),
  image_url    text,
  is_active    boolean NOT NULL DEFAULT true,
  sort_order   smallint NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- ========== reservas ==========
CREATE TABLE bookings (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code                text NOT NULL UNIQUE,                 -- 'BQ-7K3M9P'
  customer_id         uuid NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  accommodation_id    uuid NOT NULL REFERENCES accommodations(id) ON DELETE RESTRICT,
  check_in            date NOT NULL,
  check_out           date NOT NULL,                        -- día de salida (no se cobra esa noche)
  stay                daterange GENERATED ALWAYS AS (daterange(check_in, check_out, '[)')) STORED,
  nights              integer  GENERATED ALWAYS AS (check_out - check_in) STORED,
  guests              smallint NOT NULL CHECK (guests >= 1),
  status              booking_status NOT NULL DEFAULT 'pending_payment',
  source              booking_source NOT NULL DEFAULT 'web',
  payment_mode        payment_mode NOT NULL DEFAULT 'full',
  -- snapshot de contacto (el cliente puede cambiar luego)
  contact_name        text NOT NULL,
  contact_email       citext NOT NULL,
  contact_phone       text NOT NULL,
  contact_rut         text,
  customer_notes      text,
  admin_notes         text,
  -- montos (CLP enteros)
  currency            char(3) NOT NULL DEFAULT 'CLP',
  lodging_total       integer NOT NULL CHECK (lodging_total >= 0),
  extras_total        integer NOT NULL DEFAULT 0 CHECK (extras_total >= 0),
  discount_total      integer NOT NULL DEFAULT 0 CHECK (discount_total >= 0),
  total_amount        integer NOT NULL CHECK (total_amount >= 0),     -- lodging + extras - discount
  deposit_percent     smallint CHECK (deposit_percent BETWEEN 1 AND 100),  -- snapshot si payment_mode='deposit'
  amount_due_now      integer NOT NULL,                     -- monto que confirma la reserva (abono o total)
  amount_paid         integer NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),  -- suma de payments 'paid'
  price_breakdown     jsonb NOT NULL DEFAULT '{}'::jsonb,   -- snapshot de la cotización (noches/tarifas/extras)
  -- acceso del cliente y ciclo de vida
  access_token_hash   text NOT NULL,                        -- sha256(hex) del token del link
  idempotency_key     text UNIQUE,                          -- header Idempotency-Key del wizard
  expires_at          timestamptz,                          -- solo relevante en pending_payment; NULL = no expira (manual)
  confirmed_at        timestamptz,
  cancelled_at        timestamptz,
  cancellation_reason text,
  expired_at          timestamptz,
  completed_at        timestamptz,
  requires_attention  boolean NOT NULL DEFAULT false,       -- p.ej. pago tardío sin fechas libres / monto distinto
  attention_reason    text,
  created_by_admin_id uuid REFERENCES admin_users(id),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bookings_dates_chk   CHECK (check_out > check_in),
  CONSTRAINT bookings_amounts_chk CHECK (amount_due_now BETWEEN 0 AND total_amount),
  -- ANTI DOBLE RESERVA: dos reservas activas del mismo alojamiento no pueden solaparse
  CONSTRAINT bookings_no_overlap EXCLUDE USING gist (
    accommodation_id WITH =,
    stay WITH &&
  ) WHERE (status IN ('pending_payment', 'confirmed', 'completed'))
);
CREATE INDEX bookings_pending_expiry_idx ON bookings (expires_at) WHERE status = 'pending_payment';
CREATE INDEX bookings_check_in_idx       ON bookings (check_in);
CREATE INDEX bookings_acc_check_in_idx   ON bookings (accommodation_id, check_in);
CREATE INDEX bookings_customer_idx       ON bookings (customer_id);
CREATE INDEX bookings_created_at_idx     ON bookings (created_at DESC);
CREATE INDEX bookings_status_idx         ON bookings (status);
CREATE INDEX bookings_attention_idx      ON bookings (id) WHERE requires_attention;

CREATE TABLE booking_extras (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id    uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  extra_id      uuid NOT NULL REFERENCES extras(id) ON DELETE RESTRICT,
  name_snapshot text NOT NULL,
  pricing_unit  extra_pricing_unit NOT NULL,
  unit_price    integer NOT NULL CHECK (unit_price >= 0),
  quantity      smallint NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  subtotal      integer NOT NULL CHECK (subtotal >= 0),
  UNIQUE (booking_id, extra_id)
);

CREATE TABLE booking_events (               -- auditoría
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id    uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  event_type    text NOT NULL,               -- created | status_changed | updated | payment_registered | payment_confirmed | email_sent | attention_flagged
  from_status   booking_status,
  to_status     booking_status,
  actor_type    text NOT NULL CHECK (actor_type IN ('system', 'customer', 'admin', 'flow')),
  admin_user_id uuid REFERENCES admin_users(id),
  data          jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX booking_events_booking_idx ON booking_events (booking_id, created_at);

-- ========== pagos ==========
CREATE TABLE payments (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id             uuid NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  provider               payment_provider NOT NULL,
  status                 payment_status NOT NULL DEFAULT 'pending',
  amount                 integer NOT NULL CHECK (amount > 0),
  currency               char(3) NOT NULL DEFAULT 'CLP',
  commerce_order         text UNIQUE,          -- Flow commerceOrder: '<code>-<n>' (n = intento)
  flow_token             text UNIQUE,
  flow_order             bigint UNIQUE,
  flow_status            smallint,             -- 1 pendiente, 2 pagada, 3 rechazada, 4 anulada
  payment_url            text,                 -- url + '?token=' + token
  method_detail          text,                 -- 'Webpay', 'Transferencia Banco Estado', ...
  reference              text,                 -- nº de transferencia / comprobante
  raw_payload            jsonb,                -- última respuesta de getStatus
  paid_at                timestamptz,
  registered_by_admin_id uuid REFERENCES admin_users(id),   -- pagos manuales
  notes                  text,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CHECK (provider <> 'flow' OR commerce_order IS NOT NULL)
);
CREATE INDEX payments_booking_idx ON payments (booking_id);
CREATE INDEX payments_status_idx  ON payments (status, created_at);
CREATE INDEX payments_paid_at_idx ON payments (paid_at) WHERE status = 'paid';

-- ========== bloqueos ==========
CREATE TABLE date_blocks (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id    uuid NOT NULL REFERENCES accommodations(id) ON DELETE CASCADE,
  start_date          date NOT NULL,         -- primera noche bloqueada (inclusive)
  end_date            date NOT NULL,         -- última noche bloqueada (inclusive)
  period              daterange GENERATED ALWAYS AS (daterange(start_date, end_date, '[]')) STORED,  -- normaliza a [start, end+1)
  reason              text NOT NULL,
  created_by_admin_id uuid REFERENCES admin_users(id),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);
CREATE INDEX date_blocks_acc_period_idx ON date_blocks USING gist (accommodation_id, period);

-- ========== correos / ajustes ==========
CREATE TABLE email_logs (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id          uuid REFERENCES bookings(id) ON DELETE SET NULL,
  template            text NOT NULL,
  to_email            citext NOT NULL,
  subject             text NOT NULL,
  status              email_status NOT NULL,
  dedupe_key          text UNIQUE,           -- 'customer_booking_confirmed:<bookingId>' evita duplicados
  provider_message_id text,
  error               text,
  metadata            jsonb NOT NULL DEFAULT '{}'::jsonb,
  sent_at             timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX email_logs_booking_idx ON email_logs (booking_id);
CREATE INDEX email_logs_created_idx ON email_logs (created_at DESC);

CREATE TABLE app_settings (
  key                 text PRIMARY KEY,
  value               jsonb NOT NULL,
  description         text,
  updated_by_admin_id uuid REFERENCES admin_users(id),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
```

**Semántica de rangos (importante para ambos devs):**
- `bookings.stay` = `[check_in, check_out)` → noches ocupadas. Dos reservas consecutivas (una sale el 10, otra entra el 10) **no** se solapan.
- `date_blocks` y `seasonal_rates` se editan con fechas **inclusivas** de noches (`start_date`…`end_date`); el `daterange '[]'` se normaliza internamente a `[start, end+1)`.

**Por qué el EXCLUDE incluye `pending_payment`:** una reserva pendiente retiene las fechas mientras el cliente paga. Las pendientes vencidas pero aún no barridas se marcan `expired` **dentro de la misma transacción** antes de insertar (ver §5.4 `POST /api/bookings`), así la restricción nunca bloquea fechas liberadas.

### 4.4 `app_settings` (claves y defaults del seed)

| key | value (default) | Uso |
|---|---|---|
| `payment.mode` | `"deposit"` | `full` \| `deposit` \| `customer_choice` |
| `payment.deposit_percent` | `50` | % de abono cuando corresponde |
| `booking.hold_minutes` | `30` | Minutos que una reserva pendiente retiene fechas (también `timeout` del pago Flow) |
| `booking.reminder_minutes_before` | `15` | Ventana para el correo "tu reserva está por expirar" |
| `booking.min_lead_days` | `0` | Anticipación mínima (0 = se puede reservar para hoy) |
| `booking.max_advance_days` | `365` | Ventana máxima de reserva |
| `stay.check_in_time` | `"15:00"` | Mostrado en correos y estado |
| `stay.check_out_time` | `"12:00"` | ídem |
| `policy.cancellation_text` | texto provisorio (Q4) | Mostrado en wizard y correos |
| `notify.owner_emails` | `["riquelmeana214@gmail.com"]` | Destinatarios de avisos a la dueña |
| `notify.owner_on_pending` | `true` | Avisar a la dueña también al crear reservas pendientes |

### 4.5 Máquina de estados de `bookings.status`

```mermaid
stateDiagram-v2
  [*] --> pending_payment: web / manual
  [*] --> confirmed: manual (pago acordado)
  pending_payment --> confirmed: pago Flow aprobado / pago manual / admin
  pending_payment --> expired: barrido (expires_at < now)
  pending_payment --> cancelled: admin
  expired --> confirmed: pago tardío aprobado (si fechas libres) / admin reactiva
  expired --> pending_payment: cliente reintenta pago (si fechas libres)
  confirmed --> cancelled: admin
  confirmed --> completed: barrido (check_out < hoy) / admin
  cancelled --> [*]
  completed --> [*]
```

Transiciones no listadas → `409 INVALID_TRANSITION`. Implementadas en `server/src/modules/bookings/bookingStatus.js` (función pura, testeada).

### 4.6 Seed (`npm run db:seed`, idempotente)

- `admin_users`: emails de `SEED_ADMIN_EMAILS` (default `riquelmeana214@gmail.com`, rol `owner`).
- `accommodations` (+ 1 imagen cover c/u), textos y specs copiados literal de `index.html`:

| slug | name | type | capacidad | dorm./baños | imagen cover | precio base* | mín. noches* |
|---|---|---|---|---|---|---|---|
| `brisa-marina` | Cabaña Brisa Marina | cabin | 2–3 | 1 / 1 | `/img/cabana-habitacion2.jpg` | 45.000 | 2 |
| `ola-serena` | Cabaña Ola Serena | cabin | 2–4 | 1 / 1 | `/img/cabana-habitacion1.jpg` | 50.000 | 2 |
| `arena-dorada` | Cabaña Arena Dorada | cabin | 4–5 | 1 / 1 | `/img/cabana-habitacion3.jpg` | 60.000 | 2 |
| `sol-poniente` | Cabaña Sol Poniente | cabin | 4–6 | 2 / 1 | `/img/hero-bg.jpg` | 70.000 | 2 |
| `casa-independiente` | Casa Independiente El Quisco | house | 1–10 | 3 / 1 | `/img/casa-independiente.jpg` | 120.000 | 2 |

\* Valores provisorios (Q1, Q2). Captions de lightbox: los `data-caption` actuales.

- `extras`: `piscina` (Piscina Privada, 10.000, `per_stay`, max 1), `tinaja` (Tinaja Caliente a Leña, 25.000, `per_unit` = sesión, max 5). *Provisorios (Q3).*
- `app_settings`: defaults de §4.4.

---

## 5. Contrato REST API

Base: `/api`. JSON UTF-8 (`camelCase` en JSON, `snake_case` en BD). Validación con **zod** en cada ruta (`validate({ body, query, params })`); los schemas viven en `*.schemas.js` de cada módulo.

### 5.1 Formato de error (todas las rutas)

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Los datos enviados no son válidos.",
    "details": [{ "path": "customer.email", "message": "Email inválido" }],
    "requestId": "b6f1c2e0-…"
  }
}
```

| HTTP | `code` | Cuándo |
|---|---|---|
| 400 | `VALIDATION_ERROR` | zod falla (incluye `details`) |
| 401 | `UNAUTHORIZED` | sin sesión admin / token de reserva inválido |
| 403 | `FORBIDDEN` | email no autorizado / rol insuficiente / CSRF guard |
| 404 | `NOT_FOUND` | recurso inexistente |
| 409 | `DATES_UNAVAILABLE` | solapamiento con reserva o bloqueo (incluye `details.conflicts` si admin) |
| 409 | `INVALID_TRANSITION` | cambio de estado no permitido |
| 409 | `IDEMPOTENCY_CONFLICT` | misma `Idempotency-Key` con cuerpo distinto |
| 410 | `BOOKING_EXPIRED` | intento de pago sobre reserva expirada sin fechas libres |
| 422 | `MIN_NIGHTS` / `CAPACITY_EXCEEDED` / `DATE_OUT_OF_RANGE` / `EXTRA_UNAVAILABLE` | reglas de negocio |
| 429 | `RATE_LIMITED` | límite de solicitudes |
| 502 | `PAYMENT_PROVIDER_ERROR` | Flow falló |
| 500 | `INTERNAL_ERROR` | no controlado (mensaje genérico, detalle solo en logs) |

Paginación (listas admin): query `page` (1..), `pageSize` (default 20, máx 100); respuesta `{ "items": [...], "page": 1, "pageSize": 20, "total": 134 }`.

Autenticación por columna **Auth**: `public` · `token` (token de reserva en `?t=` o header `X-Booking-Token`) · `admin` (cookie `bq_admin`) · `owner` (admin con rol owner) · `cron` (`Authorization: Bearer CRON_SECRET`) · `flow` (server-to-server; se verifica consultando a Flow).

### 5.2 Resumen de endpoints

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| GET | `/api/health` | public | `{ status:'ok', db:'ok', version }` |
| GET | `/api/config` | public | Parámetros públicos (abono, horarios, política, contacto) |
| GET | `/api/accommodations` | public | Lista de alojamientos activos |
| GET | `/api/accommodations/:slug` | public | Detalle |
| GET | `/api/accommodations/:slug/availability` | public | Noches no disponibles en un rango |
| GET | `/api/availability` | public | Qué alojamientos están libres para un rango |
| GET | `/api/extras` | public | Extras activos |
| POST | `/api/quote` | public | Cotización |
| POST | `/api/bookings` | public | Crea reserva pendiente + URL de pago Flow |
| GET | `/api/bookings/:code` | token | Ver reserva |
| POST | `/api/bookings/:code/pay` | token | Nuevo link de pago (reintento) |
| POST | `/api/payments/flow/confirm` | flow | Webhook `urlConfirmation` |
| GET, POST | `/api/payments/flow/return` | public | `urlReturn` → redirige a `/pago/retorno` |
| GET | `/api/cron/sweep` | cron | Expira, recuerda, completa, concilia |
| POST | `/api/admin/auth/google` | public | Login con ID token de Google |
| POST | `/api/admin/auth/dev-login` | public (solo dev) | Bypass local |
| GET | `/api/admin/auth/me` | admin | Usuario actual |
| POST | `/api/admin/auth/logout` | admin | Borra cookie |
| GET | `/api/admin/dashboard` | admin | Estadísticas |
| GET | `/api/admin/calendar` | admin | Eventos (reservas + bloqueos) por alojamiento |
| GET, POST | `/api/admin/bookings` | admin | Listar / crear manual |
| GET, PATCH | `/api/admin/bookings/:id` | admin | Detalle / editar |
| POST | `/api/admin/bookings/:id/status` | admin | Cambiar estado |
| POST | `/api/admin/bookings/:id/payments` | admin | Registrar pago manual |
| POST | `/api/admin/bookings/:id/payment-link` | admin | Generar link Flow (abono/saldo) |
| POST | `/api/admin/bookings/:id/emails` | admin | Reenviar correo |
| GET | `/api/admin/payments` | admin | Listar pagos |
| POST | `/api/admin/payments/:id/void` | admin | Anular pago manual |
| POST | `/api/admin/payments/:id/refund` | owner | Marcar reembolsado (la devolución se hace en Flow/banco) |
| GET | `/api/admin/customers` | admin | Listar/buscar |
| GET, PATCH | `/api/admin/customers/:id` | admin | Detalle (con reservas) / editar |
| GET, POST | `/api/admin/accommodations` | admin | Listar (incluye inactivos) / crear |
| GET, PATCH | `/api/admin/accommodations/:id` | admin | Detalle / editar precios, capacidad, textos |
| POST | `/api/admin/accommodations/:id/images` | admin | Agregar imagen (por URL) |
| PATCH, DELETE | `/api/admin/accommodation-images/:imageId` | admin | Editar / borrar imagen |
| GET, POST | `/api/admin/seasonal-rates` | admin | Listar / crear (acepta varios `accommodationIds`) |
| PATCH, DELETE | `/api/admin/seasonal-rates/:id` | admin | Editar / borrar |
| GET, POST | `/api/admin/extras` | admin | Listar / crear |
| PATCH, DELETE | `/api/admin/extras/:id` | admin | Editar / desactivar |
| GET, POST | `/api/admin/date-blocks` | admin | Listar / crear |
| PATCH, DELETE | `/api/admin/date-blocks/:id` | admin | Editar / borrar |
| GET | `/api/admin/email-logs` | admin | Registro de correos |
| GET, PUT | `/api/admin/settings` | admin / owner (PUT) | Ajustes de negocio |
| GET, POST | `/api/admin/admin-users` | owner | Allowlist |
| PATCH, DELETE | `/api/admin/admin-users/:id` | owner | Editar rol/activo / quitar |

### 5.3 Endpoints públicos (detalle)

#### `GET /api/config`
```json
{
  "currency": "CLP",
  "payment": { "mode": "deposit", "depositPercent": 50, "provider": "flow" },
  "booking": { "holdMinutes": 30, "minLeadDays": 0, "maxAdvanceDays": 365 },
  "stay": { "checkInTime": "15:00", "checkOutTime": "12:00" },
  "policy": { "cancellationText": "…" },
  "contact": {
    "address": "Av. Francia 0149, 2701648 San Antonio, El Quisco, Valparaíso, Chile",
    "phone": "+56 9 6250 5955", "whatsapp": "56962505955", "email": "riquelmeana214@gmail.com"
  },
  "today": "2026-11-16"
}
```

#### `GET /api/accommodations`
Respuesta (también es el shape de `client/src/data/accommodations.fallback.json`):
```json
{
  "items": [
    {
      "id": "8c1f…",
      "slug": "brisa-marina",
      "type": "cabin",
      "name": "Cabaña Brisa Marina",
      "slogan": "Intimidad y calidez a minutos de la playa",
      "description": "Cabaña acogedora y luminosa, …",
      "tagText": null,
      "badgeText": null,
      "locationNote": null,
      "specsTitle": "¿Qué contempla esta cabaña?",
      "specs": [
        { "label": "Capacidad", "value": "2 a 3 personas" },
        { "label": "Dormitorios", "value": "1 Dorm. (Cama 2 plazas)" },
        { "label": "Baño", "value": "1 Baño privado c/ agua caliente" },
        { "label": "Cocina", "value": "Totalmente equipada" },
        { "label": "Entretenimiento", "value": "TV cable & WiFi" },
        { "label": "Estacionamiento", "value": "1 Vehículo incluido" }
      ],
      "capacityMin": 2,
      "capacityMax": 3,
      "bedrooms": 1,
      "bathrooms": 1,
      "pricePerNight": 45000,
      "minNights": 2,
      "currency": "CLP",
      "images": [
        { "id": "…", "url": "/img/cabana-habitacion2.jpg", "alt": "Dormitorio Cabaña 1", "caption": "Cabaña Brisa Marina", "isCover": true, "sortOrder": 0 }
      ],
      "sortOrder": 1
    }
  ]
}
```
`GET /api/accommodations/:slug` → el objeto sin envoltorio `items`. 404 si no existe o inactivo.

#### `GET /api/accommodations/:slug/availability?from=YYYY-MM-DD&to=YYYY-MM-DD`
- `to` exclusivo; rango máximo 400 días; default `from=hoy`, `to=hoy+180`.
- Considera reservas `confirmed`/`completed`, `pending_payment` **no vencidas** (`expires_at IS NULL OR expires_at > now()`) y `date_blocks`.
```json
{
  "slug": "brisa-marina",
  "from": "2026-12-01",
  "to": "2027-03-01",
  "minNights": 2,
  "unavailableNights": ["2026-12-24", "2026-12-25", "2026-12-26"],
  "seasonalRates": [
    { "startDate": "2027-01-01", "endDate": "2027-02-28", "pricePerNight": 65000, "minNights": 3, "name": "Temporada alta" }
  ]
}
```
Regla de UI: una fecha D es seleccionable como check-in si `D ∉ unavailableNights`; un rango `[in, out)` es válido si ninguna noche del rango está en `unavailableNights` (el día `out` puede estar ocupado).

#### `GET /api/availability?checkIn=&checkOut=&guests=`
```json
{
  "checkIn": "2027-01-10", "checkOut": "2027-01-13", "guests": 4,
  "items": [
    { "slug": "arena-dorada", "name": "Cabaña Arena Dorada", "available": true, "reason": null, "lodgingTotal": 195000 },
    { "slug": "brisa-marina", "name": "Cabaña Brisa Marina", "available": false, "reason": "CAPACITY_EXCEEDED", "lodgingTotal": null }
  ]
}
```
`reason ∈ null | DATES_UNAVAILABLE | CAPACITY_EXCEEDED | MIN_NIGHTS`.

#### `GET /api/extras`
```json
{ "items": [
  { "id": "…", "slug": "piscina", "name": "Piscina Privada", "description": "…", "price": 10000, "pricingUnit": "per_stay", "maxQuantity": 1, "imageUrl": "/img/piscina.jpg" },
  { "id": "…", "slug": "tinaja", "name": "Tinaja Caliente a Leña", "description": "…", "price": 25000, "pricingUnit": "per_unit", "maxQuantity": 5, "imageUrl": "/img/tinaja.jpg" }
] }
```

#### `POST /api/quote`
Request (zod):
```js
z.object({
  accommodationSlug: z.string().regex(/^[a-z0-9-]+$/),
  checkIn: isoDate, checkOut: isoDate,            // checkOut > checkIn
  guests: z.number().int().min(1).max(20),
  extras: z.array(z.object({ slug: z.string(), quantity: z.number().int().min(1) })).max(10).default([]),
  paymentMode: z.enum(['full', 'deposit']).optional()   // solo se respeta si config = customer_choice
})
```
Response 200 (siempre 200 si el request es válido; `available`/`issues` indican problemas de negocio):
```json
{
  "accommodation": { "slug": "brisa-marina", "name": "Cabaña Brisa Marina" },
  "checkIn": "2027-01-10", "checkOut": "2027-01-13", "nights": 3, "guests": 2,
  "available": true,
  "issues": [],
  "nightly": [
    { "date": "2027-01-10", "price": 65000, "rateName": "Temporada alta" },
    { "date": "2027-01-11", "price": 65000, "rateName": "Temporada alta" },
    { "date": "2027-01-12", "price": 65000, "rateName": "Temporada alta" }
  ],
  "extras": [
    { "slug": "tinaja", "name": "Tinaja Caliente a Leña", "pricingUnit": "per_unit", "unitPrice": 25000, "quantity": 2, "subtotal": 50000 }
  ],
  "minNights": 3,
  "lodgingTotal": 195000,
  "extrasTotal": 50000,
  "discountTotal": 0,
  "total": 245000,
  "paymentMode": "deposit",
  "depositPercent": 50,
  "amountDueNow": 122500,
  "balanceDue": 122500,
  "currency": "CLP"
}
```
`issues[]`: `{ "code": "MIN_NIGHTS" | "CAPACITY_EXCEEDED" | "DATES_UNAVAILABLE" | "DATE_OUT_OF_RANGE" | "EXTRA_UNAVAILABLE", "message": "…" }`.

**Reglas de precio (pricing.service.js — función pura, la misma para quote y booking):**
- Por cada noche D de `[checkIn, checkOut)`: precio = `seasonal_rates.price_per_night` activa que contenga D, si no `base_price_per_night`.
- `minNights` = `min_nights` de la temporada que contiene la noche de check-in, si existe; si no, el del alojamiento.
- Extras: `per_stay` → `price × quantity`; `per_night` → `price × nights × quantity`; `per_unit` → `price × quantity`. `quantity ≤ maxQuantity`.
- `total = lodgingTotal + extrasTotal − discountTotal`.
- `amountDueNow` = `total` si modo `full`; si `deposit` = `Math.ceil(total × pct / 100)`; `balanceDue = total − amountDueNow`.

#### `POST /api/bookings`
Headers: `Idempotency-Key: <uuid>` (recomendado). Request:
```js
z.object({
  accommodationSlug, checkIn, checkOut, guests, extras, paymentMode,   // igual que quote
  customer: z.object({
    fullName: z.string().trim().min(3).max(120),
    email: z.string().trim().toLowerCase().email().max(160),
    phone: z.string().trim().regex(/^\+?[0-9 ]{8,16}$/),
    rut: z.string().trim().optional()          // validado con dígito verificador si viene
  }),
  notes: z.string().trim().max(1000).optional(),
  acceptTerms: z.literal(true)
})
```
Response **201**:
```json
{
  "booking": {
    "code": "BQ-7K3M9P",
    "status": "pending_payment",
    "accommodation": { "slug": "brisa-marina", "name": "Cabaña Brisa Marina" },
    "checkIn": "2027-01-10", "checkOut": "2027-01-13", "nights": 3, "guests": 2,
    "total": 245000, "amountDueNow": 122500, "balanceDue": 122500, "currency": "CLP",
    "expiresAt": "2026-11-16T21:30:00.000Z"
  },
  "accessToken": "Zk2…(43 chars base64url)",
  "payment": { "provider": "flow", "redirectUrl": "https://sandbox.flow.cl/app/web/pay.php?token=…" }
}
```
Errores: 409 `DATES_UNAVAILABLE`, 422 `MIN_NIGHTS`/`CAPACITY_EXCEEDED`/`DATE_OUT_OF_RANGE`, 502 `PAYMENT_PROVIDER_ERROR` (la reserva queda `expired` y libera fechas).

**Algoritmo (bookings.service.js):**
1. Validar body. Si `Idempotency-Key` ya existe → devolver la misma respuesta (si el cuerpo difiere → 409 `IDEMPOTENCY_CONFLICT`).
2. `BEGIN`.
3. `SELECT … FROM accommodations WHERE slug=$1 AND is_active FOR UPDATE` → serializa reservas del mismo alojamiento.
4. Barrido local: `UPDATE bookings SET status='expired', expired_at=now() WHERE accommodation_id=$1 AND status='pending_payment' AND expires_at < now() RETURNING id` (+ `booking_events`).
5. Verificar `date_blocks` que solapen → 409.
6. Calcular cotización en servidor (nunca se confía en montos del cliente). Si hay `issues` → 422/409.
7. Upsert `customers` por email (`ON CONFLICT (email) DO UPDATE SET full_name, phone, rut = COALESCE(EXCLUDED.rut, customers.rut)`).
8. Generar `code` (`BQ-` + 6 chars de `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, reintento ante colisión) y `accessToken` (32 bytes aleatorios base64url; se guarda `sha256`).
9. `INSERT bookings` con `expires_at = now() + hold_minutes`, `booking_extras`, `booking_events(created)`. Si PostgreSQL devuelve `23P01` (exclusion_violation) → 409 `DATES_UNAVAILABLE`.
10. `INSERT payments (provider='flow', status='pending', amount=amount_due_now, commerce_order='<code>-1')`. `COMMIT`.
11. Fuera de la transacción: `flow.createPayment(...)` (§6). Éxito → guardar `flow_token`, `flow_order`, `payment_url`. Error → booking `expired` + 502.
12. Correos: `customer_booking_received` y `owner_new_booking` (si `notify.owner_on_pending`). Fallos de correo **no** fallan la reserva (quedan en `email_logs` como `failed`).
13. 201.

#### `GET /api/bookings/:code` (token)
Token en `?t=` o header `X-Booking-Token`; se compara `sha256(token)` con `access_token_hash` usando `crypto.timingSafeEqual`. Error → 404 (no revelar existencia).
```json
{
  "code": "BQ-7K3M9P",
  "status": "confirmed",
  "accommodation": { "slug": "brisa-marina", "name": "Cabaña Brisa Marina", "coverImage": "/img/cabana-habitacion2.jpg" },
  "checkIn": "2027-01-10", "checkOut": "2027-01-13", "nights": 3, "guests": 2,
  "extras": [{ "slug": "tinaja", "name": "Tinaja Caliente a Leña", "quantity": 2, "subtotal": 50000 }],
  "totals": { "lodgingTotal": 195000, "extrasTotal": 50000, "discountTotal": 0, "total": 245000, "amountDueNow": 122500, "amountPaid": 122500, "balanceDue": 122500, "currency": "CLP" },
  "paymentMode": "deposit",
  "expiresAt": null,
  "customer": { "fullName": "Marcela Gómez", "email": "marcela@ejemplo.com", "phone": "+56 9 1234 5678" },
  "payments": [{ "provider": "flow", "status": "paid", "amount": 122500, "paidAt": "2026-11-16T21:10:00.000Z" }],
  "stayInfo": { "checkInTime": "15:00", "checkOutTime": "12:00", "address": "Av. Francia 0149, …", "whatsapp": "56962505955" },
  "canRetryPayment": false,
  "createdAt": "2026-11-16T21:00:00.000Z"
}
```

#### `POST /api/bookings/:code/pay` (token)
Si `pending_payment` y no vencida → nuevo pago Flow (`commerce_order = <code>-<n+1>`; los pagos `pending` anteriores pasan a `cancelled`). Si `expired` → intenta reactivar (`status='pending_payment'`, nuevo `expires_at`; `23P01` → 410 `BOOKING_EXPIRED`). Response `{ "payment": { "provider": "flow", "redirectUrl": "…" }, "expiresAt": "…" }`.

#### `POST /api/payments/flow/confirm` (webhook Flow)
`Content-Type: application/x-www-form-urlencoded`, body `token=<flow_token>`. Respuesta `200 "OK"` tras procesar; `500` si falla la persistencia (Flow reintentará y el barrido concilia). Detalle en §6.3.

#### `GET|POST /api/payments/flow/return`
Flow redirige el navegador con **POST** `token=…` (se acepta también GET `?token=` por robustez). El servidor ejecuta el mismo `processFlowToken(token)` que el webhook (idempotente) y responde `303 See Other` → `${CLIENT_PUBLIC_URL}/pago/retorno?code=BQ-7K3M9P&result=paid|pending|rejected`. Token desconocido → `result=error`.

### 5.4 Endpoints admin (detalle)

Todas requieren cookie `bq_admin` válida y admin activo. Mutaciones (`POST/PATCH/PUT/DELETE`) requieren además `Content-Type: application/json` y `X-Requested-With: fetch` (§10).

#### Auth
- `POST /api/admin/auth/google` body `{ "credential": "<ID token JWT de Google>" }` → verifica con `OAuth2Client.verifyIdToken({ idToken, audience: GOOGLE_CLIENT_ID })`, exige `email_verified`, busca `admin_users` activo por email; actualiza `full_name`, `picture_url`, `last_login_at`; firma JWT HS256 `{ sub, email, role }` con `ADMIN_JWT_SECRET`, `exp = ADMIN_SESSION_HOURS` (12 h); `Set-Cookie: bq_admin=…; HttpOnly; Secure(prod); SameSite=Strict; Path=/api; Max-Age=43200`. 200 `{ "user": { "id", "email", "fullName", "pictureUrl", "role" } }`. 403 `FORBIDDEN` si no está en la allowlist.
- `POST /api/admin/auth/dev-login` body `{ "email"?: string }` (default primer owner) → solo existe si `AUTH_DEV_BYPASS=true` **y** `NODE_ENV !== 'production'` (si no, 404). El servidor **se niega a arrancar** con `AUTH_DEV_BYPASS=true` en producción.
- `GET /api/admin/auth/me` → `{ "user": {...} }` / 401.
- `POST /api/admin/auth/logout` → borra cookie, 204.

#### `GET /api/admin/dashboard?from=&to=` (default: mes en curso)
```json
{
  "range": { "from": "2026-11-01", "to": "2026-12-01" },
  "kpis": {
    "revenuePaid": 1850000,
    "pendingBalance": 420000,
    "newBookings": 14,
    "confirmedBookings": 11,
    "pendingPayment": 2,
    "occupancyRate": 0.62,
    "attentionRequired": 1
  },
  "upcomingCheckIns": [
    { "id": "…", "code": "BQ-7K3M9P", "accommodationName": "Cabaña Brisa Marina", "customerName": "Marcela Gómez", "checkIn": "2026-11-18", "checkOut": "2026-11-20", "guests": 2, "status": "confirmed", "balanceDue": 45000 }
  ],
  "recentBookings": [ { "id": "…", "code": "…", "createdAt": "…", "status": "pending_payment", "source": "web", "total": 245000, "accommodationName": "…", "customerName": "…" } ],
  "occupancyByAccommodation": [ { "slug": "brisa-marina", "name": "…", "bookedNights": 18, "availableNights": 30, "rate": 0.6 } ]
}
```
`upcomingCheckIns` = próximos 7 días; `revenuePaid` = suma `payments.paid` con `paid_at` en rango.

#### `GET /api/admin/calendar?from=&to=&accommodationId=`
```json
{
  "accommodations": [{ "id": "…", "slug": "brisa-marina", "name": "Cabaña Brisa Marina" }],
  "events": [
    { "type": "booking", "id": "…", "accommodationId": "…", "start": "2026-12-20", "end": "2026-12-23", "status": "confirmed", "code": "BQ-7K3M9P", "label": "Marcela Gómez (2)", "source": "web" },
    { "type": "block", "id": "…", "accommodationId": "…", "start": "2027-03-01", "end": "2027-03-06", "reason": "Mantención" }
  ]
}
```
`end` siempre exclusivo (para bloqueos se devuelve `end_date + 1`).

#### Reservas
- `GET /api/admin/bookings?status=&source=&accommodationId=&from=&to=&q=&attention=&sort=-createdAt&page=&pageSize=` (`from/to` filtran por solape con la estadía; `q` busca en código, nombre, email, teléfono). Ítem:
```json
{ "id": "…", "code": "BQ-7K3M9P", "status": "confirmed", "source": "web",
  "accommodation": { "id": "…", "name": "Cabaña Brisa Marina" },
  "customer": { "id": "…", "fullName": "Marcela Gómez", "email": "…", "phone": "…" },
  "checkIn": "…", "checkOut": "…", "nights": 3, "guests": 2,
  "total": 245000, "amountPaid": 122500, "balanceDue": 122500,
  "expiresAt": null, "requiresAttention": false, "createdAt": "…" }
```
- `GET /api/admin/bookings/:id` → ítem anterior + `extras[]`, `payments[]` (completos, sin `raw_payload` salvo `?include=raw`), `events[]`, `emails[]`, `customerNotes`, `adminNotes`, `priceBreakdown`, `paymentMode`, `depositPercent`, `amountDueNow`, `attentionReason`.
- `POST /api/admin/bookings` (manual):
```js
z.object({
  accommodationId: z.string().uuid(),
  checkIn, checkOut, guests,
  extras: z.array(z.object({ extraId: z.string().uuid(), quantity: z.number().int().min(1) })).default([]),
  customer: z.object({ fullName, email, phone, rut: optional }),
  source: z.enum(['manual', 'whatsapp']).default('whatsapp'),
  status: z.enum(['confirmed', 'pending_payment']).default('confirmed'),
  holdHours: z.number().int().min(1).max(168).optional(),   // si pending_payment; omitido = no expira
  totalOverride: z.number().int().min(0).optional(),        // precio pactado; guarda discount_total = cotizado - override
  paymentMode: z.enum(['full', 'deposit']).default('full'),
  adminNotes: z.string().max(2000).optional(),
  initialPayment: z.object({ provider: z.enum(['transfer', 'cash']), amount: z.number().int().positive(), paidAt: isoDateTime.optional(), reference: z.string().optional() }).optional(),
  sendCustomerEmail: z.boolean().default(true)
})
```
  → 201 detalle. 409 `DATES_UNAVAILABLE` con `details.conflicts: [{ type, id, code?, start, end }]`. Envía `owner_new_booking` y (si `sendCustomerEmail`) `customer_booking_confirmed`.
- `PATCH /api/admin/bookings/:id` body parcial `{ accommodationId?, checkIn?, checkOut?, guests?, adminNotes?, customerNotes?, totalOverride?, extras? }` → recalcula montos si cambian fechas/extras (salvo `totalOverride`); revalida solapamiento; 200 detalle.
- `POST /api/admin/bookings/:id/status` body `{ "status": "cancelled" | "confirmed" | "completed", "reason"?: string, "notifyCustomer"?: boolean }` → valida máquina de estados; 200 detalle.
- `POST /api/admin/bookings/:id/payments` body `{ "provider": "transfer" | "cash", "amount": 50000, "paidAt"?: iso, "reference"?: string, "notes"?: string }` → crea `payments` `paid`, recalcula `amount_paid`; si booking `pending_payment` y `amount_paid ≥ amount_due_now` → `confirmed`. Envía `owner_payment_confirmed` (y `customer_booking_confirmed` si se confirma). 201 `{ payment, booking }`.
- `POST /api/admin/bookings/:id/payment-link` body `{ "amount": 122500 }` → crea pago Flow pendiente y devuelve `{ "redirectUrl": "…" }` para enviar por WhatsApp (cobro de saldo/abono de reservas manuales).
- `POST /api/admin/bookings/:id/emails` body `{ "template": "customer_booking_confirmed" | "customer_booking_received" }` → reenvía (ignora dedupe), 202.

#### Pagos
- `GET /api/admin/payments?provider=&status=&from=&to=&q=&page=` → ítems `{ id, booking: { id, code }, customerName, provider, status, amount, paidAt, methodDetail, reference, flowOrder, createdAt, registeredBy: { email } | null }` + `summary: { paidTotal, count }`.
- `POST /api/admin/payments/:id/void` (solo `transfer|cash`) body `{ reason }` → `voided`, recalcula `amount_paid`.
- `POST /api/admin/payments/:id/refund` (owner) body `{ reason }` → `refunded`, recalcula.

#### Clientes
- `GET /api/admin/customers?q=&page=` → `{ id, fullName, email, phone, rut, bookingsCount, totalPaid, lastStay, createdAt }`.
- `GET /api/admin/customers/:id` → cliente + `bookings[]` resumidas.
- `PATCH /api/admin/customers/:id` → `{ fullName?, phone?, rut?, notes? }` (email no editable: es la clave de upsert).

#### Alojamientos, imágenes, temporadas, extras
- `GET /api/admin/accommodations` → como público pero incluye `isActive`, `basePricePerNight` y temporadas.
- `POST /api/admin/accommodations` / `PATCH /api/admin/accommodations/:id` body (parcial en PATCH): `{ slug, type, name, slogan, description, tagText, badgeText, locationNote, specsTitle, specs: [{label, value}], capacityMin, capacityMax, bedrooms, bathrooms, basePricePerNight, minNights, sortOrder, isActive }`.
- `POST /api/admin/accommodations/:id/images` `{ url, alt, caption?, sortOrder?, isCover? }`; `PATCH|DELETE /api/admin/accommodation-images/:imageId`.
- `GET /api/admin/seasonal-rates?accommodationId=` ; `POST` `{ accommodationIds: uuid[], name, startDate, endDate, pricePerNight, minNights? }` (crea una fila por alojamiento; 409 si solapa) ; `PATCH|DELETE /:id`.
- `GET|POST /api/admin/extras`, `PATCH /api/admin/extras/:id` `{ name, description, price, pricingUnit, maxQuantity, imageUrl, isActive, sortOrder }`, `DELETE` = desactivar.

> Subida de archivos de imagen: **fuera de alcance v1** (las fotos se referencian por URL, p. ej. `/img/...` incluidas en el deploy del cliente). Ver Q9.

#### Bloqueos
- `GET /api/admin/date-blocks?accommodationId=&from=&to=` → `{ items: [{ id, accommodationId, accommodationName, startDate, endDate, reason, createdBy: { email }, createdAt }] }`.
- `POST` `{ accommodationIds: uuid[], startDate, endDate, reason }` (inclusivo) → bloquea cada alojamiento indicado; 409 `DATES_UNAVAILABLE` con `conflicts` si choca con reservas activas (no se permite bloquear sobre reservas). Usa el mismo `FOR UPDATE` sobre el alojamiento que la creación de reservas.
- `PATCH /:id` `{ startDate?, endDate?, reason? }` ; `DELETE /:id` → 204.

#### Correos
- `GET /api/admin/email-logs?bookingId=&status=&template=&page=` → `{ id, bookingId, bookingCode, template, toEmail, subject, status, error, sentAt, createdAt }`.

#### Ajustes y administradores
- `GET /api/admin/settings` → `{ "payment.mode": "deposit", "payment.deposit_percent": 50, ... }` ; `PUT` (owner) mismo objeto parcial, validado por clave.
- `GET|POST /api/admin/admin-users` (owner) `{ email, role }` ; `PATCH /:id` `{ role?, isActive? }` ; `DELETE /:id` (no se puede borrar el último owner ni a uno mismo).

#### Cron
- `GET /api/cron/sweep` con `Authorization: Bearer ${CRON_SECRET}` → `{ "expired": 2, "reminded": 1, "completed": 3, "reconciled": 0 }` (§8).

---

## 6. Integración Flow

### 6.1 Firma

Todas las llamadas a Flow llevan `apiKey` y el parámetro `s` = HMAC-SHA256 (hex) de la cadena formada por **los nombres de parámetro ordenados alfabéticamente, concatenando nombre+valor sin separadores**, firmada con `FLOW_SECRET_KEY`.

```js
// server/src/modules/payments/flow.signature.js
import crypto from 'node:crypto';
export function signFlowParams(params, secretKey) {
  const toSign = Object.keys(params)
    .filter((k) => k !== 's' && params[k] !== undefined && params[k] !== null)
    .sort()
    .map((k) => `${k}${params[k]}`)
    .join('');
  return crypto.createHmac('sha256', secretKey).update(toSign, 'utf8').digest('hex');
}
// POST: body application/x-www-form-urlencoded con params + s
// GET : querystring con params + s
```
Test unitario obligatorio con un vector conocido.

### 6.2 `payment/create`

`POST ${FLOW_API_URL}/payment/create` (form-urlencoded):

| Param | Valor |
|---|---|
| `apiKey` | `FLOW_API_KEY` |
| `commerceOrder` | `payments.commerce_order` (`BQ-7K3M9P-1`) |
| `subject` | `Reserva BQ-7K3M9P · Cabaña Brisa Marina · 10–13 ene 2027` (≤ 255) |
| `currency` | `CLP` |
| `amount` | `payments.amount` (entero) |
| `email` | email del cliente |
| `urlConfirmation` | `${API_PUBLIC_URL}/api/payments/flow/confirm` |
| `urlReturn` | `${API_PUBLIC_URL}/api/payments/flow/return` |
| `paymentMethod` | `FLOW_PAYMENT_METHOD` (9 = todos) |
| `timeout` | `hold_minutes × 60` (el link expira junto con la retención) |
| `optional` | `JSON.stringify({ bookingCode })` |
| `s` | firma |

Respuesta `{ url, token, flowOrder }` → `redirectUrl = url + '?token=' + token`.

### 6.3 Confirmación (webhook + retorno), idempotente

```mermaid
sequenceDiagram
  autonumber
  actor C as Cliente
  participant W as SPA (client)
  participant A as API (server)
  participant DB as PostgreSQL
  participant F as Flow
  participant M as SMTP

  C->>W: Completa wizard y presiona "Pagar con Flow"
  W->>A: POST /api/bookings (Idempotency-Key)
  A->>DB: BEGIN, lock alojamiento, expira vencidas, INSERT booking pending_payment + payment pending, COMMIT
  A->>F: POST payment/create (firmado, timeout = hold)
  F-->>A: url, token, flowOrder
  A->>DB: UPDATE payment (flow_token, flow_order, payment_url)
  A->>M: customer_booking_received + owner_new_booking
  A-->>W: 201 booking + accessToken + redirectUrl
  W->>F: Redirección a redirectUrl
  C->>F: Paga (Webpay, etc.)
  par Webhook servidor a servidor
    F->>A: POST /api/payments/flow/confirm (token)
    A->>F: GET payment/getStatus (token, firmado)
    F-->>A: status=2, amount, commerceOrder, paymentData
    A->>DB: BEGIN, SELECT payment FOR UPDATE, validar monto y orden, payment paid, booking confirmed, evento, COMMIT
    A->>M: customer_booking_confirmed + owner_payment_confirmed (dedupe)
    A-->>F: 200 OK
  and Retorno del navegador
    F->>A: POST /api/payments/flow/return (token)
    A->>F: GET payment/getStatus
    A->>DB: mismo processFlowToken (no-op si ya está pagado)
    A-->>C: 303 a /pago/retorno?code=...&result=paid
  end
  C->>W: /pago/retorno muestra resultado
  W->>A: GET /api/bookings/:code (token de sessionStorage)
```

**`processFlowToken(token, source)`** (única función, usada por webhook, retorno y barrido):
1. `status = await flow.getStatus(token)` — **nunca** se confía en datos recibidos en el POST; solo el token.
2. `BEGIN`; `SELECT * FROM payments WHERE flow_token=$1 FOR UPDATE`. No existe → log `warn`, responder 200 (evita reintentos infinitos) y registrar.
3. Si `payment.status = 'paid'` → **no-op** (idempotencia), `COMMIT`, 200.
4. Validaciones: `status.commerceOrder === payment.commerce_order`, `status.currency === 'CLP'`, `Number(status.amount) === payment.amount`. Si el monto/orden no coincide → payment `paid` igualmente si `status=2` pero booking `requires_attention=true` + `attention_reason`, correo `owner_attention_required`; **no** se confirma automáticamente.
5. Según `status.status`:
   - `2` (pagada): payment `paid`, `paid_at = paymentData.date`, `flow_status`, `method_detail = paymentData.media`, `raw_payload`. `amount_paid += amount`. Si booking `pending_payment` → `confirmed`, `confirmed_at`, `expires_at=NULL`. Si booking `expired` → intentar `UPDATE … SET status='confirmed'`; si falla con `23P01` (fechas ya tomadas) → mantener `expired`, `requires_attention=true` ("pago recibido sin fechas disponibles: gestionar reembolso o cambio"), correo a la dueña. Si booking `cancelled` → `requires_attention`.
   - `3` (rechazada) / `4` (anulada): payment `rejected` / `cancelled`. La reserva sigue pendiente hasta su expiración (el cliente puede reintentar).
   - `1` (pendiente): solo actualiza `flow_status`/`raw_payload`.
6. `booking_events` (`actor_type='flow'`), `COMMIT`.
7. Después del commit, correos con `dedupe_key` (`customer_booking_confirmed:<bookingId>`, `owner_payment_confirmed:<paymentId>`): se inserta `email_logs` primero; si la clave ya existe se omite.

**Seguridad del webhook:** el endpoint no requiere auth porque solo recibe un token opaco y toda la verdad se obtiene firmando una consulta a Flow con nuestra `secretKey`. Rate limit moderado. Excluido del `csrfGuard`.

### 6.4 Modo mock (desarrollo local)

Con `FLOW_MOCK=true` (prohibido en producción): `flow.client.js` delega en `flow.mock.js`, que devuelve `url = ${API_PUBLIC_URL}/api/dev/flow/pay` y un token falso. `GET /api/dev/flow/pay?token=` muestra una página HTML mínima con botones **Aprobar / Rechazar / Abandonar**; al elegir, el mock guarda el estado del token y hace el POST a `/api/payments/flow/return` (y simula el webhook). `getStatus` del mock devuelve el estado guardado. Así el flujo completo funciona sin túnel ni credenciales. Para probar sandbox real: `FLOW_MOCK=false`, credenciales sandbox y un túnel (`cloudflared tunnel --url http://localhost:4000`) cuya URL se pone en `API_PUBLIC_URL`.

---

## 7. Correos (Nodemailer)

- `mailer.js`: `nodemailer.createTransport({ host, port, secure, auth })` con `connectionTimeout: 10000`. Dev: Mailpit (`localhost:1025`, UI en http://localhost:8025). Prod: `smtp.gmail.com:465 secure` + app password de la cuenta (requiere 2FA). Límite Gmail ≈ 500 correos/día: suficiente.
- `email.service.js#send({ template, to, bookingId, data, dedupeKey })`: renderiza → inserta `email_logs` (si `dedupeKey` existe, omite) → envía → actualiza `status` (`sent`/`failed`, `error`, `provider_message_id`, `sent_at`). Si `EMAIL_ENABLED=false` → `skipped`.
- Plantillas: funciones JS puras `(data) => ({ subject, html, text })` con `layout.js` común (logo, colores de la paleta, pie con dirección/WhatsApp). HTML con estilos inline, sin imágenes remotas pesadas (logo vía `CLIENT_PUBLIC_URL/img/logo.png`).

| template | Destinatario | Se dispara | Contenido |
|---|---|---|---|
| `customer_booking_received` | cliente | `POST /api/bookings` (web) | Código, resumen, monto a pagar, **link de pago** y hora de expiración, link `/reserva/:code?t=` |
| `owner_new_booking` | dueña (`notify.owner_emails`) | Toda reserva nueva (web si `notify.owner_on_pending`; manual siempre) | Código, alojamiento, fechas, huésped, contacto, origen, montos, link a `/admin/reservas/:id` |
| `customer_booking_confirmed` | cliente | Booking pasa a `confirmed` (Flow, pago manual, admin con `notifyCustomer`) | Código, **link tokenizado**, fechas, horarios check-in/out, dirección + mapa, monto pagado y saldo, política de cancelación, WhatsApp |
| `owner_payment_confirmed` | dueña | Cada pago `paid` (Flow o manual) | Código, monto, medio, saldo restante |
| `customer_pending_expiring` | cliente | Barrido: pendiente con `expires_at` dentro de `booking.reminder_minutes_before` | "Tu reserva expira en X min" + botón reintentar pago (`/reserva/:code?t=`) |
| `customer_booking_cancelled` | cliente | Admin cancela con `notifyCustomer` | Motivo y contacto |
| `owner_attention_required` | dueña | Pago tardío sin fechas, monto distinto, pago sobre reserva cancelada | Detalle y acción sugerida |

> Como el token de acceso solo se conoce al crearlo (se guarda su hash), los correos posteriores que necesiten el link (`customer_booking_confirmed`, `customer_pending_expiring`) **regeneran** un token nuevo, actualizan `access_token_hash` y lo incluyen. El último correo siempre trae un link válido. (Alternativa descartada: guardar el token en claro.)

En serverless se hace `await` del envío antes de responder (no "fire and forget"). Si la latencia SMTP molesta, mejora futura: `waitUntil` de `@vercel/functions`.

---

## 8. Tareas programadas (expiración de reservas)

**Decisión:** sin proceso permanente (`node-cron`) en producción serverless. Se combinan:

1. **Barrido lazy (corrección):** `POST /api/bookings`, `POST /api/bookings/:code/pay` y creación de reservas manuales/bloqueos expiran las pendientes vencidas del alojamiento dentro de su transacción. La disponibilidad pública filtra `expires_at > now()`. ⇒ Ninguna fecha queda retenida más allá de `expires_at`, aunque el cron no haya corrido.
2. **`GET /api/cron/sweep` (limpieza, correos y conciliación),** protegido con `CRON_SECRET`, invocado por:
   - **GitHub Actions** `schedule: '*/10 * * * *'` (`.github/workflows/cron-sweep.yml`, `curl -H "Authorization: Bearer $CRON_SECRET"`), gratis en repos públicos; best-effort (puede atrasarse unos minutos).
   - **Vercel Cron** diario (`server/vercel.json`, plan Hobby permite 1 diario) como respaldo.
   - En local o si se migra a Render/Railway: `ENABLE_INPROCESS_CRON=true` ejecuta lo mismo con `node-cron` cada 5 min desde `src/index.js`.

`sweep.service.js` (cada paso idempotente, en transacciones cortas):
1. **Recordatorios:** pendientes con `expires_at` entre `now()` y `now() + reminder_minutes_before` → `customer_pending_expiring` (dedupe `customer_pending_expiring:<bookingId>`).
2. **Expirar:** `pending_payment` con `expires_at < now()` → `expired` (+ eventos; pagos Flow `pending` → `cancelled`).
3. **Conciliar:** pagos Flow `pending` con más de 5 min de antigüedad y menos de 48 h → `processFlowToken(token, 'sweep')` (cubre webhooks perdidos).
4. **Completar:** `confirmed` con `check_out < hoy (Santiago)` → `completed`.

---

## 9. Variables de entorno

Los archivos reales son [`server/.env.example`](../server/.env.example) y [`client/.env.example`](../client/.env.example). `server/src/config/env.js` valida todo con zod al arrancar y falla con mensaje claro.

**server**

| Variable | Ejemplo dev | Notas |
|---|---|---|
| `NODE_ENV` | `development` | `production` en Vercel |
| `PORT` | `4000` | solo local/Render |
| `TZ` | `America/Santiago` | |
| `LOG_LEVEL` | `debug` | |
| `DATABASE_URL` | `postgres://brisas:brisas@localhost:5432/brisas` | Neon: URL **pooled** (`-pooler`) con `sslmode=require` |
| `DATABASE_URL_TEST` | `postgres://brisas:brisas@localhost:5432/brisas_test` | tests |
| `DATABASE_SSL` | `false` | `true` en Neon |
| `DATABASE_POOL_MAX` | `10` | `3` en serverless |
| `CLIENT_PUBLIC_URL` | `http://localhost:5173` | destino de redirects y links de correo |
| `API_PUBLIC_URL` | `http://localhost:4000` | base para `urlConfirmation` / `urlReturn` |
| `CORS_ORIGINS` | `http://localhost:5173` | lista separada por comas (solo si se llama la API cross-origin) |
| `ADMIN_JWT_SECRET` | (≥ 32 chars aleatorios) | |
| `ADMIN_SESSION_HOURS` | `12` | |
| `COOKIE_SECURE` | `false` | `true` en prod |
| `GOOGLE_CLIENT_ID` | `xxxx.apps.googleusercontent.com` | mismo que `VITE_GOOGLE_CLIENT_ID` |
| `AUTH_DEV_BYPASS` | `true` | **prohibido** en prod (el server no arranca) |
| `FLOW_API_URL` | `https://sandbox.flow.cl/api` | prod: `https://www.flow.cl/api` |
| `FLOW_API_KEY` / `FLOW_SECRET_KEY` | | panel Flow → Integraciones |
| `FLOW_MOCK` | `true` | **prohibido** en prod |
| `FLOW_PAYMENT_METHOD` | `9` | |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | `localhost` / `1025` / `false` | prod: `smtp.gmail.com` / `465` / `true` |
| `SMTP_USER` / `SMTP_PASS` | vacío en dev | prod: cuenta Gmail + app password |
| `MAIL_FROM` | `"Cabañas Brisas Quisqueñas <riquelmeana214@gmail.com>"` | |
| `EMAIL_ENABLED` | `true` | |
| `CRON_SECRET` | (aleatorio) | |
| `ENABLE_INPROCESS_CRON` | `false` | `true` en local o Render/Railway |
| `SEED_ADMIN_EMAILS` | `riquelmeana214@gmail.com` | seed |
| `SEED_OWNER_NOTIFICATION_EMAIL` | `riquelmeana214@gmail.com` | seed de `notify.owner_emails` |

**client** (solo variables `VITE_*`, son públicas)

| Variable | Ejemplo | Notas |
|---|---|---|
| `VITE_API_BASE_URL` | `/api` | mismo origen (proxy Vite en dev, rewrite Vercel en prod) |
| `VITE_DEV_API_PROXY` | `http://localhost:4000` | usado por `vite.config.js` |
| `VITE_USE_MOCKS` | `true` | MSW |
| `VITE_GOOGLE_CLIENT_ID` | | |
| `VITE_AUTH_DEV_BYPASS` | `true` | muestra botón "Entrar (modo desarrollo)" |
| `VITE_SITE_URL` | `http://localhost:5173` | canonical/OG |
| `VITE_WHATSAPP_NUMBER` | `56962505955` | |

---

## 10. Seguridad

- **helmet** en la API (CSP estricta para respuestas JSON; la página HTML del mock Flow solo en dev). Cabeceras de seguridad del frontend en `client/vercel.json` (`Content-Security-Policy` permitiendo `fonts.googleapis.com`, `fonts.gstatic.com`, `accounts.google.com`, iframe `maps.google.com`/`www.google.com`; `X-Frame-Options: DENY`; `Referrer-Policy: strict-origin-when-cross-origin`).
- **CORS:** en producción y desarrollo el navegador llama a la API por el **mismo origen** (rewrite/proxy), así que CORS queda restringido a `CORS_ORIGINS` (allowlist, `credentials: true`) solo para casos excepcionales. Nunca `*` con credenciales.
- **Cookies/CSRF:** cookie de sesión `bq_admin` `HttpOnly; Secure; SameSite=Strict; Path=/api`. Defensa en profundidad en mutaciones admin (`csrfGuard`): exigir `Content-Type: application/json` y `X-Requested-With: fetch` (un formulario cross-site no puede fijar headers custom sin preflight CORS, que se rechaza) y verificar `Origin`/`Referer` contra `CLIENT_PUBLIC_URL` si vienen. El webhook Flow y `flow/return` quedan fuera (no usan cookie y no confían en el body).
- **Rate limiting** (`express-rate-limit`, `app.set('trust proxy', 1)`): `POST /api/bookings` 10/10 min/IP; `POST /api/quote` y `availability` 120/min/IP; `POST /api/admin/auth/*` 10/min/IP; webhook 60/min. En serverless el store en memoria es por instancia (best-effort); si hiciera falta, store en Postgres.
- **Validación** zod en todo input; límites de tamaño `express.json({ limit: '100kb' })`, `urlencoded` solo en rutas Flow.
- **Token de reserva:** 256 bits aleatorios, solo se guarda el hash; comparación en tiempo constante; respuesta 404 genérica.
- **Admin:** allowlist en BD; cada request verifica JWT **y** que el admin siga activo (revocación inmediata). Rol `owner` para ajustes, reembolsos y allowlist.
- **SQL:** solo consultas parametrizadas (`$1`), nunca concatenación.
- **Secretos:** solo en env de Vercel; `.env` en `.gitignore`. `FLOW_MOCK` y `AUTH_DEV_BYPASS` bloqueados en producción por `env.js`.
- **Datos personales:** no loguear emails/teléfonos completos ni payloads de Flow en nivel `info`; `pino` con `redact`.
- **Auditoría:** `booking_events` registra quién cambió qué; `payments.registered_by_admin_id`.

---

## 11. Desarrollo local

Requisitos: Node 20.19+, npm 10, Docker 28. `psql` no es necesario (se usa `docker compose exec db psql -U brisas` si hace falta).

```powershell
npm install                       # instala client y server (workspaces)
copy server\.env.example server\.env
copy client\.env.example client\.env
npm run db:up                     # postgres:16 + mailpit
npm run db:migrate
npm run db:seed
npm run dev                       # server :4000 + client :5173 (concurrently)
```

- Frontend sin backend: `VITE_USE_MOCKS=true` en `client/.env` y `npm run dev -w client`.
- Correos: http://localhost:8025 (Mailpit).
- Pagos: `FLOW_MOCK=true` (por defecto en `.env.example`).
- Admin: `AUTH_DEV_BYPASS=true` + `VITE_AUTH_DEV_BYPASS=true` → botón "Entrar (modo desarrollo)".
- Tests: `npm test -w server` (usa `brisas_test`, creada por `server/db/init/01-create-test-db.sql` al iniciar el contenedor por primera vez) y `npm test -w client`.

> [!WARNING]
> El repo está dentro de **OneDrive** y la carpeta contiene "ñ". OneDrive sincronizando `node_modules` (decenas de miles de archivos) vuelve lento `npm install` y puede bloquear archivos. Recomendado: mover el repo fuera de OneDrive (p. ej. `C:\dev\brisas`) o excluir `node_modules` de la sincronización. Si Docker tuviera problemas montando rutas con "ñ", el único montaje es `server/db/init` (opcional).

---

## 12. Despliegue

### 12.1 Decisión

**Frontend:** proyecto Vercel `brisas-web`, *Root Directory* = `client`, framework Vite, output `dist`.

**Backend:** proyecto Vercel `brisas-api`, *Root Directory* = `server`, Express exportado como función serverless (`server/api/index.js` → `export default createApp()`), región `gru1` (São Paulo).

**Base de datos:** **Neon** Postgres 16, región AWS `sa-east-1` (São Paulo, misma zona que `gru1`), con connection string pooled. Migraciones se ejecutan desde CI o local contra `DATABASE_URL` de producción (`npm run db:migrate -w server`), nunca en el arranque de la función.

**Mismo origen:** `client/vercel.json` reescribe `/api/:path*` → `https://brisas-api.vercel.app/api/:path*` (rewrite externo = proxy). El navegador solo ve el dominio del sitio ⇒ cookie admin first-party, `SameSite=Strict` funciona, sin CORS. Flow llama directo a `API_PUBLIC_URL` (dominio de `brisas-api`).

**Justificación frente a Render/Railway:**
- Todo en Vercel + GitHub: previews por PR para ambos proyectos, un solo proveedor, costo 0 en Hobby (+ Neon free).
- **Flow webhook:** una función serverless responde en ~1 s incluso en frío; Render free "duerme" tras 15 min y tarda ~30–60 s en despertar (riesgo de timeout del webhook y mala UX en el retorno). Railway no duerme pero no tiene plan gratuito.
- **Nodemailer:** Vercel permite SMTP saliente por 465/587; se hace `await` del envío (≤ 10 s por función en Hobby es suficiente).
- **Limitaciones aceptadas:** sin procesos en segundo plano (resuelto con barrido lazy + GitHub Actions/Vercel Cron, §8); pool de conexiones por instancia (resuelto con Neon pooler y `max: 3`); rate limit en memoria best-effort.
- **Plan B sin reescritura:** `app.js` está desacoplado de `index.js` (listen) y `api/index.js` (serverless). Mover el backend a Render/Railway = start command `node src/index.js`, `ENABLE_INPROCESS_CRON=true`, cambiar el destino del rewrite en `client/vercel.json`.

### 12.2 Pasos

1. Neon: crear proyecto `brisas` (sa-east-1), copiar URL pooled → `DATABASE_URL` (prod) y ejecutar `db:migrate` + `db:seed` una vez.
2. Google Cloud Console: OAuth Client ID tipo *Web*, orígenes JS autorizados: `http://localhost:5173`, dominio de producción y `*.vercel.app` de preview si se usa.
3. Flow: cuenta comercio, credenciales sandbox (desarrollo) y producción; las URLs de confirmación/retorno se envían por API en cada pago.
4. Gmail: activar 2FA, crear app password → `SMTP_PASS`.
5. Vercel `brisas-api`: importar repo, root `server`, env vars de §9 (prod), `CRON_SECRET`.
6. Vercel `brisas-web`: importar repo, root `client`, env `VITE_*`, actualizar destino del rewrite en `client/vercel.json`.
7. GitHub: secret `CRON_SECRET` + `API_PUBLIC_URL` para `cron-sweep.yml`; workflow `ci.yml` (lint + tests de ambos workspaces con servicio postgres).
8. Dominio propio (Q10) en `brisas-web`; actualizar `CLIENT_PUBLIC_URL`.
9. Prueba de humo en producción con un pago real de bajo monto y reembolso.
10. Mover sitio estático a `legacy/` cuando la dueña apruebe la paridad.

---

## 13. Plan de trabajo en paralelo (Frontend / Backend)

### 13.1 Propiedad de archivos

| Ruta | Dueño | Regla |
|---|---|---|
| `client/**` | FRONTEND | El backend no toca nada aquí. |
| `server/**`, `docker-compose.yml` | BACKEND | El frontend no toca nada aquí. |
| `docs/ARQUITECTURA.md` | Arquitecto | Cambios de contrato: PR propio `docs: contrato …` aprobado por ambos devs **antes** de implementar. |
| `package.json` raíz, `package-lock.json`, `.gitignore`, `README.md`, `.github/**` | Compartido | Cambios mínimos y en PR separado. Lockfile: ver §13.5. |
| `index.html`, `css/`, `js/`, `img/` (legacy) | Nadie | Solo lectura hasta el movimiento a `legacy/`. |

Ramas: `feat/fe-<tema>` y `feat/be-<tema>`, PR hacia `master`, commits convencionales (`feat(client): …`, `feat(server): …`). Rebase frecuente sobre `master`.

### 13.2 Backend — tareas, orden y criterios de aceptación

| # | Tarea | Criterio de aceptación |
|---|---|---|
| B0 | Base: `app.js`/`index.js`/`api/index.js`, `env.js` (zod), pool, logger, errorHandler/notFound, `GET /api/health`, docker-compose levantando | `npm run db:up && npm run dev -w server` → `/api/health` 200 con `db:"ok"`; env inválido aborta con mensaje claro |
| B1 | Migraciones completas (§4.3) + seed (§4.6) | `db:migrate` up → down → up limpio; seed idempotente (2 ejecuciones = mismo estado); test que inserta dos reservas solapadas activas y recibe `23P01`, y que una `cancelled` no bloquea |
| B2 | Catálogo público: `config`, `accommodations`, `accommodations/:slug`, `extras` | Respuestas idénticas en shape a §5.3 (tests supertest); la landing React funciona con `VITE_USE_MOCKS=false` (**hito M1**) |
| B3 | Disponibilidad + pricing + `POST /api/quote` + `GET /api/availability` | Tests: temporadas, mínimo de noches, capacidad, extras por unidad, depósito con `ceil`; pendientes vencidas no bloquean |
| B4 | `POST /api/bookings`, `GET /api/bookings/:code`, `/pay`, Flow client + firma + mock, `flow/confirm`, `flow/return`, `processFlowToken` | Flujo completo con `FLOW_MOCK=true`: crear → aprobar → booking `confirmed`; webhook repetido 3 veces = 1 pago, 1 correo; monto alterado → `requires_attention`; 2 requests concurrentes mismas fechas → una 201 y una 409 (**hito M2** con F3/F4) |
| B5 | Correos: mailer, plantillas, `email_logs`, dedupe | Correos visibles en Mailpit para cada evento de §7; fallo SMTP no rompe la reserva y queda `failed` |
| B6 | `GET /api/cron/sweep` + `ENABLE_INPROCESS_CRON` | Tests de expiración, recordatorio (una sola vez), conciliación y completado |
| B7 | Auth admin: Google, dev-login, me, logout, `requireAdmin`, `csrfGuard`, roles | Email fuera de allowlist → 403; admin desactivado pierde acceso en el siguiente request; dev-login inexistente con `NODE_ENV=production` |
| B8 | Admin: dashboard, calendar, bookings (list/detail/manual/patch/status/payments/payment-link/emails), payments, customers, accommodations+imágenes, seasonal-rates, extras, date-blocks, email-logs, settings, admin-users | Tests por recurso (feliz + validación + 401/403 + conflictos de fechas) (**hito M3** con F5/F6) |
| B9 | Endurecimiento: helmet, rate limits, redacción de logs, cobertura ≥ 70 % en services | Checklist §10 completo |
| B10 | Deploy: `server/vercel.json`, Neon, variables, Flow sandbox con URL pública, luego producción | Pago sandbox end-to-end en preview de Vercel (**hito M4**) |

### 13.3 Frontend — tareas, orden y criterios de aceptación

| # | Tarea | Criterio de aceptación |
|---|---|---|
| F0 | Scaffold Vite + React + router + TanStack Query; `styles/` (tokens/base/animations); copiar `img/` → `client/public/img/`; MSW (`npx msw init public`), `mocks/` con fixtures de §5; `api/http.js` | `npm run dev -w client` con `VITE_USE_MOCKS=true` responde `/api/accommodations` desde MSW; lint sin errores |
| F1 | Landing con paridad exacta: todos los componentes de §3.1 + hooks `useScrolled`, `useInView`, `useSmoothScroll`, `useCarousel`, `useLightbox`; CSS según §3.3 | Checklist §3.2 completo; capturas lado a lado 1440/1024/768/375 sin diferencias (salvo emojis eliminados por regla 5); carrusel: loop en ambos sentidos, dots exactos, drag; lightbox en cabañas/casa/galería con Esc |
| F2 | Datos de alojamientos desde API con fallback (`useAccommodations`), formulario de contacto con prefill y WhatsApp | Con API caída la landing se ve igual (fallback); el select se precarga al pulsar "Consultar"; mensaje WhatsApp idéntico al actual |
| F3 | Wizard `/reservar/:slug?` (5 pasos, calendario con noches ocupadas, extras, cotización en vivo, datos con RUT, resumen, redirección a Flow) | Contra MSW y luego contra API real con `FLOW_MOCK`: reserva completa; manejo de 409/422/502; responsive móvil; estado persistido al recargar |
| F4 | `/pago/retorno` y `/reserva/:code` | Muestra estados `paid/pending/rejected/error`, polling, reintento de pago |
| F5 | Admin: `GoogleOAuthProvider`, login, dev bypass, `ProtectedRoute`, `AdminLayout` responsive | Sin sesión → redirige a login con `next`; logout limpia sesión |
| F6 | Páginas admin: dashboard, reservas (lista/filtros/detalle/cambio de estado/pago manual/link de pago/reenviar correo), reserva manual, calendario timeline, clientes, pagos, alojamientos (precios, mín. noches, capacidad, textos, fotos, temporadas, extras), bloqueos, correos, ajustes | Cada página contra fixtures MSW y luego API real; formularios validados con zod; confirmaciones en acciones destructivas |
| F7 | Pulido: 404, estados de carga/error/vacío, accesibilidad (foco, aria en carrusel/lightbox/dialogs), meta SEO, `robots.txt`, tests de hooks (`useCarousel`, `useInView`) y wizard | Lighthouse landing ≥ 90 performance/accesibilidad en móvil |
| F8 | Deploy `brisas-web` + rewrite `/api` | Preview de Vercel funcionando contra `brisas-api` preview |

### 13.4 Estrategia de mocks del frontend

- `VITE_USE_MOCKS=true` → `main.jsx` hace `await import('./mocks/browser').then(m => m.worker.start({ onUnhandledRequest: 'bypass' }))` antes de renderizar. En `false` el código de MSW no se carga (import dinámico ⇒ no entra al bundle de producción).
- **Handlers** en `mocks/handlers/public.js` y `admin.js` implementan **todos** los endpoints de §5 con los shapes exactos (incluido el formato de error). `mocks/db.js` mantiene estado en memoria: reservas creadas, bloqueos, cambios de estado, sesión admin (dev-login siempre funciona en mocks).
- **Flow simulado:** `POST /api/bookings` (mock) devuelve `payment.redirectUrl = '/pago/retorno?code=BQ-MOCK01&result=paid'`.
- **Escenarios** forzables con query `?mock=` en la URL de la página (leído por los handlers): `unavailable` (409), `minnights` (422), `flowerror` (502), `slow` (delay 2 s), `empty` (listas vacías).
- Fixtures en `mocks/fixtures/*.json` copiando los ejemplos de este documento; `accommodations.json` = `data/accommodations.fallback.json` (un solo origen, importado por ambos).
- Al alcanzar cada hito (M1–M3) el frontend prueba con `VITE_USE_MOCKS=false` contra el backend local; cualquier diferencia de shape se corrige en el lado que se desvió del documento (o se abre PR de contrato).

### 13.5 Reglas anti-conflicto

- El esqueleto ya declara las dependencias principales de ambos workspaces y el `package-lock.json` raíz se generó con ellas, para que casi no haga falta agregar paquetes.
- Si un dev agrega una dependencia: `npm install <pkg> -w client|server`, commit **separado** `chore(deps): …` con `package.json` del workspace + `package-lock.json`. Ante conflicto en `package-lock.json`: **no resolver a mano** → `git checkout --theirs package-lock.json` (versión de master) y `npm install` para regenerar, luego commit.
- Nadie modifica scripts raíz sin PR compartido.
- Contrato congelado (v1 = este documento). Cambios → PR a `docs/ARQUITECTURA.md` primero.

### 13.6 Hitos de integración

```mermaid
flowchart LR
  F0["F0 scaffold + MSW"] --> F1["F1 landing paridad"] --> F2["F2 datos API + fallback"]
  B0["B0 base"] --> B1["B1 migraciones + seed"] --> B2["B2 catálogo"] --> B3["B3 disponibilidad + quote"]
  F2 --> M1{{"M1 landing con API real"}}
  B2 --> M1
  F2 --> F3["F3 wizard"] --> F4["F4 retorno + estado"]
  B3 --> B4["B4 reservas + Flow"] --> B5["B5 correos"] --> B6["B6 cron"]
  F4 --> M2{{"M2 reserva end-to-end (FLOW_MOCK)"}}
  B5 --> M2
  B6 --> B7["B7 auth admin"] --> B8["B8 admin CRUD"]
  F4 --> F5["F5 admin auth + layout"] --> F6["F6 páginas admin"]
  B8 --> M3{{"M3 panel admin integrado"}}
  F6 --> M3
  M3 --> B9["B9 hardening"] --> M4{{"M4 deploy + Flow sandbox"}}
  M3 --> F7["F7 pulido"] --> M4
  M4 --> B10["B10 / F8 producción"]
```

---

## 14. Supuestos y preguntas abiertas para la dueña

Valores por defecto asumidos (todos editables luego desde `/admin/alojamientos` y `/admin/ajustes`, sin tocar código):

| # | Pregunta | Default asumido |
|---|---|---|
| Q1 | Precio real por noche de cada alojamiento (¿cambia por número de personas?) | Precio fijo por noche: Brisa Marina 45.000 · Ola Serena 50.000 · Arena Dorada 60.000 · Sol Poniente 70.000 · Casa 120.000 CLP. Sin recargo por persona. |
| Q2 | Mínimo de noches (¿distinto en temporada alta/fines de semana largos?) | 2 noches todo el año; temporadas opcionales con su propio mínimo. |
| Q3 | Precio y unidad de Piscina y Tinaja | Piscina 10.000 por estadía; Tinaja 25.000 por sesión (hasta 5). |
| Q4 | Política de cancelación y devolución del abono | Texto provisorio: "Cancelaciones con 7+ días de anticipación: devolución del 100 % del abono; con menos de 7 días: el abono no es reembolsable." Reembolsos se gestionan manualmente. |
| Q5 | ¿Pago total o abono? ¿Qué %? ¿Cliente elige? | Abono 50 % por Flow; saldo al llegar (transferencia/efectivo registrado en admin). |
| Q6 | Horarios de check-in / check-out | 15:00 / 12:00. |
| Q7 | Minutos que se retienen las fechas mientras se paga | 30 minutos (recordatorio a los 15). |
| Q8 | ¿Aviso a la dueña por cada reserva **pendiente** o solo por pagadas? | Ambas (cada reserva nueva y cada pago confirmado), como se pidió. |
| Q9 | ¿La dueña necesita subir fotos desde el panel? | No en v1 (fotos por URL en `/img`). Si se requiere: Vercel Blob o Cloudinary. |
| Q10 | Dominio propio (p. ej. `brisasquisquenas.cl`) | Se usa `*.vercel.app` hasta definirlo. |
| Q11 | Emojis 📍 en "A solo 4 minutos de la playa…" (Casa) y en el encabezado del mapa; numeración "01. …" en el footer | Se eliminan para cumplir la regla "sin íconos antes de palabras salvo contacto" y "sin Unidad 01". |
| Q12 | ¿"Consultar Cabaña" debe llevar al wizard de reserva en vez del formulario de WhatsApp? | Se mantiene el comportamiento actual (formulario + WhatsApp); "Reservar Ahora" y "Consultar Disponibilidad" van al wizard. |
| Q13 | ¿Mostrar precios en la landing? | No (como hoy); los precios aparecen en el wizard. |
| Q14 | ¿Cobro de aseo, garantía o tarifa por mascota? | No se contemplan en v1 (el modelo soporta agregarlos como extras). |
| Q15 | ¿Boleta/factura electrónica? | Fuera de alcance; Flow entrega comprobante de pago. |
| Q16 | ¿Edad de niños/bebés cuenta como huésped? | Todo huésped cuenta para la capacidad. |
| Q17 | Plan Flow: comisión y medios de pago a habilitar | Todos los medios (`paymentMethod=9`). |

---

## 15. Actualización v1.1 (2 Ubicaciones, Valoraciones Google y Wizard de Agendamiento)

Esta actualización extiende el contrato v1 para soportar el rediseño por ubicaciones, la sección de valoraciones de Google y el flujo completo del módulo de agendamiento con pasarela simulada:

### 15.1 Nuevas tablas en PostgreSQL

1. **`locations`**: agrupa los alojamientos en **dos bloques principales**:
   - **Izquierda (`complejo-av-francia`)**: *Complejo Av. Francia* — Av. Francia 0149, El Quisco — A pasos del borde costero (contiene las 4 cabañas: Brisa Marina, Ola Serena, Arena Dorada, Sol Poniente).
   - **Derecha (`sector-playa-el-quisco`)**: *Sector Playa El Quisco* — A 4 minutos de la Playa de El Quisco (contiene la Casa Independiente hasta 10 personas, 3 habitaciones, 1 baño, WiFi, TV cable, parrilla, estacionamiento).
   - La tabla `accommodations` incorpora la FK obligatoria `location_id uuid NOT NULL REFERENCES locations(id) ON DELETE RESTRICT`.
2. **`reviews`**: almacena las valoraciones de Google (`id`, `source`, `author_name`, `rating` 1..5, `comment`, `relative_time`, `highlight_tag`, `published_at`, `is_visible`, `sort_order`).

### 15.2 Nuevos / actualizados endpoints REST

- `GET /api/locations`: devuelve `{ items: [...] }` con cada ubicación activa y su arreglo anidado `accommodations` (incluyendo `images[]`).
- `GET /api/reviews`: devuelve `{ summary: { rating, count, mapsUrl }, items: [...] }` con las valoraciones visibles ordenadas.
- `POST /api/payments/flow/simulate` *(habilitado únicamente cuando `FLOW_MOCK=true` y `NODE_ENV !== 'production'`)*: recibe `{ flowToken, outcome: 'paid' | 'rejected', methodDetail? }`, actualiza el intento simulado, ejecuta el mismo flujo idempotente `processFlowToken(flowToken, 'simulate')`, confirma la reserva en PostgreSQL cuando corresponde, registra auditoría en `booking_events` y dispara correos Nodemailer al cliente y al propietario (`OWNER_NOTIFICATION_EMAIL`), devolviendo `{ result, booking, payment, emails }`.

### 15.3 Rediseño Frontend de Ubicaciones + Google Reviews

- **`LocationsSection`**: presenta exactamente **2 bloques lado a lado (izquierda y derecha)** en escritorio (`grid-template-columns: 1fr 1fr`). Al hacer clic en un bloque, se expande suavemente debajo mostrando las unidades correspondientes a esa ubicación, conservando la estética de `CabinCard`, el alineamiento imagen/specs, el lightbox y el botón directo **`Agendar Cabaña`** / **`Agendar Casa`** hacia `/reservar/:slug`.
- **`GoogleReviewsSection`**: bloque visual con identidad de Google (insignia SVG, puntaje promedio, 5 estrellas, total de reseñas y enlace a Google Maps) + grilla de reseñas desde `GET /api/reviews`.

### 15.4 Flujo del Wizard de Agendamiento (`/reservar/:slug?`) en 4 pasos

1. **Paso 1 — Periodo de arrendamiento**: selección de alojamiento (precargado si viene `:slug`), calendario mensual interactivo con disponibilidad real (`unavailableNights` bloqueadas), número de huéspedes y extras opcionales (`piscina`, `tinaja`), con cotización en vivo (`POST /api/quote`).
2. **Paso 2 — Datos del cliente**: nombre completo, email, teléfono/WhatsApp, RUT opcional validado y comentarios.
3. **Paso 3 — Monto a pagar y pasarela simulada**: desglose en CLP, selección de modalidad (Abono 50% o Total 100%), selección de medio de pago simulado y escenario (aprobar/rechazar). Crea la reserva en BD (`POST /api/bookings`) y ejecuta la confirmación (`POST /api/payments/flow/simulate`).
4. **Paso 4 — Datos consolidados + Condiciones y Prohibiciones**: presenta los datos consolidados de la reserva, fechas, pagos y envío de correos a cliente y dueño; inmediatamente después despliega el modal **Condiciones y Prohibiciones de Brisas Quisqueñas** (también visible en sección impresa bajo el comprobante).

