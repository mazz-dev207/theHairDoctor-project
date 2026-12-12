import { ChevronLeft, ChevronRight } from "lucide-react";

const monthFormatter = new Intl.DateTimeFormat("ro-RO", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const dayFormatter = new Intl.DateTimeFormat("ro-RO", {
  dateStyle: "full",
  timeZone: "UTC",
});
const dayLabels = [
  ["L", "Luni"],
  ["M", "Marți"],
  ["M", "Miercuri"],
  ["J", "Joi"],
  ["V", "Vineri"],
  ["S", "Sâmbătă"],
  ["D", "Duminică"],
];

function shiftMonth(month, offset) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

export default function Calendar({
  selectedDate,
  onSelectDate,
  today,
  closedDays,
  month,
  onMonthChange,
  loading = false,
  disabled = false,
  testId = "booking-calendar",
}) {
  const currentMonth = today.slice(0, 7);
  const firstDay = new Date(`${month}-01T00:00:00Z`);
  const firstCell = (firstDay.getUTCDay() + 6) % 7;
  const nextMonth = new Date(firstDay);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  const dayCount = Math.round((nextMonth - firstDay) / 86_400_000);
  const closures = new Set((closedDays || []).map((entry) => entry.date));

  return (
    <div className="calendar" data-testid={testId}>
      <div className="calendar-header">
        <h3 aria-live="polite" data-testid="calendar-month">
          {monthFormatter.format(firstDay)}
        </h3>
        <div className="calendar-navigation">
          <button
            type="button"
            className="icon-button"
            aria-label="Luna anterioară"
            data-testid="calendar-prev"
            disabled={month === currentMonth}
            onClick={() => onMonthChange(shiftMonth(month, -1))}
          >
            <ChevronLeft size={17} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Luna următoare"
            data-testid="calendar-next"
            disabled={month === "9999-12"}
            onClick={() => onMonthChange(shiftMonth(month, 1))}
          >
            <ChevronRight size={17} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="calendar-weekdays">
        {dayLabels.map(([letter, name]) => (
          <abbr key={name} title={name}>
            {letter}
          </abbr>
        ))}
      </div>
      <div className="calendar-days" aria-busy={loading}>
        {Array.from({ length: firstCell }, (_, index) => (
          <span key={index} aria-hidden="true" />
        ))}
        {Array.from({ length: dayCount }, (_, index) => {
          const day = index + 1;
          const date = `${month}-${String(day).padStart(2, "0")}`;
          const closed = closures.has(date);
          const past = date < today;
          const selected = date === selectedDate && !closed && !past;
          const isToday = date === today;
          const dateLabel = dayFormatter.format(new Date(`${date}T00:00:00Z`));
          return (
            <button
              type="button"
              key={date}
              className={`calendar-day${closed ? " calendar-day-closed" : ""}`}
              data-testid={`calendar-day-${date}`}
              data-date={date}
              disabled={closed || past || disabled}
              aria-pressed={selected}
              aria-current={isToday ? "date" : undefined}
              aria-label={`${dateLabel}${closed ? ", indisponibilă" : ""}`}
              title={closed ? "Zi indisponibilă" : undefined}
              onClick={() => onSelectDate(date)}
            >
              {day}
              {isToday && (
                <span className="calendar-today-dot" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>
      <div className="calendar-legend">
        <span>
          <i className="calendar-today-dot" aria-hidden="true" /> Azi
        </span>
        <span>
          <i className="calendar-closed-mark" aria-hidden="true" />{" "}
          Indisponibilă
        </span>
      </div>
    </div>
  );
}
