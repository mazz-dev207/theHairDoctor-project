import { useEffect, useState } from "react";
import { ArrowDown, Check, MessageCircle, Phone } from "lucide-react";
import Calendar from "./Calendar.jsx";
import InstallApp from "./InstallApp.jsx";
import {
  CONTACT_PHONE,
  CONTACT_PHONE_LABEL,
  phoneLink,
  whatsappLink,
} from "../lib/brand.js";
import { formatDate, todayKey } from "../lib/dates.js";
import { SERVICES, getService } from "../lib/services.js";
import { apiService } from "../services/apiService.js";
import photos from "virtual:hairdoctor-photos";
import "../public.css";

// Match the photo frames, container padding, and column gaps in public.css and style.css.
const heroSizes =
  "(min-width: 1024px) 330px, (min-width: 768px) calc(36.27vw - 42px), (min-width: 640px) calc(94.6vw - 50px), calc(100vw - 66px)";
const gallerySizes =
  "(min-width: 1024px) 230px, (min-width: 768px) calc(25vw - 26px), (min-width: 640px) calc(50vw - 32px), calc(50vw - 24px)";
const longDateOptions = {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
};
const serviceTestIds = {
  "srv-tuns-45": "service-tuns",
  "srv-tuns-model": "service-tuns-model",
  "srv-tuns-barba": "service-tuns-barba",
  "srv-tuns-barba-model": "service-tuns-barba-model",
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
const galleryImages = [
  "gallery-1.webp",
  "gallery-2.webp",
  "gallery-3.webp",
  "gallery-4.webp",
  "gallery-5.webp",
  "gallery-6.webp",
  "gallery-7.webp",
  "gallery-8.webp",
];

function hideMissingImage(event) {
  event.currentTarget.hidden = true;
}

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
      if (!navigator.onLine) {
        controller?.abort();
        controller = undefined;
        setResult(null);
        setRequest({
          date,
          month,
          pending: false,
          error: "Ești offline. Orele se vor actualiza când revine conexiunea.",
        });
        return;
      }
      if (controller) return;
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
      } finally {
        if (controller === current) controller = undefined;
      }
    }

    function refreshVisible() {
      if (document.visibilityState === "visible") void load();
    }

    void load();
    document.addEventListener("visibilitychange", refreshVisible);
    window.addEventListener("focus", refreshVisible);
    window.addEventListener("offline", load);
    window.addEventListener("online", load);
    const timer = window.setInterval(refreshVisible, 30_000);
    return () => {
      controller?.abort();
      document.removeEventListener("visibilitychange", refreshVisible);
      window.removeEventListener("focus", refreshVisible);
      window.removeEventListener("offline", load);
      window.removeEventListener("online", load);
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
            Good hair. <br />
            Doctor's orders.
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
          <InstallApp />
        </div>
        <div className="public-hero-card">
          <div className="public-hero-photo">
            <Photo
              filename="hero.webp"
              sizes={heroSizes}
              alt="Frizeria The HairDoctor"
              width="800"
              height="600"
              loading="eager"
              fetchPriority="high"
            />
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
  duration,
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
          <span className="booking-duration" data-testid="booking-duration">
            Durată {duration} min
          </span>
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
                    data-testid={
                      serviceTestIds[entry.id] ?? `service-${entry.id}`
                    }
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
                duration={service.duration}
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

function Photo({ filename, sizes, ...attributes }) {
  const photo = photos[filename];
  if (!photo) return null;

  return (
    <img
      {...attributes}
      sizes={photo.srcSet ? sizes : undefined}
      srcSet={photo.srcSet}
      src={photo.src}
      onError={hideMissingImage}
    />
  );
}

const galleryFiles = [
  ...new Set([
    ...galleryImages,
    ...Object.keys(photos).filter((filename) =>
      filename.startsWith("gallery-"),
    ),
  ]),
];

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
          {galleryFiles.map((filename) => (
            <div className="public-gallery-card" key={filename}>
              <Photo
                filename={filename}
                sizes={gallerySizes}
                alt=""
                width="500"
                height="500"
                loading="lazy"
                decoding="async"
              />
            </div>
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
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 120 120"
                width="40"
                height="40"
                fill="none"
              >
                <defs>
                  <clipPath id="pole-clip">
                    <rect x="46" y="28" width="28" height="64" rx="2" />
                  </clipPath>
                </defs>

                <path
                  d="M74 88 C92 88, 98 76, 98 66"
                  stroke="#111B21"
                  stroke-width="4"
                  stroke-linecap="round"
                />
                <circle
                  cx="98"
                  cy="63"
                  r="6"
                  fill="#9AAAB5"
                  stroke="#111B21"
                  stroke-width="3"
                />
                <circle cx="98" cy="63" r="2.5" fill="#DCE4E8" />

                <g
                  stroke="#111B21"
                  stroke-width="3"
                  stroke-linejoin="round"
                  stroke-linecap="round"
                >
                  <path
                    d="M45 64 L20 26 C18 23, 22 21, 25 25 L46 56 Z"
                    fill="#B8C4CC"
                  />
                  <path
                    d="M45 56 L33 21 C32 18, 36 18, 37 22 L46 52 Z"
                    fill="#9AAAB5"
                  />

                  <path
                    d="M35 55 L24 72 C20 78, 22 86, 28 86 C34 86, 36 78, 32 72 L39 60"
                    fill="none"
                    stroke-width="3.5"
                  />
                  <circle
                    cx="27"
                    cy="79"
                    r="5.5"
                    fill="none"
                    stroke="#9AAAB5"
                    stroke-width="2.5"
                  />
                  <path d="M39 58 L46 69" stroke-width="3.5" />
                  <circle
                    cx="35"
                    cy="54"
                    r="1.5"
                    fill="#FFFFFF"
                    stroke="none"
                  />
                </g>

                <g transform="rotate(24 85 55)">
                  <rect
                    x="75"
                    y="18"
                    width="20"
                    height="6"
                    rx="1"
                    fill="#DCE4E8"
                    stroke="#111B21"
                    stroke-width="2.5"
                  />
                  <path
                    d="M78 18 V22 M82 18 V22 M86 18 V22 M90 18 V22 M93 18 V22"
                    stroke="#111B21"
                    stroke-width="1.5"
                  />

                  <rect
                    x="73"
                    y="23"
                    width="24"
                    height="54"
                    rx="8"
                    fill="#46555E"
                    stroke="#111B21"
                    stroke-width="3"
                  />
                  <rect
                    x="77"
                    y="28"
                    width="16"
                    height="42"
                    rx="5"
                    fill="#5D6F7A"
                  />

                  <ellipse
                    cx="85"
                    cy="56"
                    rx="3"
                    ry="5"
                    fill="#2A343A"
                    stroke="#111B21"
                    stroke-width="2"
                  />
                </g>

                <g>
                  <rect
                    x="46"
                    y="28"
                    width="28"
                    height="64"
                    fill="#FFFFFF"
                    stroke="#111B21"
                    stroke-width="3.5"
                  />

                  <g clip-path="url(#pole-clip)">
                    <path d="M38 42 L82 22 L82 34 L38 54 Z" fill="#1D70B8" />
                    <path d="M38 62 L82 42 L82 54 L38 74 Z" fill="#E32626" />
                    <path d="M38 82 L82 62 L82 74 L38 94 Z" fill="#1D70B8" />
                    <path d="M38 102 L82 82 L82 94 L38 114 Z" fill="#E32626" />

                    <rect
                      x="66"
                      y="28"
                      width="8"
                      height="64"
                      fill="#000000"
                      fill-opacity="0.18"
                    />
                  </g>

                  <rect
                    x="46"
                    y="28"
                    width="28"
                    height="64"
                    stroke="#111B21"
                    stroke-width="3.5"
                  />

                  <path
                    d="M46 60 H52 L55 52 L59 69 L63 45 L67 66 L70 60 H74"
                    stroke="#FFFFFF"
                    stroke-width="5.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                  <path
                    d="M46 60 H52 L55 52 L59 69 L63 45 L67 66 L70 60 H74"
                    stroke="#111B21"
                    stroke-width="2.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />

                  <path
                    d="M46 24 C46 13, 74 13, 74 24 Z"
                    fill="#9AAAB5"
                    stroke="#111B21"
                    stroke-width="3.5"
                  />
                  <path
                    d="M51 20 C52 16, 58 15, 61 16"
                    stroke="#FFFFFF"
                    stroke-width="2"
                    stroke-linecap="round"
                  />
                  <rect
                    x="43"
                    y="23"
                    width="34"
                    height="6"
                    rx="3"
                    fill="#B8C4CC"
                    stroke="#111B21"
                    stroke-width="3"
                  />

                  <rect
                    x="43"
                    y="90"
                    width="34"
                    height="7"
                    rx="3.5"
                    fill="#9AAAB5"
                    stroke="#111B21"
                    stroke-width="3"
                  />
                </g>
              </svg>
              The HairDoctor
            </div>
            <p>Tratamentul perfect pentru tunsoarea ta.</p>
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
