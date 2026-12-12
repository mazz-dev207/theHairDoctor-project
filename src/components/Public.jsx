import { useEffect, useState } from "react";
import {
  ArrowDown,
  Check,
  Clock3,
  MessageCircle,
  Phone,
  Scissors,
} from "lucide-react";
import Calendar from "./Calendar.jsx";
import {
  CONTACT_PHONE,
  CONTACT_PHONE_LABEL,
  phoneLink,
  whatsappLink,
} from "../lib/brand.js";
import { formatDate, todayKey } from "../lib/dates.js";
import { SERVICES, getService } from "../lib/services.js";
import { apiService } from "../services/apiService.js";
import "../public.css";

const imageFolder = `${import.meta.env.BASE_URL}images/`;
const longDateOptions = {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
};
const serviceTestIds = {
  "srv-tuns": "service-tuns",
  "srv-fade": "service-fade",
  "srv-fade-wash": "service-fade-spalare",
};
const slotReasons = {
  booked: "Rezervată",
  past: "Oră trecută",
  closed: "Zi indisponibilă",
  blocked: "Indisponibilă",
};
const openingHours = [
  { days: "Luni – Vineri", hours: "13:00 – 20:00" },
  { days: "Sâmbătă – Duminică", hours: "09:00 – 20:00" },
];
const gallery = [
  {
    name: "Textured Crop",
    description: "Textură mată și breton scurt, definit.",
    alt: "Tunsoare Textured Crop, văzută din profil",
  },
  {
    name: "Skin Fade",
    description: "Tranziție fină, cu laterale rase la bază.",
    alt: "Tunsoare Skin Fade, văzută din spate",
  },
  {
    name: "Taper Fade",
    description: "Contur gradual și bucle cu volum.",
    alt: "Tunsoare Taper Fade pe păr creț, văzută din profil",
  },
  {
    name: "Tuns clasic",
    description: "Linie naturală, lucrată din foarfecă.",
    alt: "Tunsoare clasică, cu părul pieptănat într-o parte",
  },
];

function useAvailability(date, month, active) {
  const [result, setResult] = useState(null);
  const [request, setRequest] = useState(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!active) {
      setRequest(null);
      return undefined;
    }
    let controller;

    async function load() {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      setRequest({ date, month, pending: true, error: "" });
      try {
        const data = await apiService.getAvailability(date, month, {
          signal: current.signal,
        });
        if (current.signal.aborted) return;
        setResult({ date, month, data });
        setRequest({ date, month, pending: false, error: "" });
      } catch (issue) {
        if (current.signal.aborted || issue.name === "AbortError") return;
        setRequest({
          date,
          month,
          pending: false,
          error: issue.message || "Disponibilitatea nu a putut fi verificată.",
        });
      }
    }

    function refreshVisible() {
      if (document.visibilityState === "visible") void load();
    }

    void load();
    document.addEventListener("visibilitychange", refreshVisible);
    window.addEventListener("focus", refreshVisible);
    const timer = window.setInterval(refreshVisible, 30_000);
    return () => {
      controller?.abort();
      document.removeEventListener("visibilitychange", refreshVisible);
      window.removeEventListener("focus", refreshVisible);
      window.clearInterval(timer);
    };
  }, [active, date, month, revision]);

  const currentRequest =
    request?.date === date && request.month === month ? request : null;
  return {
    slots: result?.date === date ? result.data.slots : null,
    closedDays: result?.month === month ? result.data.closedDays : null,
    loading: !currentRequest || currentRequest.pending,
    error: currentRequest?.error || "",
    retry: () => setRevision((value) => value + 1),
  };
}

function Hero() {
  return (
    <section className="container public-hero" aria-labelledby="hero-title">
      <div className="public-hero-grid">
        <div className="public-hero-copy">
          <h1 id="hero-title">
            Tunsori precise. <br />
            Programare în 30 de secunde.
          </h1>
          <p>
            Alege serviciul, data și ora potrivită — simplu, rapid și fără să
            îți faci cont.
          </p>
          <div className="public-hero-actions">
            <a
              className="button button-primary"
              href="/#booking"
              data-testid="hero-booking"
            >
              Rezervă un loc <ArrowDown size={16} aria-hidden="true" />
            </a>
            <a
              className="button button-secondary"
              href="/#galerie"
              data-testid="hero-gallery"
            >
              Stiluri recente
            </a>
          </div>
        </div>
        <div className="public-hero-card">
          <img
            src={`${imageFolder}hero.webp`}
            alt="Scaun de frizerie într-un salon modern, luminat natural"
            width="800"
            height="600"
            fetchPriority="high"
          />
          <div className="public-hero-hours">
            <Clock3 size={16} aria-hidden="true" />
            <span>
              L–V <strong>13:00 – 20:00</strong>
            </span>
            <span>
              S–D <strong>09:00 – 20:00</strong>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

function StepTitle({ number, children, id }) {
  return (
    <h3 className="booking-step-title" id={id}>
      <span className="booking-step-number" aria-hidden="true">
        {number}
      </span>
      {children}
    </h3>
  );
}

function TimeSlots({
  date,
  slots,
  time,
  onSelectTime,
  closed,
  loading,
  error,
  retry,
  submitting,
}) {
  const hasAvailableSlots = slots?.some((slot) => slot.available);

  return (
    <div className="booking-slots" data-testid="booking-slots">
      <div>
        <div className="booking-slots-header">
          <p id="booking-slots-title" className="booking-slots-date">
            <time dateTime={date}>{formatDate(date, longDateOptions)}</time>
          </p>
          <span className="booking-duration">Durată 60 min</span>
        </div>
        {error && (
          <div className="booking-availability-feedback">
            <p
              className="booking-form-error"
              role="alert"
              data-testid="booking-availability-error"
            >
              {error}
            </p>
            <button
              type="button"
              className="button button-secondary"
              onClick={retry}
              data-testid="booking-availability-retry"
            >
              Încearcă din nou
            </button>
          </div>
        )}
        {!error && loading && !slots && (
          <p
            className="booking-slots-message"
            role="status"
            data-testid="booking-availability-loading"
          >
            Se verifică disponibilitatea…
          </p>
        )}
        {!error && closed && (
          <p className="booking-slots-message" role="status">
            Zi indisponibilă. Alege altă zi din calendar.
          </p>
        )}
        {!error && !closed && slots && (
          <div
            className="booking-slots-grid"
            role="group"
            aria-labelledby="booking-slots-title"
            aria-busy={loading}
          >
            {slots.map((slot) => (
              <button
                className="booking-slot"
                key={slot.time}
                type="button"
                aria-pressed={slot.time === time}
                data-availability={slot.available ? "available" : "unavailable"}
                disabled={!slot.available || loading || submitting}
                aria-label={
                  slot.reason
                    ? `${slot.time}, ${slotReasons[slot.reason]}`
                    : slot.time
                }
                title={slotReasons[slot.reason]}
                data-testid={`booking-slot-${slot.time}`}
                onClick={() => onSelectTime(slot.time)}
              >
                {slot.time}
              </button>
            ))}
          </div>
        )}
        {!error && !loading && !closed && !hasAvailableSlots && (
          <p className="booking-slots-message" role="status">
            Nu mai sunt ore disponibile. Alege altă zi.
          </p>
        )}
      </div>
      <p className="booking-slots-footnote">
        Orele indisponibile sunt afișate estompat.
      </p>
    </div>
  );
}

function BookingSummary({ service, date, time }) {
  return (
    <dl className="booking-summary" data-testid="booking-summary">
      <div>
        <dt>Serviciu</dt>
        <dd>{service.name}</dd>
      </div>
      <div>
        <dt>Data și ora</dt>
        <dd>
          {formatDate(date, { day: "numeric", month: "long", year: "numeric" })}{" "}
          · {time || "Alege o oră"}
        </dd>
      </div>
      <div className="booking-summary-total">
        <dt>Preț total</dt>
        <dd>
          {service.price} lei <span>({service.duration} min)</span>
        </dd>
      </div>
    </dl>
  );
}

function Booking({ now, onBooked, active }) {
  const today = todayKey(now);
  const [serviceId, setServiceId] = useState(SERVICES[0].id);
  const [selectedDate, setSelectedDate] = useState(null);
  const [viewedMonth, setViewedMonth] = useState(null);
  const [selection, setSelection] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const date = selectedDate && selectedDate > today ? selectedDate : today;
  const currentMonth = today.slice(0, 7);
  const month =
    viewedMonth && viewedMonth > currentMonth ? viewedMonth : currentMonth;
  const {
    slots,
    closedDays,
    loading,
    error: availabilityError,
    retry,
  } = useAvailability(date, month, active);
  const service = getService(serviceId);
  const closed =
    closedDays?.some((entry) => entry.date === date) ||
    slots?.some((slot) => slot.reason === "closed");
  const selectedSlot =
    selection?.date === date &&
    slots?.find((slot) => slot.time === selection.time && slot.available);
  const time = selectedSlot ? selectedSlot.time : "";
  const canSubmit = Boolean(
    time && !loading && !availabilityError && !submitting && active,
  );

  useEffect(() => {
    if (!slots) return;
    setSelection((current) => {
      if (
        current?.date !== date ||
        !current.time ||
        slots.some((slot) => slot.available && slot.time === current.time)
      ) {
        return current;
      }
      return { date, invalidated: true };
    });
  }, [date, slots]);

  function selectDate(nextDate) {
    if (nextDate === date) return;
    setSelectedDate(nextDate);
    setSelection(null);
    setError("");
  }

  async function submitBooking(event) {
    event.preventDefault();
    if (!canSubmit) return;

    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setSubmitting(true);
    setError("");
    try {
      const booking = await apiService.createBooking({
        ...values,
        serviceId,
        date,
        time,
      });
      form.reset();
      setSelection(null);
      onBooked(booking);
    } catch (bookingError) {
      setError(
        bookingError instanceof Error
          ? bookingError.message
          : "Programarea nu a putut fi confirmată. Încearcă din nou.",
      );
      if (bookingError.status === 409) {
        setSelection(null);
        retry();
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      id="booking"
      className="public-booking"
      aria-labelledby="booking-title"
      data-testid="booking-section"
    >
      <div className="narrow">
        <div className="public-section-heading booking-heading">
          <h2 id="booking-title">Programează-te în 3 pași simpli</h2>
          <p>
            Selectează serviciul, alege ziua și ora, apoi completează datele
            tale.
          </p>
        </div>
        <div className="booking-panel" data-testid="booking-flow">
          <div className="booking-step">
            <StepTitle number={1} id="booking-service-title">
              Alege serviciul
            </StepTitle>
            <div
              className="booking-services"
              role="radiogroup"
              aria-labelledby="booking-service-title"
            >
              {SERVICES.map((entry) => (
                <label key={entry.id} className="booking-service-option">
                  <input
                    type="radio"
                    name="booking-service"
                    value={entry.id}
                    checked={serviceId === entry.id}
                    onChange={() => {
                      setServiceId(entry.id);
                      setError("");
                    }}
                    data-testid={serviceTestIds[entry.id] ?? `service-${entry.id}`}
                  />
                  <span className="booking-service-card">
                    <span className="booking-service-check" aria-hidden="true">
                      <Check size={12} strokeWidth={3} />
                    </span>
                    <span className="booking-service-name">{entry.name}</span>
                    <span className="booking-service-price">
                      <strong>{entry.price} lei</strong>
                      <span>{entry.duration} min</span>
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          <div className="booking-step">
            <StepTitle number={2}>
              Alege data exactă și ora disponibilă
            </StepTitle>
            <div className="booking-schedule">
              <Calendar
                selectedDate={date}
                onSelectDate={selectDate}
                today={today}
                closedDays={closedDays}
                month={month}
                onMonthChange={setViewedMonth}
                loading={loading && !closedDays}
                disabled={!closedDays || submitting}
              />
              <TimeSlots
                date={date}
                slots={slots}
                time={time}
                closed={closed}
                loading={loading}
                error={availabilityError}
                retry={retry}
                submitting={submitting}
                onSelectTime={(nextTime) => {
                  setSelection({ date, time: nextTime });
                  setError("");
                }}
              />
            </div>
            {selection?.date === date && selection.invalidated && (
              <p className="booking-form-error" role="status">
                Ora selectată a devenit indisponibilă. Alege o altă oră.
              </p>
            )}
          </div>
          <form
            className="booking-step booking-form"
            onSubmit={submitBooking}
            aria-labelledby="booking-details-title"
            data-testid="booking-form"
          >
            <StepTitle number={3} id="booking-details-title">
              Datele tale <span className="booking-optional">(fără cont)</span>
            </StepTitle>
            <div className="booking-contact-fields">
              <label>
                <span>
                  Nume <span aria-hidden="true">*</span>
                </span>
                <input
                  name="name"
                  type="text"
                  placeholder="ex. Alexandru Popescu"
                  autoComplete="name"
                  required
                  maxLength={100}
                  data-testid="client-name"
                />
              </label>
              <label>
                <span>
                  Telefon <span aria-hidden="true">*</span>
                </span>
                <input
                  name="phone"
                  type="tel"
                  placeholder="ex. 0740 123 456"
                  autoComplete="tel"
                  required
                  maxLength={30}
                  data-testid="client-phone"
                />
              </label>
            </div>
            <label>
              <span>
                Mențiuni <span className="booking-optional">(opțional)</span>
              </span>
              <textarea
                name="notes"
                rows={2}
                placeholder="ex. Un fade mediu, cu lungimea păstrată sus"
                maxLength={500}
                data-testid="client-notes"
              />
            </label>
            <BookingSummary service={service} date={date} time={time} />
            {error && (
              <p
                className="booking-form-error"
                role="alert"
                data-testid="booking-error"
              >
                {error}
              </p>
            )}
            <button
              type="submit"
              className="button button-primary booking-submit"
              disabled={!canSubmit}
              data-testid="confirm-booking"
            >
              {submitting ? "Se confirmă…" : "Confirmă Programarea"}{" "}
              <Check size={16} aria-hidden="true" />
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}

function Gallery() {
  return (
    <section
      id="galerie"
      className="public-gallery"
      aria-labelledby="gallery-title"
      data-testid="gallery-section"
    >
      <div className="container">
        <div className="public-section-heading gallery-heading">
          <h2 id="gallery-title">Stiluri recente</h2>
        </div>
        <div className="public-gallery-grid">
          {gallery.map(({ name, description, alt }, index) => (
            <figure className="public-gallery-card" key={name}>
              <img
                src={`${imageFolder}gallery-${index + 1}.webp`}
                alt={alt}
                width="500"
                height="500"
                loading="lazy"
              />
              <figcaption>
                <strong>{name}</strong>
                <span>{description}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

function Footer({ now }) {
  return (
    <footer
      id="contact"
      className="public-footer"
      aria-label="Program și contact"
    >
      <div className="container">
        <div className="public-footer-grid">
          <div>
            <div className="public-footer-brand">
              <span aria-hidden="true">
                <Scissors size={15} strokeWidth={2} />
              </span>
              The HairDoctor
            </div>
            <p>Tunsori clasice și fade, cu programare online.</p>
          </div>
          <div>
            <h2>Contact</h2>
            <div className="public-footer-links">
              <a
                className="button button-secondary"
                href={phoneLink(CONTACT_PHONE)}
                aria-label={`Telefon ${CONTACT_PHONE_LABEL}`}
                data-testid="contact-phone"
              >
                <Phone size={14} aria-hidden="true" /> Telefon
              </a>
              <a
                className="button button-secondary"
                href={whatsappLink(CONTACT_PHONE)}
                target="_blank"
                rel="noreferrer"
                data-testid="contact-whatsapp"
              >
                <MessageCircle size={14} aria-hidden="true" /> WhatsApp
              </a>
            </div>
          </div>
          <div>
            <h2>Program de lucru</h2>
            <dl className="public-footer-hours">
              {openingHours.map(({ days, hours }) => (
                <div key={days}>
                  <dt>{days}</dt>
                  <dd>{hours}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
        <p className="public-footer-bottom">
          © {todayKey(now).slice(0, 4)} The HairDoctor
        </p>
      </div>
    </footer>
  );
}

export default function Public({ now, onBooked, active = true }) {
  return (
    <>
      <main id="main-content">
        <Hero />
        <Booking now={now} onBooked={onBooked} active={active} />
        <Gallery />
      </main>
      <Footer now={now} />
    </>
  );
}
