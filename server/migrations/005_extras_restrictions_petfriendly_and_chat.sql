ALTER TABLE extras
  ADD COLUMN IF NOT EXISTS allowed_accommodation_types accommodation_type[];

CREATE TABLE IF NOT EXISTS chat_sessions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_token  text NOT NULL UNIQUE,
  channel        text NOT NULL DEFAULT 'web_whatsapp',
  customer_name  text,
  customer_phone text,
  customer_email citext,
  status         text NOT NULL DEFAULT 'open',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS chat_sessions_set_updated_at ON chat_sessions;
CREATE TRIGGER chat_sessions_set_updated_at
  BEFORE UPDATE ON chat_sessions
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS chat_messages (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id    uuid NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  sender        text NOT NULL CHECK (sender IN ('user', 'bot', 'agent')),
  intent        text,
  body          text NOT NULL,
  quick_replies jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chat_messages_session_idx
  ON chat_messages (session_id, created_at);

CREATE TABLE IF NOT EXISTS support_tickets (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code    text NOT NULL UNIQUE,
  session_id     uuid REFERENCES chat_sessions(id) ON DELETE SET NULL,
  booking_code   text,
  category       text NOT NULL,
  priority       text NOT NULL DEFAULT 'normal',
  customer_name  text NOT NULL,
  customer_phone text NOT NULL,
  customer_email citext,
  description    text NOT NULL,
  status         text NOT NULL DEFAULT 'open',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS support_tickets_set_updated_at ON support_tickets;
CREATE TRIGGER support_tickets_set_updated_at
  BEFORE UPDATE ON support_tickets
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS support_tickets_status_idx
  ON support_tickets (status, created_at DESC);
