CREATE TABLE IF NOT EXISTS reviews (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source        text NOT NULL DEFAULT 'google',
  author_name   text NOT NULL,
  rating        smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment       text NOT NULL,
  relative_time text,
  highlight_tag text,
  published_at  date,
  is_visible    boolean NOT NULL DEFAULT true,
  sort_order    smallint NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS reviews_visible_idx
  ON reviews (is_visible, sort_order, published_at DESC);

DROP TRIGGER IF EXISTS reviews_set_updated_at ON reviews;
CREATE TRIGGER reviews_set_updated_at
  BEFORE UPDATE ON reviews
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS email_logs (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id          uuid REFERENCES bookings(id) ON DELETE SET NULL,
  template            text NOT NULL,
  to_email            citext NOT NULL,
  subject             text NOT NULL,
  status              email_status NOT NULL,
  dedupe_key          text UNIQUE,
  provider_message_id text,
  error               text,
  metadata            jsonb NOT NULL DEFAULT '{}'::jsonb,
  sent_at             timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS email_logs_booking_idx ON email_logs (booking_id);
CREATE INDEX IF NOT EXISTS email_logs_created_idx ON email_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS app_settings (
  key                 text PRIMARY KEY,
  value               jsonb NOT NULL,
  description         text,
  updated_by_admin_id uuid REFERENCES admin_users(id),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS app_settings_set_updated_at ON app_settings;
CREATE TRIGGER app_settings_set_updated_at
  BEFORE UPDATE ON app_settings
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();
