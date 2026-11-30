import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { withTransaction } from '../../db/tx.js';
import { randomToken } from '../../lib/tokens.js';
import {
  listActiveExtras,
  listActiveLocationsWithAccommodations,
} from '../accommodations/accommodations.repository.js';
import { sendIncidentAlertEmail } from '../emails/email.service.js';
import { getBusinessSettings } from '../settings/settings.repository.js';
import { generateBotReply, normalizeText } from './botEngine.js';
import {
  findChatSessionByToken,
  insertChatMessage,
  insertSupportTicket,
  listChatMessagesBySessionId,
  upsertChatSession,
} from './chat.repository.js';

const BUSINESS_WHATSAPP_NUMBER = '56962505955';
const TICKET_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const HIGH_PRIORITY_CATEGORIES = new Set(['agua_caliente', 'acceso_llaves', 'urgente']);

function generateIncidentCode(length = 6) {
  let suffix = '';
  for (let i = 0; i < length; i += 1) {
    suffix += TICKET_ALPHABET[crypto.randomInt(0, TICKET_ALPHABET.length)];
  }
  return `INC-${suffix}`;
}

function buildBusinessWhatsappUrlForTicket(ticket) {
  const parts = [
    `Hola, reporto incidencia ${ticket.ticketCode} (${ticket.category}).`,
    ticket.bookingCode ? `Reserva: ${ticket.bookingCode}.` : null,
    `Nombre: ${ticket.customerName}.`,
    `Detalle: ${ticket.description}`,
  ].filter(Boolean);

  return `https://wa.me/${BUSINESS_WHATSAPP_NUMBER}?text=${encodeURIComponent(parts.join(' '))}`;
}

function buildCustomerWhatsappUrl(phone, ticketCode) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return null;
  const normalized =
    digits.startsWith('56')
      ? digits
      : digits.length === 9 && digits.startsWith('9')
        ? `56${digits}`
        : digits.length === 8
          ? `569${digits}`
          : digits;
  const text = encodeURIComponent(
    `Hola, te escribimos de Cabañas Brisas Quisqueñas por tu ticket ${ticketCode}.`
  );
  return `https://wa.me/${normalized}?text=${text}`;
}

export async function handleChatMessage({
  sessionToken = null,
  message,
  customerName = null,
  customerPhone = null,
  channel = 'web_whatsapp',
}) {
  const resolvedToken = sessionToken || randomToken(24);

  const [locations, extras, settings] = await Promise.all([
    listActiveLocationsWithAccommodations(),
    listActiveExtras(),
    getBusinessSettings(),
  ]);

  const botReply = generateBotReply({
    message,
    locations,
    extras,
    settings,
  });

  const persisted = await withTransaction(async (client) => {
    const session = await upsertChatSession(
      {
        sessionToken: resolvedToken,
        channel,
        customerName: customerName || null,
        customerPhone: customerPhone || null,
      },
      client
    );

    await insertChatMessage(
      {
        sessionId: session.id,
        sender: 'user',
        intent: null,
        body: message,
        quickReplies: [],
      },
      client
    );

    const botMessage = await insertChatMessage(
      {
        sessionId: session.id,
        sender: 'bot',
        intent: botReply.intent,
        body: botReply.body,
        quickReplies: botReply.quickReplies,
      },
      client
    );

    const messages = await listChatMessagesBySessionId(session.id, client);

    return {
      session,
      botMessage,
      messages,
    };
  });

  return {
    sessionToken: persisted.session.sessionToken,
    reply: {
      id: persisted.botMessage.id,
      sender: 'bot',
      role: 'bot',
      intent: botReply.intent,
      body: botReply.body,
      text: botReply.body,
      quickReplies: botReply.quickReplies,
      actionLink: botReply.actionLink,
      openIncidentForm: botReply.openIncidentForm,
      whatsappUrl: botReply.whatsappUrl,
      createdAt: persisted.botMessage.createdAt,
    },
    messages: persisted.messages,
  };
}

export async function getChatSessionHistory(sessionToken) {
  const session = await findChatSessionByToken(sessionToken);
  if (!session) {
    return {
      sessionToken,
      messages: [],
    };
  }

  const messages = await listChatMessagesBySessionId(session.id);
  return {
    sessionToken: session.sessionToken,
    messages,
  };
}

export async function createIncidentTicket({
  sessionToken = null,
  bookingCode = null,
  category,
  customerName,
  customerPhone,
  customerEmail = null,
  description,
}) {
  const normalizedCategory = normalizeText(category).replace(/\s+/g, '_');
  const priority = HIGH_PRIORITY_CATEGORIES.has(normalizedCategory) ? 'alta' : 'normal';

  const ticket = await withTransaction(async (client) => {
    let session = null;
    if (sessionToken) {
      session = await findChatSessionByToken(sessionToken, client);
      if (session) {
        session = await upsertChatSession(
          {
            sessionToken: session.sessionToken,
            channel: session.channel,
            customerName,
            customerPhone,
            customerEmail: customerEmail || null,
          },
          client
        );
      }
    }

    let created = null;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const ticketCode = generateIncidentCode();
      try {
        created = await insertSupportTicket(
          {
            ticketCode,
            sessionId: session ? session.id : null,
            bookingCode: bookingCode || null,
            category,
            priority,
            customerName,
            customerPhone,
            customerEmail: customerEmail || null,
            description,
          },
          client
        );
        if (created) {
          break;
        }
      } catch (err) {
        if (err.code === '23505') {
          continue;
        }
        throw err;
      }
    }

    if (!created) {
      throw new Error('No fue posible generar un código único para la incidencia.');
    }

    if (session) {
      await insertChatMessage(
        {
          sessionId: session.id,
          sender: 'bot',
          intent: 'incident_created',
          body:
            `Tu reporte ${created.ticketCode} (prioridad ${created.priority}) fue registrado y enviado a la administración. ` +
            'Te contactaremos a la brevedad. Si necesitas atención inmediata, puedes abrir el enlace directo a WhatsApp.',
          quickReplies: ['WhatsApp directo', 'Ver alojamientos'],
        },
        client
      );
    }

    return created;
  });

  const whatsappUrl = buildBusinessWhatsappUrlForTicket(ticket);
  const customerWhatsappUrl = buildCustomerWhatsappUrl(ticket.customerPhone, ticket.ticketCode);

  let emailResults;
  try {
    const settings = await getBusinessSettings();
    emailResults = await sendIncidentAlertEmail({
      ticket: {
        ...ticket,
        customerWhatsappUrl,
      },
      settings,
    });
  } catch (err) {
    emailResults = [
      {
        recipientRole: 'owner',
        toEmail: env.OWNER_NOTIFICATION_EMAIL,
        template: 'owner_incident_alert',
        status: 'failed',
        error: err?.message || 'Error al notificar incidencia por correo',
      },
    ];
  }

  const emailStatus = emailResults.some((item) => item.status === 'sent')
    ? 'sent'
    : emailResults[0]?.status || 'failed';

  return {
    ticketCode: ticket.ticketCode,
    ownerEmail: emailResults[0]?.toEmail || env.OWNER_NOTIFICATION_EMAIL,
    ticket,
    whatsappUrl,
    email: {
      status: emailStatus,
      toEmail: emailResults[0]?.toEmail || env.OWNER_NOTIFICATION_EMAIL,
      results: emailResults,
    },
  };
}

function extractWhatsappMessageText(msg) {
  if (!msg || typeof msg !== 'object') return '';
  if (msg.type === 'text') {
    return String(msg.text?.body || '').trim();
  }
  if (msg.type === 'button') {
    return String(msg.button?.text || '').trim();
  }
  if (msg.type === 'interactive') {
    return String(
      msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title || ''
    ).trim();
  }
  return '';
}

async function sendWhatsappCloudTextMessage({ to, body }) {
  const endpoint = `https://graph.facebook.com/v20.0/${encodeURIComponent(
    env.WHATSAPP_PHONE_NUMBER_ID
  )}/messages`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: {
        preview_url: false,
        body,
      },
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => '');
    throw new Error(`WhatsApp Graph API HTTP ${response.status}: ${errorBody}`);
  }

  return response.json().catch(() => ({}));
}

export async function processWhatsappWebhook(payload) {
  const entries = Array.isArray(payload?.entry) ? payload.entry : [];
  const replies = [];

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const value = change?.value;
      const incomingMessages = Array.isArray(value?.messages) ? value.messages : [];
      const contacts = Array.isArray(value?.contacts) ? value.contacts : [];

      for (const msg of incomingMessages) {
        const from = String(msg?.from || '').trim();
        if (!from) continue;

        const text = extractWhatsappMessageText(msg) || 'Hola';
        const contact =
          contacts.find((c) => c?.wa_id === from) || contacts[0] || null;
        const customerName = contact?.profile?.name || null;

        const chatTurn = await handleChatMessage({
          sessionToken: `wa:${from}`,
          message: text,
          customerName,
          customerPhone: from,
          channel: 'whatsapp_cloud',
        });

        let cloudDelivery = { sent: false, skipped: true };
        if (env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID) {
          const replyBody = chatTurn.reply.actionLink
            ? `${chatTurn.reply.body}\n\n${chatTurn.reply.actionLink.label}: ${env.CLIENT_PUBLIC_URL}${chatTurn.reply.actionLink.to}`
            : chatTurn.reply.body;

          try {
            await sendWhatsappCloudTextMessage({
              to: from,
              body: replyBody,
            });
            cloudDelivery = { sent: true, skipped: false };
          } catch (err) {
            if (env.NODE_ENV !== 'test') {
              console.warn('[whatsapp-webhook] Falló envío por Graph API:', err.message);
            }
            cloudDelivery = { sent: false, skipped: false, error: err.message };
          }
        }

        replies.push({
          from,
          sessionToken: chatTurn.sessionToken,
          intent: chatTurn.reply.intent,
          reply: chatTurn.reply.body,
          cloudDelivery,
        });
      }
    }
  }

  return {
    received: true,
    processed: replies.length,
    replies,
  };
}
