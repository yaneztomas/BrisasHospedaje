import { env } from '../../config/env.js';
import { query as defaultQuery } from '../../db/pool.js';
import { getMailer } from './mailer.js';
import { renderCustomerBookingConfirmed } from './templates/customerBookingConfirmed.js';
import { renderOwnerBookingNotification } from './templates/ownerBookingNotification.js';
import { renderOwnerIncidentAlert } from './templates/ownerIncidentAlert.js';

const TEMPLATE_RENDERERS = {
  customer_booking_confirmed: renderCustomerBookingConfirmed,
  owner_payment_confirmed: renderOwnerBookingNotification,
  owner_incident_alert: renderOwnerIncidentAlert,
};

export function renderEmailTemplate(template, data) {
  const renderer = TEMPLATE_RENDERERS[template];
  if (!renderer) {
    throw new Error(`Plantilla de correo desconocida: ${template}`);
  }
  return renderer(data);
}

export function createEmailService({
  dbQuery = defaultQuery,
  getTransporter = getMailer,
  config = env,
} = {}) {
  async function sendBookingEmail({
    template,
    recipientRole = 'customer',
    toEmail,
    bookingId = null,
    data,
    dedupeKey = null,
    metadata = {},
  }) {
    const normalizedTo = String(toEmail || '').trim();
    const rendered = renderEmailTemplate(template, {
      ...data,
      clientPublicUrl: config.CLIENT_PUBLIC_URL,
    });

    if (!normalizedTo) {
      return {
        recipientRole,
        toEmail: '',
        template,
        status: 'skipped',
        subject: rendered.subject,
        error: 'Destinatario vacío',
      };
    }

    if (!config.EMAIL_ENABLED) {
      try {
        await dbQuery(
          `
          INSERT INTO email_logs (
            booking_id, template, to_email, subject, status, dedupe_key, metadata
          )
          VALUES ($1, $2, $3, $4, 'skipped'::email_status, $5, $6::jsonb)
          ON CONFLICT (dedupe_key) DO NOTHING
          `,
          [bookingId, template, normalizedTo, rendered.subject, dedupeKey, JSON.stringify(metadata)]
        );
      } catch {
      }

      return {
        recipientRole,
        toEmail: normalizedTo,
        template,
        status: 'skipped',
        subject: rendered.subject,
      };
    }

    let logId = null;

    if (dedupeKey) {
      const insertResult = await dbQuery(
        `
        INSERT INTO email_logs (
          booking_id, template, to_email, subject, status, dedupe_key, metadata
        )
        VALUES ($1, $2, $3, $4, 'skipped'::email_status, $5, $6::jsonb)
        ON CONFLICT (dedupe_key) DO NOTHING
        RETURNING id
        `,
        [bookingId, template, normalizedTo, rendered.subject, dedupeKey, JSON.stringify(metadata)]
      );

      if (insertResult.rows.length === 0) {
        return {
          recipientRole,
          toEmail: normalizedTo,
          template,
          status: 'skipped',
          subject: rendered.subject,
          deduplicated: true,
        };
      }
      logId = insertResult.rows[0].id;
    } else {
      const insertResult = await dbQuery(
        `
        INSERT INTO email_logs (
          booking_id, template, to_email, subject, status, metadata
        )
        VALUES ($1, $2, $3, $4, 'skipped'::email_status, $5::jsonb)
        RETURNING id
        `,
        [bookingId, template, normalizedTo, rendered.subject, JSON.stringify(metadata)]
      );
      logId = insertResult.rows[0].id;
    }

    try {
      const transporter = getTransporter();
      const info = await transporter.sendMail({
        from: config.MAIL_FROM,
        to: normalizedTo,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      });

      const messageId = info?.messageId || null;

      await dbQuery(
        `
        UPDATE email_logs
        SET status = 'sent'::email_status,
            provider_message_id = $2,
            sent_at = now(),
            error = NULL
        WHERE id = $1
        `,
        [logId, messageId]
      );

      return {
        recipientRole,
        toEmail: normalizedTo,
        template,
        status: 'sent',
        subject: rendered.subject,
        messageId,
      };
    } catch (err) {
      const errorMessage = err?.message || 'Error SMTP desconocido';
      try {
        await dbQuery(
          `
          UPDATE email_logs
          SET status = 'failed'::email_status,
              error = $2
          WHERE id = $1
          `,
          [logId, errorMessage]
        );
      } catch {
      }

      return {
        recipientRole,
        toEmail: normalizedTo,
        template,
        status: 'failed',
        subject: rendered.subject,
        error: errorMessage,
      };
    }
  }

  async function sendConfirmedBookingEmails({
    booking,
    payment,
    accommodation,
    location,
    extras,
    accessToken,
    settings,
  }) {
    const commonData = {
      bookingId: booking.id,
      code: booking.code,
      accommodationName: accommodation.name,
      locationName: location?.name || 'Cabañas Brisas Quisqueñas',
      locationAddress: location?.address || 'Av. Francia 0149, El Quisco, Valparaíso',
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      nights: booking.nights,
      guests: booking.guests,
      extras: extras || [],
      customerName: booking.contactName,
      customerEmail: booking.contactEmail,
      customerPhone: booking.contactPhone,
      customerRut: booking.contactRut,
      customerNotes: booking.customerNotes,
      paymentMode: booking.paymentMode,
      amountPaid: booking.amountPaid,
      balanceDue: Math.max(0, Number(booking.totalAmount) - Number(booking.amountPaid)),
      totalAmount: booking.totalAmount,
      methodDetail: payment.methodDetail || 'Flow',
      commerceOrder: payment.commerceOrder,
      checkInTime: settings.checkInTime,
      checkOutTime: settings.checkOutTime,
      cancellationText: settings.cancellationText,
      conditions: settings.conditions,
      prohibitions: settings.prohibitions,
      accessToken,
    };

    const ownerEmails =
      settings.ownerEmails && settings.ownerEmails.length > 0
        ? settings.ownerEmails
        : [config.OWNER_NOTIFICATION_EMAIL];

    const results = [];

    const customerResult = await sendBookingEmail({
      template: 'customer_booking_confirmed',
      recipientRole: 'customer',
      toEmail: booking.contactEmail,
      bookingId: booking.id,
      data: commonData,
      dedupeKey: `customer_booking_confirmed:${booking.id}`,
      metadata: { bookingCode: booking.code, paymentId: payment.id },
    });
    results.push(customerResult);

    for (const ownerEmail of ownerEmails) {
      const ownerResult = await sendBookingEmail({
        template: 'owner_payment_confirmed',
        recipientRole: 'owner',
        toEmail: ownerEmail,
        bookingId: booking.id,
        data: commonData,
        dedupeKey: `owner_payment_confirmed:${payment.id}:${String(ownerEmail).toLowerCase()}`,
        metadata: { bookingCode: booking.code, paymentId: payment.id },
      });
      results.push(ownerResult);
    }

    return results;
  }

  async function sendIncidentAlertEmail({ ticket, settings = {} }) {
    const ownerEmails =
      Array.isArray(settings?.ownerEmails) && settings.ownerEmails.length > 0
        ? settings.ownerEmails
        : [config.OWNER_NOTIFICATION_EMAIL];

    const data = {
      ticketCode: ticket.ticketCode,
      category: ticket.category,
      priority: ticket.priority,
      customerName: ticket.customerName,
      customerPhone: ticket.customerPhone,
      customerEmail: ticket.customerEmail || null,
      bookingCode: ticket.bookingCode || null,
      description: ticket.description,
      whatsappUrl: ticket.customerWhatsappUrl || null,
      createdAt: ticket.createdAt || null,
    };

    const results = [];
    for (const ownerEmail of ownerEmails) {
      const result = await sendBookingEmail({
        template: 'owner_incident_alert',
        recipientRole: 'owner',
        toEmail: ownerEmail,
        bookingId: null,
        data,
        dedupeKey: `owner_incident_alert:${ticket.ticketCode}:${String(ownerEmail).toLowerCase()}`,
        metadata: {
          ticketId: ticket.id || null,
          ticketCode: ticket.ticketCode,
          category: ticket.category,
          priority: ticket.priority,
          bookingCode: ticket.bookingCode || null,
        },
      });
      results.push(result);
    }

    return results;
  }

  return {
    sendBookingEmail,
    sendConfirmedBookingEmails,
    sendIncidentAlertEmail,
  };
}

const defaultEmailService = createEmailService();

export const sendBookingEmail = defaultEmailService.sendBookingEmail;
export const sendConfirmedBookingEmails = defaultEmailService.sendConfirmedBookingEmails;
export const sendIncidentAlertEmail = defaultEmailService.sendIncidentAlertEmail;
