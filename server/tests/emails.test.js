import assert from 'node:assert/strict';
import test from 'node:test';
import nodemailer from 'nodemailer';
import { createEmailService } from '../src/modules/emails/email.service.js';
import { renderCustomerBookingConfirmed } from '../src/modules/emails/templates/customerBookingConfirmed.js';
import { renderOwnerBookingNotification } from '../src/modules/emails/templates/ownerBookingNotification.js';

function createFakeEmailDb() {
  const logs = [];
  let seq = 1;

  async function dbQuery(sql, params = []) {
    if (sql.includes('INSERT INTO email_logs')) {
      const hasDedupe = sql.includes('ON CONFLICT (dedupe_key)');
      const dedupeKey = hasDedupe ? params[4] : null;
      if (dedupeKey && logs.some((entry) => entry.dedupeKey === dedupeKey)) {
        return { rows: [] };
      }

      const id = `log-${seq++}`;
      logs.push({
        id,
        bookingId: params[0],
        template: params[1],
        toEmail: params[2],
        subject: params[3],
        status: 'skipped',
        dedupeKey,
        providerMessageId: null,
        error: null,
      });
      return { rows: [{ id }] };
    }

    if (sql.includes('UPDATE email_logs')) {
      const id = params[0];
      const entry = logs.find((l) => l.id === id);
      if (entry) {
        if (sql.includes("status = 'sent'")) {
          entry.status = 'sent';
          entry.providerMessageId = params[1];
          entry.error = null;
        } else if (sql.includes("status = 'failed'")) {
          entry.status = 'failed';
          entry.error = params[1];
        }
      }
      return { rows: [] };
    }

    return { rows: [] };
  }

  return { dbQuery, logs };
}

const SAMPLE_CONTEXT = {
  booking: {
    id: 'booking-uuid-1',
    code: 'BQ-7K3M9P',
    checkIn: '2027-01-10',
    checkOut: '2027-01-13',
    nights: 3,
    guests: 4,
    contactName: 'Marcela Gómez <script>alert(1)</script>',
    contactEmail: 'marcela@ejemplo.com',
    contactPhone: '+56 9 1234 5678',
    contactRut: '12345678-5',
    customerNotes: 'Llegamos tipo 16:00 hrs',
    paymentMode: 'deposit',
    amountPaid: 122500,
    totalAmount: 245000,
  },
  payment: {
    id: 'payment-uuid-1',
    commerceOrder: 'BQ-7K3M9P-1',
    methodDetail: 'Webpay Plus (Simulado)',
  },
  accommodation: {
    slug: 'brisa-marina',
    name: 'Cabaña Brisa Marina',
  },
  location: {
    name: 'Complejo Av. Francia',
    address: 'Av. Francia 0149, El Quisco, Valparaíso',
  },
  extras: [
    { name: 'Piscina Privada', quantity: 1, subtotal: 10000 },
    { name: 'Tinaja Caliente a Leña', quantity: 2, subtotal: 50000 },
  ],
  accessToken: 'token-secreto-cliente',
  settings: {
    checkInTime: '15:00',
    checkOutTime: '12:00',
    cancellationText: 'Cancelaciones con 7+ días: devolución 100%.',
    conditions: ['Check-in desde las 15:00 hrs.', 'Respeto silencio desde las 23:00 hrs.'],
    prohibitions: ['Prohibido fumar dentro de las cabañas.', 'Prohibido hacer fiestas.'],
    ownerEmails: ['riquelmeana214@gmail.com'],
  },
};

test('customer template includes booking details, Conditions & Prohibitions and escapes HTML', () => {
  const rendered = renderCustomerBookingConfirmed({
    ...SAMPLE_CONTEXT.booking,
    accommodationName: SAMPLE_CONTEXT.accommodation.name,
    locationName: SAMPLE_CONTEXT.location.name,
    locationAddress: SAMPLE_CONTEXT.location.address,
    customerName: SAMPLE_CONTEXT.booking.contactName,
    balanceDue: 122500,
    extras: SAMPLE_CONTEXT.extras,
    methodDetail: SAMPLE_CONTEXT.payment.methodDetail,
    ...SAMPLE_CONTEXT.settings,
    accessToken: SAMPLE_CONTEXT.accessToken,
  });

  assert.ok(rendered.subject.includes('BQ-7K3M9P'));
  assert.ok(rendered.html.includes('Complejo Av. Francia'));
  assert.ok(rendered.html.includes('Av. Francia 0149, El Quisco'));
  assert.ok(rendered.html.includes('Condiciones y Prohibiciones de Brisas Quisqueñas'));
  assert.ok(rendered.html.includes('Prohibido fumar dentro de las cabañas.'));
  assert.ok(rendered.html.includes('/reserva/BQ-7K3M9P?t=token-secreto-cliente'));
  assert.equal(rendered.html.includes('<script>alert(1)</script>'), false);
  assert.ok(rendered.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('owner template includes complete customer, stay, extras and payment summary', () => {
  const rendered = renderOwnerBookingNotification({
    ...SAMPLE_CONTEXT.booking,
    accommodationName: SAMPLE_CONTEXT.accommodation.name,
    locationName: SAMPLE_CONTEXT.location.name,
    locationAddress: SAMPLE_CONTEXT.location.address,
    customerName: 'Marcela Gómez',
    customerEmail: SAMPLE_CONTEXT.booking.contactEmail,
    customerPhone: SAMPLE_CONTEXT.booking.contactPhone,
    customerRut: SAMPLE_CONTEXT.booking.contactRut,
    customerNotes: SAMPLE_CONTEXT.booking.customerNotes,
    balanceDue: 122500,
    extras: SAMPLE_CONTEXT.extras,
    methodDetail: SAMPLE_CONTEXT.payment.methodDetail,
    commerceOrder: SAMPLE_CONTEXT.payment.commerceOrder,
  });

  assert.ok(rendered.subject.includes('BQ-7K3M9P'));
  assert.ok(rendered.text.includes('marcela@ejemplo.com'));
  assert.ok(rendered.text.includes('12345678-5'));
  assert.ok(rendered.text.includes('Tinaja Caliente a Leña x2'));
  assert.ok(rendered.text.includes('$122.500 CLP'));
});

test('emailService sends both customer and owner emails and deduplicates repeated sends', async () => {
  const { dbQuery, logs } = createFakeEmailDb();
  const sentPayloads = [];
  const jsonTransport = nodemailer.createTransport({ jsonTransport: true });
  const wrappedTransport = {
    async sendMail(mailOptions) {
      const info = await jsonTransport.sendMail(mailOptions);
      sentPayloads.push(JSON.parse(info.message));
      return info;
    },
  };

  const emailService = createEmailService({
    dbQuery,
    getTransporter: () => wrappedTransport,
    config: {
      EMAIL_ENABLED: true,
      MAIL_FROM: 'Cabañas Brisas Quisqueñas <riquelmeana214@gmail.com>',
      OWNER_NOTIFICATION_EMAIL: 'riquelmeana214@gmail.com',
      CLIENT_PUBLIC_URL: 'http://localhost:5173',
    },
  });

  const firstRun = await emailService.sendConfirmedBookingEmails(SAMPLE_CONTEXT);
  assert.equal(firstRun.length, 2);
  assert.equal(firstRun[0].status, 'sent');
  assert.equal(firstRun[0].recipientRole, 'customer');
  assert.equal(firstRun[1].status, 'sent');
  assert.equal(firstRun[1].recipientRole, 'owner');
  assert.equal(sentPayloads.length, 2);
  assert.equal(sentPayloads[0].to[0].address, 'marcela@ejemplo.com');
  assert.equal(sentPayloads[1].to[0].address, 'riquelmeana214@gmail.com');

  const secondRun = await emailService.sendConfirmedBookingEmails(SAMPLE_CONTEXT);
  assert.equal(secondRun[0].status, 'skipped');
  assert.equal(secondRun[0].deduplicated, true);
  assert.equal(secondRun[1].status, 'skipped');
  assert.equal(secondRun[1].deduplicated, true);
  assert.equal(sentPayloads.length, 2);
  assert.equal(logs.filter((l) => l.status === 'sent').length, 2);
});

test('emailService does not throw when SMTP transport fails and records failed status', async () => {
  const { dbQuery, logs } = createFakeEmailDb();
  const failingTransport = {
    async sendMail() {
      throw new Error('SMTP connection refused');
    },
  };

  const emailService = createEmailService({
    dbQuery,
    getTransporter: () => failingTransport,
    config: {
      EMAIL_ENABLED: true,
      MAIL_FROM: 'Cabañas Brisas Quisqueñas <riquelmeana214@gmail.com>',
      OWNER_NOTIFICATION_EMAIL: 'riquelmeana214@gmail.com',
      CLIENT_PUBLIC_URL: 'http://localhost:5173',
    },
  });

  const result = await emailService.sendConfirmedBookingEmails(SAMPLE_CONTEXT);
  assert.equal(result.length, 2);
  assert.equal(result[0].status, 'failed');
  assert.equal(result[0].error, 'SMTP connection refused');
  assert.equal(result[1].status, 'failed');
  assert.equal(logs.every((l) => l.status === 'failed'), true);
});
