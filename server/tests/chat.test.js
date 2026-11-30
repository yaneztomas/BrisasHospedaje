import assert from 'node:assert/strict';
import test from 'node:test';
import nodemailer from 'nodemailer';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { generateBotReply } from '../src/modules/chat/botEngine.js';
import { createEmailService, renderEmailTemplate } from '../src/modules/emails/email.service.js';
import { renderOwnerIncidentAlert } from '../src/modules/emails/templates/ownerIncidentAlert.js';

const SAMPLE_LOCATIONS = [
  {
    slug: 'complejo-av-francia',
    name: 'Complejo Av. Francia',
    subtitle: '4 Cabañas Frente al Litoral',
    address: 'Av. Francia 0149, El Quisco, Valparaíso',
    accommodations: [
      {
        slug: 'brisa-marina',
        type: 'cabin',
        name: 'Cabaña Brisa Marina',
        capacityMin: 2,
        capacityMax: 3,
        pricePerNight: 45000,
      },
      {
        slug: 'ola-serena',
        type: 'cabin',
        name: 'Cabaña Ola Serena',
        capacityMin: 2,
        capacityMax: 4,
        pricePerNight: 50000,
      },
      {
        slug: 'arena-dorada',
        type: 'cabin',
        name: 'Cabaña Arena Dorada',
        capacityMin: 4,
        capacityMax: 5,
        pricePerNight: 60000,
      },
      {
        slug: 'sol-poniente',
        type: 'cabin',
        name: 'Cabaña Sol Poniente',
        capacityMin: 4,
        capacityMax: 6,
        pricePerNight: 70000,
      },
    ],
  },
  {
    slug: 'sector-playa-el-quisco',
    name: 'Sector Playa El Quisco',
    subtitle: 'Casa Independiente + Cabaña',
    address: 'Sector El Quisco, a 4 min de la Playa Principal',
    accommodations: [
      {
        slug: 'casa-independiente',
        type: 'house',
        name: 'Casa Independiente El Quisco',
        capacityMin: 1,
        capacityMax: 10,
        pricePerNight: 120000,
      },
      {
        slug: 'cabana-sector-playa',
        type: 'cabin',
        name: 'Cabaña Independiente Sector Playa',
        capacityMin: 2,
        capacityMax: 4,
        pricePerNight: 55000,
      },
    ],
  },
];

const SAMPLE_EXTRAS = [
  {
    slug: 'piscina',
    name: 'Piscina Privada',
    price: 10000,
    pricingUnit: 'per_stay',
    maxQuantity: 1,
    allowedAccommodationTypes: ['cabin'],
  },
  {
    slug: 'tinaja',
    name: 'Tinaja Caliente a Leña',
    price: 25000,
    pricingUnit: 'per_unit',
    maxQuantity: 5,
    allowedAccommodationTypes: null,
  },
  {
    slug: 'pet-friendly',
    name: 'Servicio PetFriendly',
    price: 30000,
    pricingUnit: 'per_stay',
    maxQuantity: 1,
    allowedAccommodationTypes: null,
  },
];

const SAMPLE_SETTINGS = {
  depositPercent: 50,
  checkInTime: '15:00',
  checkOutTime: '12:00',
  cancellationText: 'Cancelaciones con 7+ días: devolución del 100% del abono.',
  conditions: [
    'Horario de Check-in desde las 15:00 hrs y Check-out hasta las 12:00 hrs.',
    'Silencio a partir de las 23:00 hrs.',
  ],
  ownerEmails: ['riquelmeana214@gmail.com'],
};

test('botEngine responds to PetFriendly questions with $30.000 CLP and care rules', () => {
  const reply = generateBotReply({
    message: '¿Puedo viajar con mi mascota? Cómo funciona el servicio PetFriendly?',
    locations: SAMPLE_LOCATIONS,
    extras: SAMPLE_EXTRAS,
    settings: SAMPLE_SETTINGS,
  });

  assert.equal(reply.intent, 'petfriendly');
  assert.equal(reply.openIncidentForm, false);
  assert.ok(reply.body.includes('$30.000'));
  assert.ok(reply.body.toLowerCase().includes('por estadía'));
  assert.ok(reply.body.toLowerCase().includes('correa') || reply.body.toLowerCase().includes('cuidado'));
  assert.ok(Array.isArray(reply.quickReplies) && reply.quickReplies.length > 0);
});

test('botEngine explains pool is exclusive for cabins (not Casa Independiente) and hot tub price', () => {
  const reply = generateBotReply({
    message: 'La casa independiente tiene piscina o puedo pedir tinaja?',
    locations: SAMPLE_LOCATIONS,
    extras: SAMPLE_EXTRAS,
    settings: SAMPLE_SETTINGS,
  });

  assert.equal(reply.intent, 'pool_hottub');
  assert.equal(reply.openIncidentForm, false);
  assert.ok(reply.body.includes('$10.000'));
  assert.ok(reply.body.toLowerCase().includes('cabañas'));
  assert.ok(reply.body.toLowerCase().includes('casa independiente'));
  assert.ok(reply.body.includes('$25.000'));
});

test('botEngine responds to combined Piscina, Tinaja y PetFriendly query with all three services', () => {
  const reply = generateBotReply({
    message: 'Piscina, Tinaja y PetFriendly',
    locations: SAMPLE_LOCATIONS,
    extras: SAMPLE_EXTRAS,
    settings: SAMPLE_SETTINGS,
  });

  assert.equal(reply.intent, 'extras');
  assert.equal(reply.openIncidentForm, false);
  assert.ok(reply.body.includes('$10.000'));
  assert.ok(reply.body.includes('$25.000'));
  assert.ok(reply.body.includes('$30.000'));
  assert.ok(reply.body.toLowerCase().includes('casa independiente'));
  assert.ok(reply.body.toLowerCase().includes('petfriendly'));
});

test('botEngine summarizes both locations and all 6 accommodations', () => {
  const reply = generateBotReply({
    message: 'Qué alojamientos tienen disponibles en sus cabañas?',
    locations: SAMPLE_LOCATIONS,
    extras: SAMPLE_EXTRAS,
    settings: SAMPLE_SETTINGS,
  });

  assert.equal(reply.intent, 'accommodations');
  assert.ok(reply.body.includes('Complejo Av. Francia'));
  assert.ok(reply.body.includes('Sector Playa El Quisco'));
  assert.ok(reply.body.includes('Casa Independiente El Quisco'));
  assert.ok(reply.body.includes('Cabaña Independiente Sector Playa'));
  assert.ok(reply.body.includes('Cabaña Brisa Marina'));
});

test('botEngine lists real per-night prices for all 6 units and extras from parameters', () => {
  const reply = generateBotReply({
    message: 'Cuáles son las tarifas y precios?',
    locations: SAMPLE_LOCATIONS,
    extras: SAMPLE_EXTRAS,
    settings: SAMPLE_SETTINGS,
  });

  assert.equal(reply.intent, 'pricing');
  assert.ok(reply.body.includes('$45.000'));
  assert.ok(reply.body.includes('$50.000'));
  assert.ok(reply.body.includes('$60.000'));
  assert.ok(reply.body.includes('$70.000'));
  assert.ok(reply.body.includes('$120.000'));
  assert.ok(reply.body.includes('$55.000'));
  assert.ok(reply.body.includes('$10.000'));
  assert.ok(reply.body.includes('$25.000'));
  assert.ok(reply.body.includes('$30.000'));
});

test('botEngine guides availability/booking with Wizard actionLink', () => {
  const reply = generateBotReply({
    message: 'Cómo puedo reservar fechas en línea?',
    locations: SAMPLE_LOCATIONS,
    extras: SAMPLE_EXTRAS,
    settings: SAMPLE_SETTINGS,
  });

  assert.equal(reply.intent, 'availability');
  assert.deepEqual(reply.actionLink, {
    label: 'Abrir Wizard de Reservas',
    to: '/reservar',
  });
});

test('botEngine detects incident keywords (normalized without accents) and returns openIncidentForm: true', () => {
  const messages = [
    'Tengo un problema, no sale agua caliente en la ducha',
    'El wifi no funciona en la cabaña',
    'Se cortó la luz y necesito ayuda con mi estadía',
    'Tuve un daño en la puerta y la llave no abre',
  ];

  for (const message of messages) {
    const reply = generateBotReply({
      message,
      locations: SAMPLE_LOCATIONS,
      extras: SAMPLE_EXTRAS,
      settings: SAMPLE_SETTINGS,
    });
    assert.equal(reply.intent, 'incident');
    assert.equal(reply.openIncidentForm, true);
    assert.ok(reply.body.includes('+56 9 6250 5955'));
  }
});

test('botEngine detects booking codes, rules/check-in, location, human WhatsApp, greeting and fallback', () => {
  const codeReply = generateBotReply({
    message: 'Quiero consultar mi código bq-7k3m9p',
    locations: SAMPLE_LOCATIONS,
    extras: SAMPLE_EXTRAS,
    settings: SAMPLE_SETTINGS,
  });
  assert.equal(codeReply.intent, 'booking_code');
  assert.ok(codeReply.body.includes('BQ-7K3M9P'));

  const rulesReply = generateBotReply({
    message: 'A qué hora es el check-in y check-out?',
    locations: SAMPLE_LOCATIONS,
    extras: SAMPLE_EXTRAS,
    settings: SAMPLE_SETTINGS,
  });
  assert.equal(rulesReply.intent, 'rules_checkin');
  assert.ok(rulesReply.body.includes('15:00'));
  assert.ok(rulesReply.body.includes('12:00'));

  const locationReply = generateBotReply({
    message: 'Cuál es la ubicación y dirección?',
    locations: SAMPLE_LOCATIONS,
    extras: SAMPLE_EXTRAS,
    settings: SAMPLE_SETTINGS,
  });
  assert.equal(locationReply.intent, 'location');
  assert.ok(locationReply.body.includes('Av. Francia 0149'));

  const humanReply = generateBotReply({
    message: 'Quiero hablar con una persona por WhatsApp',
    locations: SAMPLE_LOCATIONS,
    extras: SAMPLE_EXTRAS,
    settings: SAMPLE_SETTINGS,
  });
  assert.equal(humanReply.intent, 'human_whatsapp');
  assert.ok(humanReply.body.includes('+56 9 6250 5955'));

  const greetingReply = generateBotReply({
    message: 'Hola buenas tardes',
    locations: SAMPLE_LOCATIONS,
    extras: SAMPLE_EXTRAS,
    settings: SAMPLE_SETTINGS,
  });
  assert.equal(greetingReply.intent, 'greeting');
  assert.ok(greetingReply.quickReplies.length >= 4);

  const fallbackReply = generateBotReply({
    message: 'xyz123 mensaje sin coincidencia',
    locations: SAMPLE_LOCATIONS,
    extras: SAMPLE_EXTRAS,
    settings: SAMPLE_SETTINGS,
  });
  assert.equal(fallbackReply.intent, 'fallback');
  assert.ok(fallbackReply.quickReplies.length >= 4);
});

test('owner_incident_alert template renders ticketCode, priority, customer wa.me link, bookingCode and escapes HTML', () => {
  const rendered = renderOwnerIncidentAlert({
    ticketCode: 'INC-9A4K2M',
    category: 'agua_caliente',
    priority: 'alta',
    customerName: 'Carlos Muñoz <script>alert(1)</script>',
    customerPhone: '+56 9 8765 4321',
    customerEmail: 'carlos@ejemplo.cl',
    bookingCode: 'BQ-7K3M9P',
    description: 'El calefont se apaga al abrir la ducha.',
    createdAt: '2026-11-28T01:00:00.000Z',
  });

  assert.ok(rendered.subject.includes('INC-9A4K2M'));
  assert.ok(rendered.subject.includes('ALTA'));
  assert.ok(rendered.html.includes('INC-9A4K2M'));
  assert.ok(rendered.html.includes('BQ-7K3M9P'));
  assert.ok(rendered.html.includes('https://wa.me/56987654321'));
  assert.ok(rendered.html.includes('El calefont se apaga al abrir la ducha.'));
  assert.equal(rendered.html.includes('<script>alert(1)</script>'), false);
  assert.ok(rendered.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(rendered.text.includes('INC-9A4K2M'));
  assert.ok(rendered.text.includes('BQ-7K3M9P'));
  assert.ok(rendered.text.includes('https://wa.me/56987654321'));

  const viaRegistry = renderEmailTemplate('owner_incident_alert', {
    ticketCode: 'INC-112233',
    category: 'wifi_tv',
    priority: 'normal',
    customerName: 'Laura Pérez',
    customerPhone: '+56 9 1122 3344',
    description: 'Señal WiFi intermitente',
  });
  assert.ok(viaRegistry.subject.includes('INC-112233'));
  assert.ok(viaRegistry.html.includes('No informado'));
});

test('emailService.sendIncidentAlertEmail sends alert to owner emails and logs status', async () => {
  const logs = [];
  let seq = 1;
  async function dbQuery(sql, params = []) {
    if (sql.includes('INSERT INTO email_logs')) {
      const dedupeKey = params[4] || null;
      if (dedupeKey && logs.some((l) => l.dedupeKey === dedupeKey)) {
        return { rows: [] };
      }
      const id = `log-${seq++}`;
      logs.push({ id, template: params[1], toEmail: params[2], status: 'skipped', dedupeKey });
      return { rows: [{ id }] };
    }
    if (sql.includes('UPDATE email_logs')) {
      const entry = logs.find((l) => l.id === params[0]);
      if (entry && sql.includes("status = 'sent'")) {
        entry.status = 'sent';
      }
      return { rows: [] };
    }
    return { rows: [] };
  }

  const sentPayloads = [];
  const jsonTransport = nodemailer.createTransport({ jsonTransport: true });
  const emailService = createEmailService({
    dbQuery,
    getTransporter: () => ({
      async sendMail(opts) {
        const info = await jsonTransport.sendMail(opts);
        sentPayloads.push(JSON.parse(info.message));
        return info;
      },
    }),
    config: {
      EMAIL_ENABLED: true,
      MAIL_FROM: 'Cabañas Brisas Quisqueñas <riquelmeana214@gmail.com>',
      OWNER_NOTIFICATION_EMAIL: 'riquelmeana214@gmail.com',
      CLIENT_PUBLIC_URL: 'http://localhost:5173',
    },
  });

  const results = await emailService.sendIncidentAlertEmail({
    ticket: {
      id: 'ticket-1',
      ticketCode: 'INC-8899AA',
      category: 'acceso_llaves',
      priority: 'alta',
      customerName: 'Paula Díaz',
      customerPhone: '+56 9 5544 3322',
      bookingCode: 'BQ-223344',
      description: 'La chapa de acceso está trabada.',
    },
    settings: {
      ownerEmails: ['riquelmeana214@gmail.com'],
    },
  });

  assert.equal(results.length, 1);
  assert.equal(results[0].status, 'sent');
  assert.equal(results[0].template, 'owner_incident_alert');
  assert.equal(sentPayloads.length, 1);
  assert.equal(sentPayloads[0].to[0].address, 'riquelmeana214@gmail.com');
  assert.equal(logs[0].status, 'sent');
});

test('chat routes verify WhatsApp webhook challenge and validate payloads', async () => {
  const app = createApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });

  try {
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    const okWebhookRes = await fetch(
      `${baseUrl}/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(
        env.WHATSAPP_VERIFY_TOKEN
      )}&hub.challenge=challenge-9876`
    );
    assert.equal(okWebhookRes.status, 200);
    assert.equal(await okWebhookRes.text(), 'challenge-9876');

    const badWebhookRes = await fetch(
      `${baseUrl}/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong-token&hub.challenge=123`
    );
    assert.equal(badWebhookRes.status, 403);

    const badMessageRes = await fetch(`${baseUrl}/api/chat/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '' }),
    });
    assert.equal(badMessageRes.status, 400);
    const badMessageJson = await badMessageRes.json();
    assert.equal(badMessageJson.error.code, 'VALIDATION_ERROR');

    const badIncidentRes = await fetch(`${baseUrl}/api/chat/incidents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'agua_caliente',
        customerName: 'Ana',
        customerPhone: '123',
        description: 'ok',
      }),
    });
    assert.equal(badIncidentRes.status, 400);
    const badIncidentJson = await badIncidentRes.json();
    assert.equal(badIncidentJson.error.code, 'VALIDATION_ERROR');
  } finally {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});
