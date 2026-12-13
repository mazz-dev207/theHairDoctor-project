import { useCallback, useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  CalendarX,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  MessageCircle,
  Minus,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  TriangleAlert,
  X,
} from "lucide-react";
import { phoneLink, whatsappLink } from "../lib/brand.js";
import { copyText } from "../lib/clipboard.js";
import { addDays, formatDate, isDateKey, todayKey } from "../lib/dates.js";
import { getService, SERVICES } from "../lib/services.js";
import { apiService } from "../services/apiService.js";
import "../admin.css";

const tabs = [
  { id: "agenda", label: "Agenda", icon: CalendarDays },
  { id: "closures", label: "Anulare zile", icon: CalendarX },
];

const shortDate = (date) =>
  formatDate(date, { day: "numeric", month: "short" });
const fullDate = (date) =>
  formatDate(date, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const getAgenda = (date, options) => apiService.getAgenda(date, options);
const getClosures = (_key, options) => apiService.getClosures(options);
const getClosureImpact = (datesKey, options) =>
  apiService.previewClosures(datesKey.split(","), options);
const emptyAgenda = {
  bookings: [],
  closedDays: [],
  blockedSlots: [],
  slots: [],
};

function useAdminRead(key, read, enabled = true) {
  const [entry, setEntry] = useState({
    key: null,
    data: null,
    error: "",
    loading: false,
  });
  const request = useRef(null);
  const input = useRef({ key, enabled });
  input.current = { key, enabled };

  const reload = useCallback(async () => {
    if (!enabled || !key || input.current.key !== key || !input.current.enabled)
      return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const isCurrent = () =>
      !controller.signal.aborted &&
      input.current.key === key &&
      input.current.enabled;
    setEntry((current) => ({
      key,
      data: current.key === key ? current.data : null,
      error: "",
      loading: true,
    }));
    try {
      const data = await read(key, { signal: controller.signal });
      if (isCurrent()) setEntry({ key, data, error: "", loading: false });
    } catch (issue) {
      if (isCurrent()) {
        setEntry((current) => ({
          ...current,
          error: issue.message,
          loading: false,
        }));
      }
    }
  }, [enabled, key, read]);

  useEffect(() => {
    if (!enabled || !key) return;
    void reload();
    window.addEventListener("focus", reload);
    window.addEventListener("online", reload);
    const interval = window.setInterval(reload, 15_000);
    return () => {
      request.current?.abort();
      window.removeEventListener("focus", reload);
      window.removeEventListener("online", reload);
      window.clearInterval(interval);
    };
  }, [enabled, key, reload]);

  const current = entry.key === key ? entry : null;
  return {
    data: current?.data ?? null,
    error: current?.error ?? "",
    loading: enabled && Boolean(key) && (!current || current.loading),
    reload,
  };
}

function ReadError({ message, onRetry }) {
  return (
    <div
      className="admin-feedback admin-feedback-error admin-read-error"
      role="alert"
    >
      <TriangleAlert size={16} />
      <span>{message}</span>
      <button
        type="button"
        className="button button-secondary"
        onClick={onRetry}
        data-testid="admin-retry"
      >
        Încearcă din nou
      </button>
    </div>
  );
}

function Dialog({ title, children, onClose, busy, testId, className = "" }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    dialog.querySelector("[data-dialog-focus]")?.focus();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      className={`admin-dialog ${className}`}
      ref={dialogRef}
      aria-labelledby="admin-dialog-title"
      data-testid={testId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div className="admin-dialog-card">
        <header className="admin-dialog-header">
          <h2 id="admin-dialog-title">{title}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Închide"
            onClick={onClose}
            disabled={busy}
            data-testid="admin-dialog-close"
          >
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

function ActionDialog({ action, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await action.run();
      onClose();
    } catch (issue) {
      setError(issue.message);
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={action.title}
      onClose={onClose}
      busy={busy}
      testId="admin-action-dialog"
    >
      <form className="admin-dialog-body" onSubmit={submit}>
        <p className="admin-action-description">{action.description}</p>
        {error && (
          <p className="admin-error" role="alert">
            {error}
          </p>
        )}
        <div className="admin-dialog-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={onClose}
            disabled={busy}
            data-testid="admin-action-dismiss"
            data-dialog-focus
          >
            Înapoi
          </button>
          <button
            type="submit"
            className={`button ${action.danger ? "admin-danger-primary" : "button-primary"}`}
            data-testid="admin-confirm-action"
            disabled={busy}
          >
            {action.label}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function BookingDialog({ booking, date, now, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({
    name: booking?.name ?? "",
    phone: booking?.phone ?? "",
    date: booking?.date ?? (date < todayKey(now) ? todayKey(now) : date),
    time: booking?.time ?? "",
    serviceId: booking?.serviceId ?? SERVICES[0].id,
    notes: booking?.notes ?? "",
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const agenda = useAdminRead(form.date, getAgenda);
  const previousService = booking && !getService(booking.serviceId)
    ? booking.service
    : null;
  const dateIsClosed = agenda.data?.closedDays.some(
    (day) => day.date === form.date,
  );
  const times = (agenda.data?.slots ?? [])
    .filter((slot) => slot.available)
    .map((slot) => slot.time);

  if (
    agenda.data &&
    !dateIsClosed &&
    booking?.date === form.date &&
    !times.includes(booking.time)
  ) {
    times.push(booking.time);
    times.sort();
  }

  const selectedTime = times.includes(form.time) ? form.time : "";

  function change(field, value) {
    setError("");
    setForm((current) => ({
      ...current,
      [field]: value,
      ...(field === "date" ? { time: "" } : {}),
    }));
  }

  async function submit(event) {
    event.preventDefault();
    if (!selectedTime) return;

    setBusy(true);
    try {
      if (booking) {
        const { date: newDate, serviceId, notes } = form;
        await apiService.updateBooking(booking.id, {
          date: newDate,
          time: selectedTime,
          ...(serviceId !== booking.serviceId ? { serviceId } : {}),
          notes,
        });
      } else {
        await apiService.createAdminBooking({ ...form, time: selectedTime });
      }
      onSaved(form.date, Boolean(booking));
    } catch (issue) {
      setError(issue.message);
      if (issue.status === 409) {
        setForm((current) => ({ ...current, time: "" }));
        void agenda.reload();
      }
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={booking ? "Modifică programarea" : "Programare nouă"}
      onClose={onClose}
      busy={busy}
      testId="admin-booking-dialog"
    >
      <form className="admin-dialog-body" onSubmit={submit}>
        {booking ? (
          <p className="admin-dialog-client">
            <strong>{booking.name}</strong> <span>{booking.phone}</span>
          </p>
        ) : (
          <div className="admin-form-row">
            <label>
              Nume
              <input
                required
                data-dialog-focus
                autoComplete="name"
                maxLength={100}
                value={form.name}
                onChange={(event) => change("name", event.target.value)}
                data-testid="admin-booking-name"
              />
            </label>
            <label>
              Telefon
              <input
                required
                type="tel"
                autoComplete="tel"
                maxLength={30}
                value={form.phone}
                onChange={(event) => change("phone", event.target.value)}
                data-testid="admin-booking-phone"
              />
            </label>
          </div>
        )}
        <div className="admin-form-row">
          <label>
            Data
            <input
              required
              type="date"
              data-dialog-focus={booking ? "" : undefined}
              min={booking?.date < todayKey(now) ? booking.date : todayKey(now)}
              value={form.date}
              onChange={(event) => change("date", event.target.value)}
              data-testid="admin-booking-date"
            />
          </label>
          <label>
            Ora disponibilă
            <select
              required
              value={selectedTime}
              onChange={(event) => change("time", event.target.value)}
              disabled={!times.length}
              data-testid="admin-booking-time"
            >
              <option value="">
                {times.length
                  ? "Alege ora"
                  : agenda.loading
                    ? "Se încarcă orele…"
                    : "Nicio oră disponibilă"}
              </option>
              {times.map((time) => (
                <option key={time} value={time}>
                  {time}
                </option>
              ))}
            </select>
          </label>
        </div>
        {dateIsClosed && (
          <p className="admin-error">Ziua selectată este indisponibilă.</p>
        )}
        {agenda.error && (
          <ReadError message={agenda.error} onRetry={agenda.reload} />
        )}
        <label>
          Serviciu
          <select
            value={form.serviceId}
            onChange={(event) => change("serviceId", event.target.value)}
            data-testid="admin-booking-service"
          >
            {previousService && (
              <option value={booking.serviceId}>
                {previousService.name} · Serviciu inițial
              </option>
            )}
            {SERVICES.map((service) => (
              <option key={service.id} value={service.id}>
                {service.name} · {service.price} lei · {service.duration} min
              </option>
            ))}
          </select>
        </label>
        <label>
          Mențiuni <span className="admin-optional">(opțional)</span>
          <textarea
            rows={3}
            maxLength={500}
            value={form.notes}
            onChange={(event) => change("notes", event.target.value)}
            data-testid="admin-booking-notes"
          />
        </label>
        {error && (
          <p className="admin-error" role="alert">
            {error}
          </p>
        )}
        <div className="admin-dialog-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={onClose}
            disabled={busy}
            data-testid="admin-booking-dismiss"
          >
            Renunță
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={busy || !selectedTime}
            data-testid="admin-save-booking"
          >
            {booking ? "Salvează modificările" : "Adaugă programarea"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function BookingRow({ booking, onEdit, onCancel }) {
  const service = booking.service ?? getService(booking.serviceId);
  const cancelled = booking.status === "cancelled";
  const nextHour = String(Number(booking.time.slice(0, 2)) + 1).padStart(
    2,
    "0",
  );
  const range = `${booking.time} – ${nextHour}:00`;

  return (
    <article
      className={`admin-booking-row${cancelled ? " admin-booking-cancelled" : ""}`}
      data-testid="admin-booking-row"
    >
      <div className="admin-booking-info">
        <div className="admin-booking-title">
          <time className="admin-time" dateTime={booking.time}>
            {range}
          </time>
          <h3>{booking.name}</h3>
          <span className="admin-booking-phone">{booking.phone}</span>
        </div>
        <div className="admin-booking-tags">
          <span className="admin-service-chip">
            {service?.name} · {service?.price} lei
          </span>
          <span
            className={
              cancelled ? "admin-status admin-status-cancelled" : "admin-status"
            }
          >
            {cancelled ? "Anulată" : "Confirmată"}
          </span>
        </div>
        {booking.notes && (
          <p className="admin-booking-notes">{booking.notes}</p>
        )}
      </div>
      <div className="admin-row-actions">
        <a
          className="button button-secondary admin-row-button"
          href={phoneLink(booking.phone)}
          aria-label={`Apelează ${booking.name}`}
          title="Apel"
          data-testid="admin-booking-call"
        >
          <Phone size={15} />
        </a>
        <a
          className="button button-secondary admin-row-button"
          href={whatsappLink(booking.phone)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`WhatsApp pentru ${booking.name}`}
          title="WhatsApp"
          data-testid="admin-booking-whatsapp"
        >
          <MessageCircle size={15} />
        </a>
        <a
          className="button button-secondary admin-row-button"
          href={`/programare/${encodeURIComponent(booking.token)}`}
          aria-label={`Deschide linkul clientului pentru ${booking.name}`}
          title="Deschide linkul clientului"
          data-testid="admin-manage-link"
        >
          <ExternalLink size={15} />
        </a>
        {!cancelled && (
          <>
            <button
              type="button"
              className="button button-secondary admin-row-button"
              onClick={() => onEdit(booking)}
              data-testid="admin-edit-booking"
            >
              <Pencil size={14} /> Modifică
            </button>
            <button
              type="button"
              className="button button-secondary admin-row-button admin-danger"
              onClick={() => onCancel(booking)}
              data-testid="admin-cancel-booking"
            >
              Anulează
            </button>
          </>
        )}
      </div>
    </article>
  );
}

function Agenda({
  date,
  setDate,
  today,
  resource,
  onNew,
  onRelease,
  releasing,
  onEdit,
  onCancel,
  onShowClosures,
}) {
  const agenda = resource.data ?? emptyAgenda;
  const bookings = [...agenda.bookings].sort(
    (a, b) =>
      a.time.localeCompare(b.time) || a.name.localeCompare(b.name, "ro"),
  );
  const active = bookings.filter((booking) => booking.status === "confirmed");
  const activeCount = agenda.activeCount ?? active.length;
  const occupiedHours = agenda.occupiedHours ?? active.length;
  const revenue =
    agenda.estimatedRevenue ??
    active.reduce(
      (sum, booking) =>
        sum + (booking.service?.price ?? getService(booking.serviceId)?.price ?? 0),
      0,
    );
  const closedDay = agenda.closedDays.find((day) => day.date === date);

  return (
    <section className="admin-agenda">
      <div className="admin-card admin-agenda-top">
        <div className="admin-agenda-controls">
          <div className="admin-date-controls">
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setDate(addDays(date, -1))}
              aria-label="Ziua anterioară"
              data-testid="admin-prev-day"
            >
              <ChevronLeft size={16} />
              <span>Ziua anterioară</span>
            </button>
            <input
              className="admin-date-input"
              type="date"
              value={date}
              aria-label="Data agendei"
              data-testid="admin-date-picker"
              onChange={(event) => {
                if (isDateKey(event.target.value)) setDate(event.target.value);
              }}
            />
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setDate(today)}
              data-testid="admin-today"
            >
              Azi
            </button>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setDate(addDays(date, 1))}
              aria-label="Ziua următoare"
              data-testid="admin-next-day"
            >
              <span>Ziua următoare</span>
              <ChevronRight size={16} />
            </button>
          </div>
          <div className="admin-agenda-actions">
            <button
              type="button"
              className="button button-primary"
              onClick={onNew}
              data-testid="admin-new-booking"
            >
              <Plus size={16} /> Programare Nouă
            </button>
            <button
              type="button"
              className="button button-primary"
              disabled={releasing || date < today || Boolean(closedDay)}
              onClick={() => onRelease(date)}
              data-testid="admin-release-day"
            >
              <Minus size={16} /> Eliberează Ziua
            </button>
          </div>
        </div>
        <div className="admin-agenda-summary">
          <div>
            <span className="admin-label">Agenda selectată</span>
            <h2>{fullDate(date)}</h2>
          </div>
          <dl className="admin-metrics">
            <div>
              <dt>Programări active</dt>
              <dd>{resource.data ? activeCount : "—"}</dd>
            </div>
            <div>
              <dt>Ore ocupate</dt>
              <dd>{resource.data ? `${occupiedHours} ore` : "—"}</dd>
            </div>
            <div>
              <dt>Venit estimat</dt>
              <dd className="admin-revenue">
                {resource.data ? `${revenue} lei` : "—"}
              </dd>
            </div>
          </dl>
        </div>
      </div>
      {closedDay && (
        <div className="admin-closed-notice" role="status">
          <CalendarX size={18} />
          <div>
            <strong>Zi indisponibilă</strong>
            {closedDay.reason && <p>{closedDay.reason}</p>}
          </div>
          <button
            type="button"
            className="button button-secondary"
            onClick={onShowClosures}
            data-testid="admin-show-closure"
          >
            Vezi anularea
          </button>
        </div>
      )}
      <div className="admin-timeline">
        <h2 className="admin-label">Cronologia programărilor</h2>
        {resource.error && (
          <ReadError message={resource.error} onRetry={resource.reload} />
        )}
        {resource.loading && !resource.data && (
          <p className="admin-loading" role="status">
            Se încarcă agenda…
          </p>
        )}
        {bookings.length
          ? bookings.map((booking) => (
              <BookingRow
                key={booking.id}
                booking={booking}
                onEdit={onEdit}
                onCancel={onCancel}
              />
            ))
          : resource.data && (
              <div className="admin-card admin-empty">
                <CalendarDays size={23} />
                <strong>Nicio programare în această zi</strong>
              </div>
            )}
      </div>
    </section>
  );
}

function ContactDetails({ client }) {
  return (
    <div className="admin-affected-title">
      <span className="admin-time">{client.time}</span>
      <strong>{client.name}</strong>
      <span>{client.serviceName ?? getService(client.serviceId)?.name}</span>
      <a href={phoneLink(client.phone)} data-testid="admin-contact-phone">
        {client.phone}
      </a>
      {client.notified && (
        <span className="admin-status">
          <Check size={12} /> Notificat
        </span>
      )}
    </div>
  );
}

function AffectedClient({ client, day, onFeedback, onRefresh }) {
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const message = draft ?? client.message;

  async function saveMessage() {
    if (draft === null || draft === client.message) return;
    const savedDraft = draft;
    try {
      await apiService.updateNotification(client.bookingId, {
        date: day,
        message: savedDraft,
      });
      await onRefresh();
      setDraft((current) => (current === savedDraft ? null : current));
    } catch (issue) {
      onFeedback(issue.message, true);
    }
  }

  async function copyMessage() {
    try {
      await copyText(message);
      setCopied(true);
    } catch {
      onFeedback("Selectează textul mesajului pentru a-l copia manual.", true);
    }
  }

  async function toggleNotified() {
    setBusy(true);
    try {
      await apiService.updateNotification(client.bookingId, {
        date: day,
        message,
        notified: !client.notified,
      });
      await onRefresh();
    } catch (issue) {
      onFeedback(issue.message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article
      className="admin-affected-client"
      data-testid="admin-affected-client"
    >
      <ContactDetails client={client} />
      <label>
        Mesaj pentru {client.name}
        <textarea
          rows={3}
          value={message}
          onChange={(event) => {
            setDraft(event.target.value);
            setCopied(false);
          }}
          onBlur={saveMessage}
          data-testid="admin-notification-message"
        />
      </label>
      <div className="admin-notification-actions">
        <a
          className="button button-primary"
          href={whatsappLink(client.phone, message)}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="admin-notification-whatsapp"
        >
          <MessageCircle size={15} /> Trimite pe WhatsApp
        </a>
        <button
          type="button"
          className="button button-secondary"
          onClick={copyMessage}
          data-testid="admin-copy-message"
        >
          {copied ? <Check size={15} /> : <Copy size={15} />}{" "}
          {copied ? "Mesaj copiat" : "Copiază mesajul"}
        </button>
        <button
          type="button"
          className="button button-secondary"
          onClick={toggleNotified}
          disabled={busy}
          aria-pressed={client.notified}
          data-testid="admin-mark-notified"
        >
          <Check size={15} />{" "}
          {client.notified
            ? "Marchează ca nenotificat"
            : "Marchează ca notificat"}
        </button>
      </div>
    </article>
  );
}

function contactKey(client) {
  return `${client.bookingId}:${client.date}:${client.time}:${client.serviceId}`;
}

function requiredContacts(issue, date) {
  if (issue.code !== "CONTACT_REQUIRED" || !Array.isArray(issue.affected))
    return null;
  return issue.affected.map((client) => ({
    ...client,
    date: client.date ?? date,
  }));
}

function confirmedContacts(clients, drafts) {
  return clients
    .filter((client) => drafts[contactKey(client)]?.contacted)
    .map((client) => ({
      bookingId: client.bookingId,
      time: client.time,
      serviceId: client.serviceId,
      message: drafts[contactKey(client)]?.message ?? client.message,
    }));
}

function ReleaseContacts({ clients, drafts, busy, onChange, testPrefix }) {
  return (
    <div className="admin-release-list" aria-label="Clienți de contactat">
      {clients.map((client) => {
        const key = contactKey(client);
        const draft = drafts[key];
        const message = draft?.message ?? client.message;
        return (
          <article
            className="admin-affected-client"
            key={key}
            data-testid={`${testPrefix}-client`}
          >
            <ContactDetails client={client} />
            <label>
              Mesaj pentru {client.name}
              <textarea
                rows={3}
                value={message}
                disabled={busy}
                onChange={(event) =>
                  onChange(client, { message: event.target.value })
                }
                data-testid={`${testPrefix}-message`}
              />
            </label>
            <div className="admin-notification-actions">
              <a
                className="button button-secondary"
                href={whatsappLink(client.phone, message)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`WhatsApp pentru ${client.name}`}
                data-testid={`${testPrefix}-whatsapp`}
              >
                <MessageCircle size={15} /> WhatsApp
              </a>
              <a
                className="button button-secondary"
                href={phoneLink(client.phone)}
                aria-label={`Sună la ${client.name}`}
                data-testid={`${testPrefix}-call`}
              >
                <Phone size={15} /> Sună
              </a>
            </div>
            <label className="admin-release-contacted">
              <input
                type="checkbox"
                checked={Boolean(draft?.contacted)}
                disabled={busy}
                aria-label={`Confirm că am contactat clientul ${client.name}`}
                onChange={(event) =>
                  onChange(client, { contacted: event.target.checked })
                }
                data-testid={`${testPrefix}-contacted`}
              />
              Confirm că am contactat clientul
            </label>
          </article>
        );
      })}
    </div>
  );
}

function ReleaseDayDialog({ date, initialClients, now, onClose, onReleased }) {
  const [clients, setClients] = useState(initialClients);
  const [drafts, setDrafts] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const expired = date < todayKey(now);
  const contacts = confirmedContacts(clients, drafts);
  const canRelease = !expired && contacts.length === clients.length;

  function change(client, changes) {
    const key = contactKey(client);
    setDrafts((current) => ({
      ...current,
      [key]: { ...current[key], ...changes },
    }));
    setError("");
  }

  async function submit(event) {
    event.preventDefault();
    if (!canRelease || busy) return;

    setBusy(true);
    setError("");
    try {
      await apiService.releaseDay(date, contacts);
      await onReleased();
    } catch (issue) {
      const currentClients = requiredContacts(issue, date);
      if (currentClients) setClients(currentClients);
      setError(issue.message);
      setBusy(false);
    }
  }

  return (
    <Dialog
      title="Eliberează Ziua"
      onClose={onClose}
      busy={busy}
      testId="admin-release-dialog"
      className="admin-release-dialog"
    >
      <form className="admin-dialog-body" onSubmit={submit}>
        <div className="admin-release-intro">
          <strong>{fullDate(date)}</strong>
          <p>
            {expired
              ? "Data selectată a trecut."
              : clients.length
                ? "Contactează fiecare client și bifează confirmarea înainte de a elibera ziua."
                : "Nicio programare de anunțat."}
          </p>
        </div>
        {clients.length > 0 && !expired && (
          <ReleaseContacts
            clients={clients}
            drafts={drafts}
            busy={busy}
            onChange={change}
            testPrefix="admin-release"
          />
        )}
        {error && (
          <p className="admin-error" role="alert">
            {error}
          </p>
        )}
        <div className="admin-dialog-actions">
          {clients.length > 0 && !expired && (
            <span className="admin-release-progress" role="status">
              {contacts.length} din {clients.length} contactați
            </span>
          )}
          <button
            type="button"
            className="button button-secondary"
            onClick={onClose}
            disabled={busy}
            data-testid="admin-abandon-release"
            data-dialog-focus
          >
            Renunță
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={busy || !canRelease}
            data-testid="admin-confirm-release"
          >
            <Minus size={15} /> Eliberează Ziua
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function ReleaseHoursDialog({ initialDate, onClose, onChanged }) {
  const [date, setDate] = useState(initialDate);
  const [selected, setSelected] = useState([]);
  const [affected, setAffected] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const resource = useAdminRead(date, getAgenda);
  const agenda = resource.data ?? emptyAgenda;
  const closed = agenda.closedDays.some((day) => day.date === date);
  const slots = agenda.slots.filter(
    (slot) => slot.available || slot.reason === "booked",
  );
  const times = slots
    .filter((slot) => selected.includes(slot.time))
    .map((slot) => slot.time);
  const blockedSlots = agenda.blockedSlots
    .filter((slot) => slot.date === date)
    .sort((a, b) => a.time.localeCompare(b.time));
  const clients = affected.filter((client) => times.includes(client.time));
  const contacts = confirmedContacts(clients, drafts);
  const canRelease = times.length > 0 && contacts.length === clients.length;

  function changeDate(nextDate) {
    setDate(isDateKey(nextDate) ? nextDate : "");
    setSelected([]);
    setAffected([]);
    setDrafts({});
    setFeedback(null);
  }

  function toggleTime(time) {
    setSelected((current) =>
      current.includes(time)
        ? current.filter((value) => value !== time)
        : [...current, time],
    );
    setFeedback(null);
  }

  function changeContact(client, changes) {
    const key = contactKey(client);
    setDrafts((current) => ({
      ...current,
      [key]: { ...current[key], ...changes },
    }));
    setFeedback(null);
  }

  async function submit(event) {
    event.preventDefault();
    if (!canRelease || busy) return;

    setBusy(true);
    setFeedback(null);
    try {
      await apiService.releaseHours(date, times, contacts);
      setSelected([]);
      setAffected([]);
      setDrafts({});
      setFeedback({
        message:
          times.length === 1
            ? "Ora a fost eliberată."
            : "Orele au fost eliberate.",
      });
      await resource.reload();
      onChanged(date);
    } catch (issue) {
      const currentClients = requiredContacts(issue, date);
      if (currentClients) {
        setAffected(currentClients);
      } else if (issue.status === 409) {
        setSelected([]);
        setAffected([]);
        setDrafts({});
      }
      setFeedback({ message: issue.message, error: true });
      if (issue.status === 409) void resource.reload();
    } finally {
      setBusy(false);
    }
  }

  async function reopenHour(time) {
    setBusy(true);
    setFeedback(null);
    try {
      await apiService.reopenHour(date, time);
      setSelected((current) => current.filter((value) => value !== time));
      setFeedback({
        message: closed
          ? `Blocarea individuală a orei ${time} a fost eliminată.`
          : `Ora ${time} a fost reactivată.`,
      });
      await resource.reload();
      onChanged(date);
    } catch (issue) {
      setFeedback({ message: issue.message, error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      title="Eliberează ore"
      onClose={onClose}
      busy={busy}
      testId="admin-release-hours-dialog"
      className="admin-release-dialog"
    >
      <form className="admin-dialog-body" onSubmit={submit}>
        <div className="admin-hours-body">
          <div className="admin-hours-intro">
            <label>
              Data
              <input
                type="date"
                value={date}
                disabled={busy}
                onChange={(event) => changeDate(event.target.value)}
                data-testid="admin-release-hours-date"
                data-dialog-focus
              />
            </label>
            <p>
              Selectează orele care vor deveni indisponibile în calendarul
              public.
            </p>
          </div>
          {resource.error && (
            <ReadError message={resource.error} onRetry={resource.reload} />
          )}
          {resource.loading && !resource.data && (
            <p className="admin-loading" role="status">
              Se încarcă orele…
            </p>
          )}
          {slots.length > 0 ? (
            <fieldset className="admin-hours-picker">
              <legend>Ore de eliberat</legend>
              <div className="admin-hours-options">
                {slots.map(({ time, available }) => {
                  const picked = times.includes(time);
                  return (
                    <button
                      type="button"
                      key={time}
                      disabled={busy}
                      className="admin-hour-option"
                      aria-pressed={picked}
                      onClick={() => toggleTime(time)}
                      data-testid="admin-release-hour"
                      data-time={time}
                    >
                      <strong>{time}</strong>
                      <span>{available ? "Liberă" : "Rezervată"}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ) : (
            resource.data && (
              <p className="admin-hours-empty">
                {closed
                  ? "Ziua este indisponibilă."
                  : "Nu sunt ore viitoare de eliberat pentru această dată."}
              </p>
            )
          )}
          {clients.length > 0 && (
            <section
              className="admin-hours-contacts"
              aria-label="Programări afectate"
            >
              <h3>Clienți de contactat</h3>
              <p>
                Contactează fiecare client și bifează confirmarea înainte de a
                elibera orele.
              </p>
              <ReleaseContacts
                clients={clients}
                drafts={drafts}
                busy={busy}
                onChange={changeContact}
                testPrefix="admin-release-hours"
              />
            </section>
          )}
          {blockedSlots.length > 0 && (
            <section
              className="admin-hours-blocked"
              aria-label="Ore indisponibile"
            >
              <h3>Ore indisponibile</h3>
              <ul>
                {blockedSlots.map((slot) => (
                  <li
                    key={slot.time}
                    data-testid="admin-blocked-hour"
                    data-time={slot.time}
                  >
                    <time className="admin-time" dateTime={slot.time}>
                      {slot.time}
                    </time>
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={busy}
                      aria-label={`Reactivează ora ${slot.time}`}
                      onClick={() => reopenHour(slot.time)}
                      data-testid="admin-reopen-hour"
                    >
                      <RotateCcw size={14} /> Reactivează
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        {feedback && (
          <p
            className={feedback.error ? "admin-error" : "admin-hours-success"}
            role={feedback.error ? "alert" : "status"}
            data-testid="admin-release-hours-feedback"
          >
            {feedback.message}
          </p>
        )}
        <div className="admin-dialog-actions">
          {times.length > 0 && (
            <span className="admin-release-progress" role="status">
              {times.length === 1
                ? "O oră selectată"
                : `${times.length} ore selectate`}
              {clients.length > 0 &&
                ` · ${contacts.length} din ${clients.length} contactați`}
            </span>
          )}
          <button
            type="button"
            className="button button-secondary"
            onClick={onClose}
            disabled={busy}
            data-testid="admin-abandon-release-hours"
          >
            Închide
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={busy || !canRelease}
            data-testid="admin-confirm-release-hours"
          >
            <Minus size={15} /> Eliberează ore
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function Closures({ today, active, onRequestAction, onFeedback }) {
  const [date, setDate] = useState("");
  const [dates, setDates] = useState([]);
  const [reason, setReason] = useState("");
  const [previewing, setPreviewing] = useState(false);
  const previewRequest = useRef(null);
  const resource = useAdminRead("closures", getClosures, active);
  const closedDays = resource.data?.closedDays ?? [];
  const closedDates = new Set(closedDays.map((day) => day.date));
  const validDate = isDateKey(date) && date >= today && !closedDates.has(date);
  const pendingDates = [
    ...new Set(
      dates
        .filter((value) => !closedDates.has(value) && value >= today)
        .concat(validDate ? [date] : []),
    ),
  ].sort();
  const impact = useAdminRead(pendingDates.join(","), getClosureImpact, active);

  const closedOrdered = [...closedDays].sort((a, b) =>
    a.date.localeCompare(b.date),
  );

  useEffect(() => {
    if (!active) return;
    return () => previewRequest.current?.abort();
  }, [active]);

  function addDate() {
    if (!validDate || dates.includes(date)) return;
    setDates((current) => [...current, date].sort());
    setDate("");
  }

  async function closeDates(event) {
    event.preventDefault();
    if (!pendingDates.length || previewing) return;
    const single = pendingDates.length === 1;
    const selection = single
      ? `Ziua de ${fullDate(pendingDates[0])} va apărea ca indisponibilă în calendarul public.`
      : `Cele ${pendingDates.length} zile selectate vor apărea ca indisponibile în calendarul public.`;
    const controller = new AbortController();
    previewRequest.current = controller;
    setPreviewing(true);
    try {
      const { count } = await apiService.previewClosures(pendingDates, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const impact =
        count === 1
          ? "O programare activă va fi anulată."
          : `${count} programări active vor fi anulate.`;
      onRequestAction({
        title: single ? "Anulează ziua" : "Anulează zilele selectate",
        description: count ? `${selection} ${impact}` : selection,
        label: single ? "Anulează ziua" : "Anulează zilele",
        danger: true,
        run: async () => {
          await apiService.closeDays(pendingDates, reason);
          setDate("");
          setDates([]);
          setReason("");
          await resource.reload();
          onFeedback(
            single ? "Ziua a fost anulată." : "Zilele au fost anulate.",
          );
        },
      });
    } catch (issue) {
      if (!controller.signal.aborted) onFeedback(issue.message, true);
    } finally {
      setPreviewing(false);
    }
  }

  function reopenDay(day) {
    onRequestAction({
      title: "Reactivează ziua",
      description: `Ziua de ${fullDate(day.date)} va fi din nou disponibilă în calendarul public. Programările anulate trebuie refăcute separat.`,
      label: "Reactivează ziua",
      run: async () => {
        await apiService.reopenDay(day.date);
        await resource.reload();
        onFeedback("Ziua a fost reactivată.");
      },
    });
  }

  return (
    <section className="admin-closures">
      <form className="admin-card admin-closure-form" onSubmit={closeDates}>
        <div>
          <h2>Anulează o zi sau mai multe</h2>
          <p>
            Adaugă zilele care trebuie să apară ca indisponibile în calendarul
            public.
          </p>
        </div>
        <div className="admin-closure-fields">
          <div className="admin-closure-date">
            <label>
              Data
              <input
                type="date"
                min={today}
                value={date}
                disabled={previewing}
                onChange={(event) => setDate(event.target.value)}
                data-testid="admin-closure-date"
              />
            </label>
            <button
              type="button"
              className="button button-secondary"
              onClick={addDate}
              disabled={previewing || !validDate || dates.includes(date)}
              data-testid="admin-add-closure-date"
            >
              <Plus size={16} /> Adaugă zi
            </button>
          </div>
          <label className="admin-closure-reason">
            Motiv <span className="admin-optional">(opțional)</span>
            <input
              type="text"
              value={reason}
              disabled={previewing}
              maxLength={250}
              placeholder="Ex. concediu"
              onChange={(event) => setReason(event.target.value)}
              data-testid="admin-closure-reason"
            />
          </label>
        </div>
        {date && closedDates.has(date) && (
          <p className="admin-error">Această zi este deja indisponibilă.</p>
        )}
        {dates.length > 0 && (
          <div className="admin-closure-chips" aria-label="Zile adăugate">
            {dates.map((day) => (
              <span className="admin-closure-chip" key={day}>
                {shortDate(day)}
                <button
                  type="button"
                  disabled={previewing}
                  aria-label={`Elimină ${fullDate(day)}`}
                  onClick={() =>
                    setDates((current) =>
                      current.filter((value) => value !== day),
                    )
                  }
                  data-testid="admin-remove-closure-date"
                >
                  <X size={14} />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="admin-closure-submit">
          {pendingDates.length > 0 && (
            <p
              className="admin-closure-impact"
              role="status"
              data-testid="admin-closure-impact"
            >
              {impact.error ||
                (impact.data?.count === 1
                  ? "Un client va fi afectat."
                  : impact.data
                    ? `${impact.data.count} clienți vor fi afectați.`
                    : "Se verifică programările…")}
            </p>
          )}
          <button
            type="submit"
            className="button admin-danger-primary"
            disabled={previewing || !pendingDates.length}
            data-testid="admin-close-days"
          >
            {previewing
              ? "Se verifică programările…"
              : pendingDates.length > 1
                ? "Anulează zilele"
                : "Anulează ziua"}
          </button>
        </div>
      </form>
      <h2 className="admin-label admin-closed-title">Zile indisponibile</h2>
      {resource.error && (
        <ReadError message={resource.error} onRetry={resource.reload} />
      )}
      {resource.loading && !resource.data && (
        <p className="admin-loading" role="status">
          Se încarcă zilele indisponibile…
        </p>
      )}
      {closedOrdered.length
        ? closedOrdered.map((day) => {
            const notified = day.affected.filter(
              (client) => client.notified,
            ).length;
            return (
              <section
                className="admin-card admin-closed-card"
                data-testid="admin-closed-day"
                key={day.date}
              >
                <div className="admin-closed-heading">
                  <div>
                    <h3>{fullDate(day.date)}</h3>
                    {day.reason && <p>{day.reason}</p>}
                  </div>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => reopenDay(day)}
                    data-testid="admin-reopen-day"
                  >
                    <RotateCcw size={15} /> Reactivează ziua
                  </button>
                </div>
                {day.affected.length > 0 ? (
                  <div className="admin-affected" aria-label="Clienți afectați">
                    <div className="admin-affected-alert" role="status">
                      <TriangleAlert size={18} />
                      <div>
                        <strong>
                          {day.affected.length === 1
                            ? "1 client afectat"
                            : `${day.affected.length} clienți afectați`}
                        </strong>
                        <span>
                          {notified} din {day.affected.length} marcați ca
                          notificați
                        </span>
                      </div>
                    </div>
                    {day.affected.map((client) => (
                      <AffectedClient
                        key={client.bookingId}
                        client={client}
                        day={day.date}
                        onFeedback={onFeedback}
                        onRefresh={resource.reload}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="admin-closure-empty">
                    Nicio programare afectată.
                  </p>
                )}
              </section>
            );
          })
        : resource.data && (
            <div className="admin-card admin-empty">
              <CalendarX size={23} />
              <strong>Nicio zi indisponibilă</strong>
            </div>
          )}
    </section>
  );
}

export default function Admin({ now, active = true }) {
  const today = todayKey(now);
  const [tab, setTab] = useState("agenda");
  const [date, setDate] = useState(today);
  const [bookingDialog, setBookingDialog] = useState(null);
  const [action, setAction] = useState(null);
  const [dayRelease, setDayRelease] = useState(null);
  const [releaseHoursDate, setReleaseHoursDate] = useState(null);
  const [releasing, setReleasing] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const agenda = useAdminRead(date, getAgenda, active && tab === "agenda");

  useEffect(() => {
    if (active) return;
    setBookingDialog(null);
    setAction(null);
    setDayRelease(null);
    setReleaseHoursDate(null);
  }, [active, dayRelease]);

  function onFeedback(message, error = false) {
    setFeedback({ message, error });
  }

  async function releaseCompleted(selectedDate) {
    if (selectedDate === date) await agenda.reload();
    setDayRelease(null);
    onFeedback(
      "Ziua a fost eliberată și este indisponibilă în calendarul public.",
    );
  }

  async function releaseDay(selectedDate) {
    setFeedback(null);
    setReleasing(true);
    try {
      await apiService.releaseDay(selectedDate);
      await releaseCompleted(selectedDate);
    } catch (issue) {
      const clients = requiredContacts(issue, selectedDate);
      if (clients) {
        setDayRelease({ date: selectedDate, clients });
      } else {
        if (issue.status === 409) void agenda.reload();
        onFeedback(issue.message, true);
      }
    } finally {
      setReleasing(false);
    }
  }

  function cancelBooking(booking) {
    setAction({
      title: "Anulează programarea",
      description: `Programarea pentru ${booking.name} de la ${booking.time} va fi anulată, iar ora va deveni disponibilă.`,
      label: "Anulează programarea",
      danger: true,
      run: async () => {
        await apiService.cancelAdminBooking(booking.id);
        await agenda.reload();
        onFeedback("Programarea a fost anulată.");
      },
    });
  }

  function switchTab(next) {
    if (next === tab) return;
    setTab(next);
    setFeedback(null);
  }

  function moveTab(event) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const next =
      event.key === "Home"
        ? "agenda"
        : event.key === "End"
          ? "closures"
          : tab === "agenda"
            ? "closures"
            : "agenda";
    event.preventDefault();
    switchTab(next);
    document.getElementById(`admin-tab-${next}`).focus();
  }

  return (
    <main className="admin-dashboard" data-testid="admin-dashboard">
      <div className="container admin-layout">
        <h1 className="admin-sr-only">Panou Frizer</h1>
        <div className="admin-toolbar">
          <div
            className="admin-tabs"
            role="tablist"
            aria-label="Panou frizer"
            onKeyDown={moveTab}
          >
            {tabs.map(({ id, label, icon: Icon }) => (
              <button
                type="button"
                role="tab"
                key={id}
                id={`admin-tab-${id}`}
                aria-selected={tab === id}
                aria-controls={`admin-panel-${id}`}
                tabIndex={tab === id ? 0 : -1}
                data-testid={`admin-tab-${id}`}
                onClick={() => switchTab(id)}
              >
                <Icon size={16} /> {label}
              </button>
            ))}
          </div>
          {tab === "agenda" && (
            <button
              type="button"
              className="button button-primary"
              aria-haspopup="dialog"
              onClick={() => setReleaseHoursDate(date)}
              data-testid="admin-release-hours"
            >
              <Minus size={16} /> Eliberează ore
            </button>
          )}
        </div>
        {feedback && (
          <div
            className={`admin-feedback${feedback.error ? " admin-feedback-error" : ""}`}
            role={feedback.error ? "alert" : "status"}
            data-testid="admin-feedback"
          >
            {feedback.error ? <TriangleAlert size={16} /> : <Check size={16} />}
            <span>{feedback.message}</span>
            <button
              type="button"
              aria-label="Închide mesajul"
              onClick={() => setFeedback(null)}
              data-testid="admin-dismiss-feedback"
            >
              <X size={15} />
            </button>
          </div>
        )}
        <div
          role="tabpanel"
          hidden={tab !== "agenda"}
          id="admin-panel-agenda"
          aria-labelledby="admin-tab-agenda"
        >
          <Agenda
            date={date}
            setDate={setDate}
            today={today}
            resource={agenda}
            onNew={() => setBookingDialog({ booking: null })}
            onRelease={releaseDay}
            releasing={releasing}
            onEdit={(booking) => setBookingDialog({ booking })}
            onCancel={cancelBooking}
            onShowClosures={() => switchTab("closures")}
          />
        </div>
        <div
          role="tabpanel"
          hidden={tab !== "closures"}
          id="admin-panel-closures"
          aria-labelledby="admin-tab-closures"
        >
          <Closures
            today={today}
            active={active && tab === "closures"}
            onRequestAction={setAction}
            onFeedback={onFeedback}
          />
        </div>
        {active && bookingDialog && (
          <BookingDialog
            booking={bookingDialog.booking}
            date={date}
            now={now}
            onClose={() => setBookingDialog(null)}
            onSaved={(savedDate, edited) => {
              setDate(savedDate);
              setBookingDialog(null);
              if (savedDate === date) void agenda.reload();
              onFeedback(
                edited
                  ? "Programarea a fost modificată."
                  : "Programarea a fost adăugată.",
              );
            }}
          />
        )}
        {active && action && (
          <ActionDialog action={action} onClose={() => setAction(null)} />
        )}
        {active && dayRelease && !releaseHoursDate && (
          <ReleaseDayDialog
            date={dayRelease.date}
            initialClients={dayRelease.clients}
            now={now}
            onClose={() => setDayRelease(null)}
            onReleased={() => releaseCompleted(dayRelease.date)}
          />
        )}
        {active && releaseHoursDate && (
          <ReleaseHoursDialog
            initialDate={releaseHoursDate}
            onClose={() => setReleaseHoursDate(null)}
            onChanged={(changedDate) => {
              if (changedDate === date) void agenda.reload();
            }}
          />
        )}
      </div>
    </main>
  );
}
