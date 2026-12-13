CREATE TABLE IF NOT EXISTS services (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
  price INTEGER NOT NULL CHECK (price >= 0),
  duration_minutes INTEGER NOT NULL DEFAULT 60 CHECK (duration_minutes IN (45, 60)),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  display_order INTEGER NOT NULL DEFAULT 1000 CHECK (display_order >= 0)
) STRICT;

CREATE TABLE IF NOT EXISTS blocked_days (
  id TEXT PRIMARY KEY NOT NULL,
  block_date TEXT NOT NULL UNIQUE CHECK (
    length(block_date) = 10 AND block_date >= '0001-01-01' AND date(block_date) IS block_date
  ),
  reason TEXT CHECK (length(reason) <= 250),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE TABLE IF NOT EXISTS blocked_slots (
  id TEXT PRIMARY KEY NOT NULL,
  block_date TEXT NOT NULL CHECK (
    length(block_date) = 10 AND block_date >= '0001-01-01' AND date(block_date) IS block_date
  ),
  start_time TEXT NOT NULL CHECK (
    start_time IN ('09:00', '10:00', '11:00', '12:00', '13:00', '14:00',
      '15:00', '16:00', '17:00', '18:00', '19:00')
    AND (start_time >= '13:00' OR strftime('%w', block_date) IN ('0', '6'))
  ),
  reason TEXT CHECK (length(reason) <= 250),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (block_date, start_time)
) STRICT;

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY NOT NULL,
  token TEXT NOT NULL UNIQUE,
  service_id TEXT NOT NULL REFERENCES services (id),
  booking_date TEXT NOT NULL CHECK (
    length(booking_date) = 10 AND booking_date >= '0001-01-01' AND date(booking_date) IS booking_date
  ),
  start_time TEXT NOT NULL CHECK (
    start_time IN ('09:00', '10:00', '11:00', '12:00', '13:00', '14:00',
      '15:00', '16:00', '17:00', '18:00', '19:00')
    AND (start_time >= '13:00' OR strftime('%w', booking_date) IN ('0', '6'))
  ),
  client_name TEXT NOT NULL CHECK (length(trim(client_name)) BETWEEN 1 AND 100),
  client_phone TEXT NOT NULL CHECK (length(trim(client_phone)) BETWEEN 1 AND 30),
  notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 500),
  status TEXT NOT NULL CHECK (status IN ('confirmed', 'cancelled')),
  notified INTEGER NOT NULL DEFAULT 0 CHECK (notified IN (0, 1)),
  notification_message TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  closed_by_day_id TEXT REFERENCES blocked_days (id) ON DELETE SET NULL,
  closed_by_slot_id TEXT REFERENCES blocked_slots (id) ON DELETE SET NULL,
  CHECK (closed_by_day_id IS NULL OR closed_by_slot_id IS NULL),
  CHECK (status = 'cancelled' OR (closed_by_day_id IS NULL AND closed_by_slot_id IS NULL))
) STRICT;

CREATE INDEX IF NOT EXISTS idx_bookings_by_day ON bookings (booking_date, start_time);
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_slot
  ON bookings (booking_date, start_time) WHERE status = 'confirmed';
CREATE INDEX IF NOT EXISTS idx_bookings_closed_by_day ON bookings (closed_by_day_id);
CREATE INDEX IF NOT EXISTS idx_bookings_closed_by_slot ON bookings (closed_by_slot_id);

INSERT INTO services (id, name, price, duration_minutes, is_active, display_order) VALUES
  ('srv-tuns', 'Tuns', 30, 60, 0, 1000),
  ('srv-fade', 'Tuns Fade', 40, 60, 0, 1000),
  ('srv-fade-wash', 'Tuns Fade + Spălare', 50, 60, 0, 1000),
  ('srv-tuns-45', 'Tuns', 40, 45, 1, 10),
  ('srv-tuns-model', 'Tuns + model', 40, 60, 1, 20),
  ('srv-tuns-barba', 'Tuns + barbă', 50, 60, 1, 30),
  ('srv-tuns-barba-model', 'Tuns + barbă + model', 50, 60, 1, 40)
ON CONFLICT (id) DO NOTHING;

UPDATE services SET is_active = 0
WHERE id IN ('srv-tuns', 'srv-fade', 'srv-fade-wash') AND is_active = 1;
