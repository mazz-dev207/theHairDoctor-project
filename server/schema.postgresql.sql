CREATE TABLE IF NOT EXISTS services (
  id VARCHAR PRIMARY KEY,
  name VARCHAR(100) NOT NULL CHECK (length(trim(name)) > 0),
  price INTEGER NOT NULL CHECK (price >= 0),
  duration_minutes INTEGER NOT NULL DEFAULT 60
    CONSTRAINT services_duration_minutes_check CHECK (duration_minutes IN (45, 60)),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INTEGER NOT NULL DEFAULT 1000 CHECK (display_order >= 0)
);

DO $catalog_migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'services'::regclass AND attname = 'display_order' AND NOT attisdropped
  ) THEN
    ALTER TABLE services DROP CONSTRAINT IF EXISTS services_duration_minutes_check;
    ALTER TABLE services ADD CONSTRAINT services_duration_minutes_check
      CHECK (duration_minutes IN (45, 60));
    ALTER TABLE services ADD COLUMN display_order INTEGER NOT NULL DEFAULT 1000 CHECK (display_order >= 0);
  END IF;
END;
$catalog_migration$;

CREATE TABLE IF NOT EXISTS blocked_days (
  id VARCHAR PRIMARY KEY,
  block_date DATE NOT NULL UNIQUE CHECK (block_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
  reason VARCHAR(250),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS blocked_slots (
  id VARCHAR PRIMARY KEY,
  block_date DATE NOT NULL CHECK (block_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
  start_time VARCHAR(5) NOT NULL CHECK (
    start_time IN ('09:00', '10:00', '11:00', '12:00', '13:00', '14:00',
      '15:00', '16:00', '17:00', '18:00', '19:00')
    AND (start_time >= '13:00' OR EXTRACT(ISODOW FROM block_date) IN (6, 7))
  ),
  reason VARCHAR(250),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (block_date, start_time)
);

CREATE TABLE IF NOT EXISTS bookings (
  id VARCHAR PRIMARY KEY,
  token VARCHAR NOT NULL UNIQUE,
  service_id VARCHAR NOT NULL REFERENCES services (id),
  booking_date DATE NOT NULL CHECK (booking_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
  start_time VARCHAR(5) NOT NULL CHECK (
    start_time IN ('09:00', '10:00', '11:00', '12:00', '13:00', '14:00',
      '15:00', '16:00', '17:00', '18:00', '19:00')
    AND (start_time >= '13:00' OR EXTRACT(ISODOW FROM booking_date) IN (6, 7))
  ),
  client_name VARCHAR(100) NOT NULL CHECK (length(trim(client_name)) > 0),
  client_phone VARCHAR(30) NOT NULL CHECK (length(trim(client_phone)) > 0),
  notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 500),
  status VARCHAR NOT NULL CHECK (status IN ('confirmed', 'cancelled')),
  notified BOOLEAN NOT NULL DEFAULT FALSE,
  notification_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closed_by_day_id VARCHAR REFERENCES blocked_days (id) ON DELETE SET NULL,
  closed_by_slot_id VARCHAR REFERENCES blocked_slots (id) ON DELETE SET NULL,
  CHECK (closed_by_day_id IS NULL OR closed_by_slot_id IS NULL),
  CHECK (status = 'cancelled' OR (closed_by_day_id IS NULL AND closed_by_slot_id IS NULL))
);

CREATE INDEX IF NOT EXISTS idx_bookings_by_day ON bookings (booking_date, start_time);
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_slot
  ON bookings (booking_date, start_time) WHERE status = 'confirmed';
CREATE INDEX IF NOT EXISTS idx_bookings_closed_by_day ON bookings (closed_by_day_id);
CREATE INDEX IF NOT EXISTS idx_bookings_closed_by_slot ON bookings (closed_by_slot_id);

INSERT INTO services (id, name, price, duration_minutes, is_active, display_order) VALUES
  ('srv-tuns', 'Tuns', 30, 60, FALSE, 1000),
  ('srv-fade', 'Tuns Fade', 40, 60, FALSE, 1000),
  ('srv-fade-wash', 'Tuns Fade + Spălare', 50, 60, FALSE, 1000),
  ('srv-tuns-45', 'Tuns', 40, 45, TRUE, 10),
  ('srv-tuns-model', 'Tuns + model', 40, 60, TRUE, 20),
  ('srv-tuns-barba', 'Tuns + barbă', 50, 60, TRUE, 30),
  ('srv-tuns-barba-model', 'Tuns + barbă + model', 50, 60, TRUE, 40)
ON CONFLICT (id) DO NOTHING;

UPDATE services SET is_active = FALSE
WHERE id IN ('srv-tuns', 'srv-fade', 'srv-fade-wash') AND is_active = TRUE;
