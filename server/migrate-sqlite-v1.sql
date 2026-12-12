INSERT INTO blocked_days (id, block_date, reason, created_at)
SELECT CAST(id AS TEXT), date, reason, strftime('%Y-%m-%dT%H:%M:%fZ', created_at / 1000.0, 'unixepoch')
FROM schedule_blocks_legacy_v1
WHERE time IS NULL AND reopened_at IS NULL;

INSERT INTO blocked_slots (id, block_date, start_time, reason, created_at)
SELECT CAST(id AS TEXT), date, time, reason, strftime('%Y-%m-%dT%H:%M:%fZ', created_at / 1000.0, 'unixepoch')
FROM schedule_blocks_legacy_v1
WHERE time IS NOT NULL AND reopened_at IS NULL;

WITH latest_contact AS (
  SELECT contacts.booking_id, contacts.message, contacts.notified,
    blocks.id AS block_id, blocks.time AS block_time, blocks.reopened_at,
    row_number() OVER (
      PARTITION BY contacts.booking_id
      ORDER BY (blocks.reopened_at IS NULL) DESC, blocks.created_at DESC, blocks.id DESC
    ) AS contact_number
  FROM closure_contacts_legacy_v1 AS contacts
  JOIN schedule_blocks_legacy_v1 AS blocks ON blocks.id = contacts.block_id
)
INSERT INTO bookings (
  id, token, service_id, booking_date, start_time, client_name, client_phone,
  notes, status, notified, notification_message, closed_by_day_id, closed_by_slot_id
)
SELECT booking.id, booking.token,
  CASE booking.service_id
    WHEN 'tuns' THEN 'srv-tuns'
    WHEN 'fade' THEN 'srv-fade'
    WHEN 'fade-spalare' THEN 'srv-fade-wash'
    ELSE booking.service_id
  END,
  booking.date, booking.time, booking.name, booking.phone, booking.notes, booking.status,
  COALESCE(contact.notified, 0), contact.message,
  CASE WHEN booking.status = 'cancelled' AND contact.reopened_at IS NULL AND contact.block_time IS NULL
    THEN CAST(contact.block_id AS TEXT) END,
  CASE WHEN booking.status = 'cancelled' AND contact.reopened_at IS NULL AND contact.block_time IS NOT NULL
    THEN CAST(contact.block_id AS TEXT) END
FROM bookings_legacy_v1 AS booking
LEFT JOIN latest_contact AS contact ON contact.booking_id = booking.id AND contact.contact_number = 1;
