import { query as defaultQuery } from '../../db/pool.js';

function mapChatSessionRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    sessionToken: row.session_token,
    channel: row.channel,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerEmail: row.customer_email,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapChatMessageRow(row) {
  return {
    id: Number(row.id),
    sender: row.sender,
    intent: row.intent,
    body: row.body,
    quickReplies: Array.isArray(row.quick_replies) ? row.quick_replies : [],
    createdAt: row.created_at,
  };
}

function mapSupportTicketRow(row) {
  return {
    id: row.id,
    ticketCode: row.ticket_code,
    sessionId: row.session_id,
    bookingCode: row.booking_code,
    category: row.category,
    priority: row.priority,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerEmail: row.customer_email,
    description: row.description,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function findChatSessionByToken(sessionToken, dbClient = null) {
  const executor = dbClient || { query: defaultQuery };
  const { rows } = await executor.query(
    `SELECT * FROM chat_sessions WHERE session_token = $1`,
    [sessionToken]
  );
  return mapChatSessionRow(rows[0]);
}

export async function upsertChatSession(
  {
    sessionToken,
    channel = 'web_whatsapp',
    customerName = null,
    customerPhone = null,
    customerEmail = null,
  },
  dbClient = null
) {
  const executor = dbClient || { query: defaultQuery };
  const { rows } = await executor.query(
    `
    INSERT INTO chat_sessions (
      session_token, channel, customer_name, customer_phone, customer_email
    )
    VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT (session_token) DO UPDATE SET
      customer_name = COALESCE(EXCLUDED.customer_name, chat_sessions.customer_name),
      customer_phone = COALESCE(EXCLUDED.customer_phone, chat_sessions.customer_phone),
      customer_email = COALESCE(EXCLUDED.customer_email, chat_sessions.customer_email),
      updated_at = now()
    RETURNING *
    `,
    [sessionToken, channel, customerName, customerPhone, customerEmail]
  );
  return mapChatSessionRow(rows[0]);
}

export async function insertChatMessage(
  { sessionId, sender, intent = null, body, quickReplies = [] },
  dbClient = null
) {
  const executor = dbClient || { query: defaultQuery };
  const { rows } = await executor.query(
    `
    INSERT INTO chat_messages (session_id, sender, intent, body, quick_replies)
    VALUES ($1, $2, $3, $4, $5::jsonb)
    RETURNING *
    `,
    [sessionId, sender, intent, body, JSON.stringify(quickReplies || [])]
  );
  return mapChatMessageRow(rows[0]);
}

export async function listChatMessagesBySessionId(sessionId, dbClient = null) {
  const executor = dbClient || { query: defaultQuery };
  const { rows } = await executor.query(
    `
    SELECT id, sender, intent, body, quick_replies, created_at
    FROM chat_messages
    WHERE session_id = $1
    ORDER BY created_at ASC, id ASC
    `,
    [sessionId]
  );
  return rows.map(mapChatMessageRow);
}

export async function insertSupportTicket(
  {
    ticketCode,
    sessionId = null,
    bookingCode = null,
    category,
    priority = 'normal',
    customerName,
    customerPhone,
    customerEmail = null,
    description,
  },
  dbClient = null
) {
  const executor = dbClient || { query: defaultQuery };
  const { rows } = await executor.query(
    `
    INSERT INTO support_tickets (
      ticket_code, session_id, booking_code, category, priority,
      customer_name, customer_phone, customer_email, description
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    ON CONFLICT (ticket_code) DO NOTHING
    RETURNING *
    `,
    [
      ticketCode,
      sessionId,
      bookingCode,
      category,
      priority,
      customerName,
      customerPhone,
      customerEmail,
      description,
    ]
  );
  return rows[0] ? mapSupportTicketRow(rows[0]) : null;
}
