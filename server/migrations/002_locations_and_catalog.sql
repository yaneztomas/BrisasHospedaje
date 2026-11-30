CREATE TABLE IF NOT EXISTS locations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
  name            text NOT NULL,
  subtitle        text,
  address         text,
  distance_note   text,
  description     text,
  badge_text      text,
  cover_image_url text,
  sort_order      smallint NOT NULL DEFAULT 0,
  is_active       boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS locations_set_updated_at ON locations;
CREATE TRIGGER locations_set_updated_at
  BEFORE UPDATE ON locations
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS accommodations (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id          uuid NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
  slug                 text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
  type                 accommodation_type NOT NULL,
  name                 text NOT NULL,
  slogan               text,
  description          text,
  tag_text             text,
  badge_text           text,
  location_note        text,
  specs_title          text NOT NULL DEFAULT '¿Qué contempla esta cabaña?',
  specs                jsonb NOT NULL DEFAULT '[]'::jsonb,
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

CREATE INDEX IF NOT EXISTS accommodations_location_idx
  ON accommodations (location_id, sort_order);

DROP TRIGGER IF EXISTS accommodations_set_updated_at ON accommodations;
CREATE TRIGGER accommodations_set_updated_at
  BEFORE UPDATE ON accommodations
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS accommodation_images (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid NOT NULL REFERENCES accommodations(id) ON DELETE CASCADE,
  url              text NOT NULL,
  alt              text NOT NULL,
  caption          text,
  sort_order       smallint NOT NULL DEFAULT 0,
  is_cover         boolean NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS accommodation_images_one_cover
  ON accommodation_images (accommodation_id)
  WHERE is_cover;

CREATE INDEX IF NOT EXISTS accommodation_images_acc_idx
  ON accommodation_images (accommodation_id, sort_order);

CREATE TABLE IF NOT EXISTS seasonal_rates (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid NOT NULL REFERENCES accommodations(id) ON DELETE CASCADE,
  name             text NOT NULL,
  start_date       date NOT NULL,
  end_date         date NOT NULL,
  period           daterange GENERATED ALWAYS AS (daterange(start_date, end_date, '[]')) STORED,
  price_per_night  integer NOT NULL CHECK (price_per_night >= 0),
  min_nights       smallint CHECK (min_nights >= 1),
  is_active        boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date),
  CONSTRAINT seasonal_rates_no_overlap EXCLUDE USING gist (
    accommodation_id WITH =,
    period WITH &&
  ) WHERE (is_active)
);

DROP TRIGGER IF EXISTS seasonal_rates_set_updated_at ON seasonal_rates;
CREATE TRIGGER seasonal_rates_set_updated_at
  BEFORE UPDATE ON seasonal_rates
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS extras (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug         text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
  name         text NOT NULL,
  description  text,
  price        integer NOT NULL CHECK (price >= 0),
  pricing_unit extra_pricing_unit NOT NULL,
  max_quantity smallint NOT NULL DEFAULT 1 CHECK (max_quantity >= 1),
  image_url    text,
  is_active    boolean NOT NULL DEFAULT true,
  sort_order   smallint NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS extras_set_updated_at ON extras;
CREATE TRIGGER extras_set_updated_at
  BEFORE UPDATE ON extras
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();
