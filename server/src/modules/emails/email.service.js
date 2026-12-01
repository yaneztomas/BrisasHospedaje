import { env } from '../../config/env.js';
import { query as defaultQuery } from '../../db/pool.js';
import { getMailer } from './mailer.js';
import { renderAdminCustomMessage } from './templates/adminCustomMessage.js';
import { renderCustomerBookingCancelled } from './templates/customerBookingCancelled.js';
import { renderCustomerBookingConfirmed } from './templates/customerBookingConfirmed.js';
import { renderOwnerBookingNotification } from './templates/ownerBookingNotification.js';
import { renderOwnerIncidentAlert } from './templates/ownerIncidentAlert.js';

const TEMPLATE_RENDERERS = {
  customer_booking_confirmed: renderCustomerBookingConfirmed,
  customer_booking_cancelled: renderCustomerBookingCancelled,
  owner_payment_confirmed: renderOwnerBookingNotification,
  owner_incident_alert: renderOwnerIncidentAlert,
  admin_custom_message: renderAdminCustomMessage,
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
  async function deliverWithLogUpdate({ logId, toEmail, subject, html, text }) {
    try {
      const transporter = getTransporter();
      const info = await transporter.sendMail({
        from: config.MAIL_FROM,
        to: toEmail,
        subject,
        html,
        text,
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
        status: 'sent',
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
        status: 'failed',
        error: errorMessage,
      };
    }
  }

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
        logId: null,
        recipientRole,
        toEmail: '',
        template,
        status: 'skipped',
        subject: rendered.subject,
        error: 'Destinatario vacío',
      };
    }

    if (!config.EMAIL_ENABLED) {
      let skippedLogId = null;
      try {
        const res = await dbQuery(
          `
          INSERT INTO email_logs (
            booking_id, template, to_email, subject, status, dedupe_key, metadata, html_body, text_body
          )
          VALUES ($1, $2, $3, $4, 'skipped'::email_status, $5, $6::jsonb, $7, $8)
          ON CONFLICT (dedupe_key) DO NOTHING
          RETURNING id
          `,
          [
            bookingId,
            template,
            normalizedTo,
            rendered.subject,
            dedupeKey,
            JSON.stringify(metadata),
            rendered.html,
            rendered.text,
          ]
        );
        skippedLogId = res?.rows?.[0]?.id || null;
      } catch {
      }

      return {
        logId: skippedLogId,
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
          booking_id, template, to_email, subject, status, dedupe_key, metadata, html_body, text_body
        )
        VALUES ($1, $2, $3, $4, 'skipped'::email_status, $5, $6::jsonb, $7, $8)
        ON CONFLICT (dedupe_key) DO NOTHING
        RETURNING id
        `,
        [
          bookingId,
          template,
          normalizedTo,
          rendered.subject,
          dedupeKey,
          JSON.stringify(metadata),
          rendered.html,
          rendered.text,
        ]
      );

      if (insertResult.rows.length === 0) {
        return {
          logId: null,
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
          booking_id, template, to_email, subject, status, metadata, html_body, text_body
        )
        VALUES ($1, $2, $3, $4, 'skipped'::email_status, $5::jsonb, $6, $7)
        RETURNING id
        `,
        [
          bookingId,
          template,
          normalizedTo,
          rendered.subject,
          JSON.stringify(metadata),
          rendered.html,
          rendered.text,
        ]
      );
      logId = insertResult.rows[0].id;
    }

    const delivery = await deliverWithLogUpdate({
      logId,
      toEmail: normalizedTo,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });

    return {
      logId,
      recipientRole,
      toEmail: normalizedTo,
      template,
      status: delivery.status,
      subject: rendered.subject,
      ...(delivery.messageId !== undefined ? { messageId: delivery.messageId } : {}),
      ...(delivery.error !== undefined ? { error: delivery.error } : {}),
    };
  }

  function buildBookingCommonData({
    booking,
    payment = null,
    accommodation,
    location,
    extras = [],
    accessToken = null,
    settings = {},
  }) {
    return {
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
      methodDetail: payment?.methodDetail || 'Flow',
      commerceOrder: payment?.commerceOrder || null,
      checkInTime: settings.checkInTime || '15:00',
      checkOutTime: settings.checkOutTime || '12:00',
      cancellationText: settings.cancellationText || '',
      conditions: settings.conditions || [],
      prohibitions: settings.prohibitions || [],
      accessToken,
    };
  }

  async function sendConfirmedBookingEmails({
    booking,
    payment,
    accommodation,
    location,
    extras,
    accessToken,
    settings,
    ignoreDedupe = false,
    metadata = {},
  }) {
    const commonData = buildBookingCommonData({
      booking,
      payment,
      accommodation,
      location,
      extras,
      accessToken,
      settings,
    });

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
      dedupeKey: ignoreDedupe ? null : `customer_booking_confirmed:${booking.id}`,
      metadata: {
        bookingCode: booking.code,
        paymentId: payment?.id || null,
        ...metadata,
      },
    });
    results.push(customerResult);

    for (const ownerEmail of ownerEmails) {
      const ownerResult = await sendBookingEmail({
        template: 'owner_payment_confirmed',
        recipientRole: 'owner',
        toEmail: ownerEmail,
        bookingId: booking.id,
        data: commonData,
        dedupeKey: ignoreDedupe
          ? null
          : `owner_payment_confirmed:${payment?.id || booking.id}:${String(ownerEmail).toLowerCase()}`,
        metadata: {
          bookingCode: booking.code,
          paymentId: payment?.id || null,
          ...metadata,
        },
      });
      results.push(ownerResult);
    }

    return results;
  }

  async function sendBookingCancelledEmail({
    booking,
    accommodation,
    location,
    settings = {},
    reason = null,
    ignoreDedupe = false,
    metadata = {},
  }) {
    const commonData = {
      ...buildBookingCommonData({
        booking,
        accommodation,
        location,
        settings,
      }),
      cancellationReason: reason || booking.cancellationReason || null,
    };

    return sendBookingEmail({
      template: 'customer_booking_cancelled',
      recipientRole: 'customer',
      toEmail: booking.contactEmail,
      bookingId: booking.id,
      data: commonData,
      dedupeKey: ignoreDedupe ? null : `customer_booking_cancelled:${booking.id}`,
      metadata: {
        bookingCode: booking.code,
        reason: reason || booking.cancellationReason || null,
        ...metadata,
      },
    });
  }

  async function sendAdminCustomEmail({
    toEmail,
    subject,
    message,
    bookingId = null,
    bookingCode = null,
    recipientName = null,
    accommodationName = null,
    senderName = null,
    adminUserId = null,
  }) {
    return sendBookingEmail({
      template: 'admin_custom_message',
      recipientRole: 'customer',
      toEmail,
      bookingId,
      dedupeKey: null,
      data: {
        subject,
        message,
        recipientName,
        bookingCode,
        accommodationName,
        senderName,
      },
      metadata: {
        bookingCode,
        recipientName,
        accommodationName,
        senderName,
        adminUserId,
        customMessage: true,
        messagePreview: String(message || '').slice(0, 500),
      },
    });
  }

  async function retryLoggedEmail({ logId, toEmail, subject, html, text, metadataPatch = null }) {
    if (!config.EMAIL_ENABLED) {
      await dbQuery(
        `
        UPDATE email_logs
        SET status = 'skipped'::email_status,
            html_body = COALESCE(html_body, $2),
            text_body = COALESCE(text_body, $3),
            metadata = CASE WHEN $4::jsonb IS NULL THEN metadata ELSE metadata || $4::jsonb END,
            error = 'Envío de correos deshabilitado (EMAIL_ENABLED=false)'
        WHERE id = $1
        `,
        [logId, html, text, metadataPatch ? JSON.stringify(metadataPatch) : null]
      );
      return { logId, status: 'skipped' };
    }

    if (html || text || metadataPatch) {
      await dbQuery(
        `
        UPDATE email_logs
        SET html_body = COALESCE(html_body, $2),
            text_body = COALESCE(text_body, $3),
            metadata = CASE WHEN $4::jsonb IS NULL THEN metadata ELSE metadata || $4::jsonb END
        WHERE id = $1
        `,
        [logId, html, text, metadataPatch ? JSON.stringify(metadataPatch) : null]
      );
    }

    const delivery = await deliverWithLogUpdate({
      logId,
      toEmail,
      subject,
      html,
      text,
    });

    return {
      logId,
      ...delivery,
    };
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
    sendBookingCancelledEmail,
    sendAdminCustomEmail,
    sendIncidentAlertEmail,
    retryLoggedEmail,
  };
}

const defaultEmailService = createEmailService();

export const sendBookingEmail = defaultEmailService.sendBookingEmail;
export const sendConfirmedBookingEmails = defaultEmailService.sendConfirmedBookingEmails;
export const sendBookingCancelledEmail = defaultEmailService.sendBookingCancelledEmail;
export const sendAdminCustomEmail = defaultEmailService.sendAdminCustomEmail;
export const sendIncidentAlertEmail = defaultEmailService.sendIncidentAlertEmail;
export const retryLoggedEmail = defaultEmailService.retryLoggedEmail;
