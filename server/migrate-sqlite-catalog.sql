CREATE TABLE services_next (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
  price INTEGER NOT NULL CHECK (price >= 0),
  duration_minutes INTEGER NOT NULL DEFAULT 60 CHECK (duration_minutes IN (45, 60)),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  display_order INTEGER NOT NULL DEFAULT 1000 CHECK (display_order >= 0)
) STRICT;

INSERT INTO services_next (id, name, price, duration_minutes, is_active)
SELECT id, name, price, duration_minutes, is_active FROM services;

DROP TABLE services;
ALTER TABLE services_next RENAME TO services;
