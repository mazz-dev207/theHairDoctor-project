import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarPlus,
  Check,
  CircleCheck,
  Copy,
  MessageCircle,
  Phone,
  X,
} from "lucide-react";
import { BRAND, CONTACT_PHONE, phoneLink, whatsappLink } from "../lib/brand.js";
import { downloadCalendarEvent } from "../lib/calendarEvent.js";
import { copyText } from "../lib/clipboard.js";
import { appointmentTimestamp, formatDate } from "../lib/dates.js";
import { getService } from "../lib/services.js";
import { apiService } from "../services/apiService.js";

const cancellationCutoffMs = 2 * 60 * 60 * 1_000;
const bookingAnchor = "/#booking";

function BarberContact({ booking }) {
  const message = `Salut! Am o programare la ${BRAND} pe ${formatDate(booking.date)}, la ${booking.time}, și aș dori să vorbim despre ea.`;
  return (
    <div className="details-panel contact-panel" data-testid="barber-contact">
      <h2>Scrie-i frizerului</h2>
      <p>Pentru modificări sau anulare, contactează direct frizerul.</p>
      <div className="details-actions">
        <a
          className="button button-primary"
          href={whatsappLink(CONTACT_PHONE, message)}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="manage-whatsapp"
        >
          <MessageCircle size={16} aria-hidden="true" /> WhatsApp
        </a>
        <a
          className="button button-secondary"
          href={phoneLink(CONTACT_PHONE)}
          data-testid="manage-phone"
        >
          <Phone size={16} aria-hidden="true" /> Telefon
        </a>
      </div>
    </div>
  );
}

function BookingSummary({ booking, service }) {
  return (
    <dl className="details-panel details-summary">
      <div>
        <dt>Serviciu</dt>
        <dd>{service.name}</dd>
      </div>
      <div>
        <dt>Preț</dt>
        <dd>{service.price} lei</dd>
      </div>
      <div>
        <dt>Data</dt>
        <dd>
          {formatDate(booking.date, {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
        </dd>
      </div>
      <div>
        <dt>Ora</dt>
        <dd>
          {booking.time} <span>· {service.duration} min</span>
        </dd>
      </div>
    </dl>
  );
}

function DownloadButton({ busy, onDownload }) {
  return (
    <button
      type="button"
      className="button button-secondary"
      data-testid="download-ics"
      onClick={onDownload}
      disabled={busy}
    >
      <CalendarPlus size={16} aria-hidden="true" />{" "}
      {busy ? "Se verifică programarea…" : "Adaugă în Calendar (.ics)"}
    </button>
  );
}

function ConfirmationActions({ managePath, downloadBusy, onDownload }) {
  const [copyStatus, setCopyStatus] = useState("");
  const inputRef = useRef(null);
  const manageUrl = new URL(managePath, window.location.origin).href;

  async function copyLink() {
    try {
      await copyText(manageUrl);
      setCopyStatus("Link copiat.");
    } catch {
      inputRef.current?.select();
      setCopyStatus("Linkul a fost selectat. Copiază-l din câmp.");
    }
  }

  return (
    <>
      <div className="details-action-grid">
        <div className="details-panel">
          <h2>Salvează programarea</h2>
          <p>Adaugă evenimentul în calendarul tău.</p>
          <DownloadButton busy={downloadBusy} onDownload={onDownload} />
        </div>
        <div className="details-panel">
          <h2>Link unic de gestionare</h2>
          <p>Păstrează linkul pentru a reveni la programarea ta.</p>
          <div className="details-copy">
            <input
              ref={inputRef}
              aria-label="Link unic de gestionare"
              readOnly
              value={manageUrl}
              data-testid="booking-link-url"
            />
            <button
              type="button"
              className="button button-secondary"
              data-testid="copy-booking-link"
              onClick={copyLink}
            >
              {copyStatus === "Link copiat." ? (
                <Check size={15} aria-hidden="true" />
              ) : (
                <Copy size={15} aria-hidden="true" />
              )}
              Copiază
            </button>
          </div>
          <span className="details-copy-status" role="status">
            {copyStatus}
          </span>
        </div>
      </div>
      <div className="details-actions details-main-actions">
        <a
          href={managePath}
          className="button button-primary"
          data-testid="manage-booking-link"
        >
          Gestionează programarea <ArrowUpRight size={17} aria-hidden="true" />
        </a>
        <a
          href={bookingAnchor}
          className="button button-secondary"
          data-testid="confirmation-book-again"
        >
          Fă o altă programare
        </a>
      </div>
    </>
  );
}

function useBooking(token, initialBooking) {
  const activeToken = useRef(token);
  const request = useRef(null);
  const [resource, setResource] = useState(() => ({
    token,
    booking: initialBooking?.token === token ? initialBooking : null,
    error: null,
    loading: true,
  }));

  const abortRead = useCallback(() => {
    request.current?.controller.abort();
    request.current = null;
  }, []);

  const refresh = useCallback(() => {
    if (request.current?.token === token) return request.current.promise;
    if (!token || activeToken.current !== token) return Promise.resolve(null);
    abortRead();

    const controller = new AbortController();
    setResource((current) => ({
      token,
      booking: current.token === token ? current.booking : null,
      error: null,
      loading: true,
    }));

    const promise = apiService
      .getBooking(token, { signal: controller.signal })
      .then((booking) => {
        if (controller.signal.aborted) return null;
        setResource({ token, booking, error: null, loading: false });
        return booking;
      })
      .catch((error) => {
        if (controller.signal.aborted || error.name === "AbortError")
          return null;
        setResource((current) => ({
          token,
          booking: error.status === 404 ? null : current.booking,
          error,
          loading: false,
        }));
        return null;
      })
      .finally(() => {
        if (request.current?.controller === controller) request.current = null;
      });

    request.current = { controller, promise, token };
    return promise;
  }, [token, abortRead]);

  useEffect(() => {
    activeToken.current = token;
    void refresh();

    function refreshVisible() {
      if (document.visibilityState === "visible") void refresh();
    }

    document.addEventListener("visibilitychange", refreshVisible);
    window.addEventListener("focus", refreshVisible);
    const interval = window.setInterval(refreshVisible, 30_000);

    return () => {
      activeToken.current = null;
      abortRead();
      document.removeEventListener("visibilitychange", refreshVisible);
      window.removeEventListener("focus", refreshVisible);
      window.clearInterval(interval);
    };
  }, [token, refresh, abortRead]);

  function applyMutation(booking) {
    if (activeToken.current !== token) return;
    abortRead();
    setResource({ token, booking, error: null, loading: false });
  }

  return {
    booking: resource.token === token ? resource.booking : null,
    error: resource.token === token ? resource.error : null,
    loading: Boolean(token && (resource.token !== token || resource.loading)),
    refresh,
    abortRead,
    applyMutation,
  };
}

function DetailsStatus({ heading, description, testId, busy, onRetry }) {
  return (
    <main className="details-page">
      <div
        className="details-card"
        data-testid={testId}
        aria-busy={busy || undefined}
      >
        <h1 tabIndex={-1}>{heading}</h1>
        <p className="details-intro" role={busy ? "status" : undefined}>
          {description}
        </p>
        {onRetry && (
          <button
            type="button"
            className="button button-primary"
            data-testid="booking-details-retry"
            onClick={onRetry}
          >
            Încearcă din nou
          </button>
        )}
        {!busy && !onRetry && (
          <a
            className="button button-primary"
            href={bookingAnchor}
            data-testid="booking-details-back"
          >
            Rezervă un loc
          </a>
        )}
      </div>
    </main>
  );
}

export default function BookingDetails({
  token,
  initialBooking,
  confirmation,
}) {
  const {
    booking,
    error: loadError,
    loading,
    refresh,
    abortRead,
    applyMutation,
  } = useBooking(token, initialBooking);
  const cancelDialog = useRef(null);
  const [pending, setPending] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const service = booking?.service ?? getService(booking?.serviceId);
  const active = booking?.status === "confirmed";
  const allowCancel = active && booking.canSelfCancel;
  const cutoff = allowCancel
    ? appointmentTimestamp(booking.date, booking.time) - cancellationCutoffMs
    : null;

  useEffect(() => {
    if (cutoff === null) return undefined;
    const delay = Math.max(0, cutoff - Date.now() + 50);
    if (delay > 2_147_483_647) return undefined;
    const timer = window.setTimeout(() => {
      void refresh();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [cutoff, refresh]);

  useEffect(() => {
    if (!allowCancel) cancelDialog.current?.close();
  }, [allowCancel]);

  async function cancelBooking() {
    if (!allowCancel || pending || loadError) return;
    setPending(true);
    setCancelError("");
    abortRead();
    try {
      const updated = await apiService.cancelBooking(token);
      applyMutation(updated);
    } catch (issue) {
      setCancelError(issue.message || "Programarea nu a putut fi anulată.");
      abortRead();
      void refresh();
    } finally {
      cancelDialog.current?.close();
      setPending(false);
    }
  }

  async function download() {
    if (downloadBusy) return;
    setDownloadBusy(true);
    setDownloadError("");
    try {
      const latest = await refresh();
      if (latest?.status === "confirmed") {
        downloadCalendarEvent(
          latest,
          latest.service ?? getService(latest.serviceId),
        );
      }
    } catch (issue) {
      setDownloadError(issue.message || "Evenimentul nu a putut fi descărcat.");
    } finally {
      setDownloadBusy(false);
    }
  }

  if (!booking && loading) {
    return (
      <DetailsStatus
        heading="Se încarcă programarea"
        description="Verificăm datele programării tale."
        testId="booking-details-loading"
        busy
      />
    );
  }

  if (!booking && loadError && loadError.status !== 404) {
    return (
      <DetailsStatus
        heading="Programarea nu a putut fi încărcată"
        description={loadError.message}
        testId="booking-details-error"
        onRetry={refresh}
      />
    );
  }

  if (!booking || !service) {
    return (
      <DetailsStatus
        heading="Programarea nu a fost găsită"
        description="Verifică linkul primit sau fă o nouă programare."
        testId="booking-details-not-found"
      />
    );
  }

  const managePath = `/programare/${encodeURIComponent(token)}`;

  return (
    <main className="details-page">
      <article
        className="details-card"
        data-testid={
          confirmation ? "booking-confirmation" : "booking-management"
        }
      >
        <a
          className="details-back"
          href={bookingAnchor}
          data-testid="back-to-booking"
        >
          <ArrowLeft size={15} aria-hidden="true" /> Înapoi la programări
        </a>
        <header className="details-heading">
          <span
            className={`details-icon ${active ? "details-icon-confirmed" : "details-icon-cancelled"}`}
          >
            {active ? (
              <CircleCheck size={24} aria-hidden="true" />
            ) : (
              <X size={24} aria-hidden="true" />
            )}
          </span>
          <div>
            <h1 tabIndex={-1}>
              {active
                ? confirmation
                  ? "Programare confirmată"
                  : "Programarea ta"
                : "Programare anulată"}
            </h1>
            {active && (
              <p className="details-intro">
                Te așteptăm la {BRAND}, {booking.name}.
              </p>
            )}
            {!active && (
              <p className="details-intro">
                Poți alege o altă dată din calendar.
              </p>
            )}
          </div>
        </header>
        <BookingSummary booking={booking} service={service} />
        {active && confirmation && (
          <ConfirmationActions
            managePath={managePath}
            downloadBusy={downloadBusy}
            onDownload={download}
          />
        )}
        {active && !confirmation && (
          <>
            {!allowCancel && <BarberContact booking={booking} />}
            <div className="details-actions details-main-actions">
              {allowCancel && (
                <button
                  type="button"
                  className="button button-danger"
                  data-testid="cancel-booking"
                  disabled={Boolean(loadError) || pending}
                  onClick={() => cancelDialog.current?.showModal()}
                >
                  Anulează programarea
                </button>
              )}
              <DownloadButton busy={downloadBusy} onDownload={download} />
            </div>
          </>
        )}
        {loadError && (
          <div className="booking-availability-feedback">
            <p
              className="feedback-error"
              role="alert"
              data-testid="booking-details-error"
            >
              {loadError.message}
            </p>
            <button
              type="button"
              className="button button-secondary"
              data-testid="booking-details-retry"
              onClick={refresh}
            >
              Încearcă din nou
            </button>
          </div>
        )}
        {downloadError && (
          <p
            className="feedback-error"
            role="alert"
            data-testid="booking-download-error"
          >
            {downloadError}
          </p>
        )}
        {cancelError && (
          <p
            className="feedback-error"
            role="alert"
            data-testid="booking-cancel-error"
          >
            {cancelError}
          </p>
        )}
        {!active && (
          <a
            className="button button-primary"
            href={bookingAnchor}
            data-testid="book-again"
          >
            Rezervă un loc
          </a>
        )}
        <dialog
          ref={cancelDialog}
          className="details-dialog"
          aria-labelledby="cancel-booking-title"
          onCancel={(event) => {
            if (pending) event.preventDefault();
          }}
        >
          <h2 id="cancel-booking-title">Anulezi programarea?</h2>
          <p>Ora de {booking.time} va deveni disponibilă în calendar.</p>
          <div className="details-actions">
            <button
              type="button"
              className="button button-secondary"
              data-testid="keep-booking"
              disabled={pending}
              onClick={() => cancelDialog.current?.close()}
              autoFocus
            >
              Păstrează programarea
            </button>
            <button
              type="button"
              className="button button-danger"
              data-testid="confirm-cancel-booking"
              onClick={cancelBooking}
              disabled={pending || !allowCancel || Boolean(loadError)}
            >
              {pending ? "Se anulează…" : "Confirmă anularea"}
            </button>
          </div>
        </dialog>
      </article>
    </main>
  );
}
