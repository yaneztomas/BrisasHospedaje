CREATE TABLE IF NOT EXISTS admin_users (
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

DROP TRIGGER IF EXISTS admin_users_set_updated_at ON admin_users;
CREATE TRIGGER admin_users_set_updated_at
  BEFORE UPDATE ON admin_users
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS customers (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email      citext NOT NULL UNIQUE,
  full_name  text NOT NULL,
  phone      text NOT NULL,
  rut        text,
  notes      text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS customers_set_updated_at ON customers;
CREATE TRIGGER customers_set_updated_at
  BEFORE UPDATE ON customers
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS bookings (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code                text NOT NULL UNIQUE,
  customer_id         uuid NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  accommodation_id    uuid NOT NULL REFERENCES accommodations(id) ON DELETE RESTRICT,
  check_in            date NOT NULL,
  check_out           date NOT NULL,
  stay                daterange GENERATED ALWAYS AS (daterange(check_in, check_out, '[)')) STORED,
  nights              integer GENERATED ALWAYS AS (check_out - check_in) STORED,
  guests              smallint NOT NULL CHECK (guests >= 1),
  status              booking_status NOT NULL DEFAULT 'pending_payment',
  source              booking_source NOT NULL DEFAULT 'web',
  payment_mode        payment_mode NOT NULL DEFAULT 'full',
  contact_name        text NOT NULL,
  contact_email       citext NOT NULL,
  contact_phone       text NOT NULL,
  contact_rut         text,
  customer_notes      text,
  admin_notes         text,
  currency            char(3) NOT NULL DEFAULT 'CLP',
  lodging_total       integer NOT NULL CHECK (lodging_total >= 0),
  extras_total        integer NOT NULL DEFAULT 0 CHECK (extras_total >= 0),
  discount_total      integer NOT NULL DEFAULT 0 CHECK (discount_total >= 0),
  total_amount        integer NOT NULL CHECK (total_amount >= 0),
  deposit_percent     smallint CHECK (deposit_percent BETWEEN 1 AND 100),
  amount_due_now      integer NOT NULL,
  amount_paid         integer NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  price_breakdown     jsonb NOT NULL DEFAULT '{}'::jsonb,
  access_token_hash   text NOT NULL,
  idempotency_key     text UNIQUE,
  expires_at          timestamptz,
  confirmed_at        timestamptz,
  cancelled_at        timestamptz,
  cancellation_reason text,
  expired_at          timestamptz,
  completed_at        timestamptz,
  requires_attention  boolean NOT NULL DEFAULT false,
  attention_reason    text,
  created_by_admin_id uuid REFERENCES admin_users(id),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bookings_dates_chk   CHECK (check_out > check_in),
  CONSTRAINT bookings_amounts_chk CHECK (amount_due_now BETWEEN 0 AND total_amount),
  CONSTRAINT bookings_no_overlap EXCLUDE USING gist (
    accommodation_id WITH =,
    stay WITH &&
  ) WHERE (status IN ('pending_payment', 'confirmed', 'completed'))
);

CREATE INDEX IF NOT EXISTS bookings_pending_expiry_idx ON bookings (expires_at) WHERE status = 'pending_payment';
CREATE INDEX IF NOT EXISTS bookings_check_in_idx       ON bookings (check_in);
CREATE INDEX IF NOT EXISTS bookings_acc_check_in_idx   ON bookings (accommodation_id, check_in);
CREATE INDEX IF NOT EXISTS bookings_customer_idx       ON bookings (customer_id);
CREATE INDEX IF NOT EXISTS bookings_created_at_idx     ON bookings (created_at DESC);
CREATE INDEX IF NOT EXISTS bookings_status_idx         ON bookings (status);
CREATE INDEX IF NOT EXISTS bookings_attention_idx      ON bookings (id) WHERE requires_attention;

DROP TRIGGER IF EXISTS bookings_set_updated_at ON bookings;
CREATE TRIGGER bookings_set_updated_at
  BEFORE UPDATE ON bookings
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS booking_extras (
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

CREATE TABLE IF NOT EXISTS booking_events (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id    uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  event_type    text NOT NULL,
  from_status   booking_status,
  to_status     booking_status,
  actor_type    text NOT NULL CHECK (actor_type IN ('system', 'customer', 'admin', 'flow')),
  admin_user_id uuid REFERENCES admin_users(id),
  data          jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS booking_events_booking_idx
  ON booking_events (booking_id, created_at);

CREATE TABLE IF NOT EXISTS payments (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id             uuid NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  provider               payment_provider NOT NULL,
  status                 payment_status NOT NULL DEFAULT 'pending',
  amount                 integer NOT NULL CHECK (amount > 0),
  currency               char(3) NOT NULL DEFAULT 'CLP',
  commerce_order         text UNIQUE,
  flow_token             text UNIQUE,
  flow_order             bigint UNIQUE,
  flow_status            smallint,
  payment_url            text,
  method_detail          text,
  reference              text,
  raw_payload            jsonb,
  paid_at                timestamptz,
  registered_by_admin_id uuid REFERENCES admin_users(id),
  notes                  text,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CHECK (provider <> 'flow' OR commerce_order IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS payments_booking_idx ON payments (booking_id);
CREATE INDEX IF NOT EXISTS payments_status_idx  ON payments (status, created_at);
CREATE INDEX IF NOT EXISTS payments_paid_at_idx ON payments (paid_at) WHERE status = 'paid';

DROP TRIGGER IF EXISTS payments_set_updated_at ON payments;
CREATE TRIGGER payments_set_updated_at
  BEFORE UPDATE ON payments
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS date_blocks (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id    uuid NOT NULL REFERENCES accommodations(id) ON DELETE CASCADE,
  start_date          date NOT NULL,
  end_date            date NOT NULL,
  period              daterange GENERATED ALWAYS AS (daterange(start_date, end_date, '[]')) STORED,
  reason              text NOT NULL,
  created_by_admin_id uuid REFERENCES admin_users(id),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS date_blocks_acc_period_idx
  ON date_blocks USING gist (accommodation_id, period);

DROP TRIGGER IF EXISTS date_blocks_set_updated_at ON date_blocks;
CREATE TRIGGER date_blocks_set_updated_at
  BEFORE UPDATE ON date_blocks
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();
