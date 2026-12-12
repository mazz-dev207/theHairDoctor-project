export const BUSINESS_TIME_ZONE = "Europe/Bucharest";

const dateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: BUSINESS_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const offsetFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: BUSINESS_TIME_ZONE,
  timeZoneName: "shortOffset",
});

const calendarDate = (date) => new Date(`${date}T12:00:00Z`);

export function isDateKey(date) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(calendarDate(date).getTime()) &&
    calendarDate(date).toISOString().slice(0, 10) === date
  );
}

export function todayKey(now = Date.now()) {
  const parts = Object.fromEntries(
    dateKeyFormatter.formatToParts(now).map(({ type, value }) => [type, value]),
  );
  return `${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}`;
}

export function addDays(date, count) {
  const day = calendarDate(date);
  day.setUTCDate(day.getUTCDate() + count);
  return day.toISOString().slice(0, 10);
}

export function dayOfWeek(date) {
  return calendarDate(date).getUTCDay();
}

export function formatDate(
  date,
  options = { day: "numeric", month: "long", year: "numeric" },
) {
  return new Intl.DateTimeFormat("ro-RO", {
    ...options,
    timeZone: BUSINESS_TIME_ZONE,
  }).format(calendarDate(date));
}

function offsetAt(timestamp) {
  const label = offsetFormatter
    .formatToParts(timestamp)
    .find(({ type }) => type === "timeZoneName").value;
  const [, sign, hours, minutes = "0"] = label.match(
    /GMT([+-])(\d+)(?::(\d{2}))?/,
  ) ?? ["", "+", "0"];
  return (
    (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes)) * 60_000
  );
}

export function appointmentTimestamp(date, time) {
  const utc = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(utc)) return NaN;

  const estimate = utc - offsetAt(utc);
  return utc - offsetAt(estimate);
}
