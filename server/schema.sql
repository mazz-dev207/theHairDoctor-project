CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY NOT NULL,
  token TEXT NOT NULL UNIQUE,
  service_id TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('confirmed', 'cancelled'))
) STRICT;

CREATE INDEX IF NOT EXISTS bookings_by_day ON bookings (date, time);
CREATE UNIQUE INDEX IF NOT EXISTS bookings_one_confirmed_at_a_time
  ON bookings (date, time) WHERE status = 'confirmed';

CREATE TABLE IF NOT EXISTS schedule_blocks (
  id INTEGER PRIMARY KEY,
  date TEXT NOT NULL,
  time TEXT,
  reason TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  reopened_at INTEGER
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS schedule_blocks_one_active_day
  ON schedule_blocks (date) WHERE time IS NULL AND reopened_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS schedule_blocks_one_active_hour
  ON schedule_blocks (date, time) WHERE time IS NOT NULL AND reopened_at IS NULL;

CREATE TABLE IF NOT EXISTS closure_contacts (
  block_id INTEGER NOT NULL REFERENCES schedule_blocks (id),
  booking_id TEXT NOT NULL REFERENCES bookings (id),
  service_id TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  message TEXT NOT NULL,
  notified INTEGER NOT NULL CHECK (notified IN (0, 1)),
  PRIMARY KEY (block_id, booking_id)
) STRICT;
