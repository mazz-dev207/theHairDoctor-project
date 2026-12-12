import { BRAND } from "./brand.js";
import { appointmentTimestamp } from "./dates.js";

function escapeText(value) {
  return String(value)
    .replaceAll("\\", "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,");
}

function utcStamp(value) {
  return new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, "");
}

function foldLine(line) {
  const encoder = new TextEncoder();
  const segments = [];
  let segment = "";
  let bytes = 0;
  for (const character of line) {
    const characterBytes = encoder.encode(character).length;
    if (bytes + characterBytes > 75) {
      segments.push(segment);
      segment = " ";
      bytes = 1;
    }
    segment += character;
    bytes += characterBytes;
  }
  segments.push(segment);
  return segments.join("\r\n");
}

export function downloadCalendarEvent(booking, service) {
  const start = appointmentTimestamp(booking.date, booking.time);
  const durationMs = service.duration * 60_000;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//The HairDoctor//Programari//RO",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${booking.id}@thehairdoctor.demo`,
    `DTSTAMP:${utcStamp(Date.now())}`,
    `DTSTART:${utcStamp(start)}`,
    `DTEND:${utcStamp(start + durationMs)}`,
    `SUMMARY:${escapeText(`${BRAND} – ${service.name}`)}`,
    `DESCRIPTION:${escapeText(`Programare pentru ${booking.name}. Preț: ${service.price} lei.`)}`,
    "STATUS:CONFIRMED",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ];
  const url = URL.createObjectURL(
    new Blob([lines.map(foldLine).join("\r\n")], {
      type: "text/calendar;charset=utf-8",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `the-hairdoctor-${booking.date}.ics`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
