import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { LockKeyhole, LogOut, Scissors } from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource-variable/plus-jakarta-sans";
import "./style.css";
import Public from "./components/Public.jsx";
import Admin from "./components/Admin.jsx";
import BookingDetails from "./components/BookingDetails.jsx";
import { BRAND } from "./lib/brand.js";
import {
  ADMIN_SESSION_EXPIRED,
  apiService,
  clearAdminToken,
  readAdminToken,
  saveAdminToken,
} from "./services/apiService.js";

const clientLinks = [
  ["booking", "Programare"],
  ["galerie", "Galerie"],
  ["contact", "Program & Contact"],
];

function readLocation() {
  const { pathname, hash } = window.location;
  return { pathname, hash };
}

function readRoute({ pathname, hash }) {
  if (pathname === "/admin" || pathname === "/admin/") return { view: "admin" };
  const path =
    pathname === "/" && hash.startsWith("#/") ? hash.slice(1) : pathname;
  const bookingRoute = path.match(/^\/(programare|confirmare)\/([^/]+)\/?$/);
  if (!bookingRoute) return { view: pathname === "/" ? "client" : "missing" };

  let token;
  try {
    token = decodeURIComponent(bookingRoute[2]);
  } catch {
    token = "";
  }
  return {
    view: "booking",
    token,
    confirmation: bookingRoute[1] === "confirmare",
  };
}

function Header({ admin = false, onLogout }) {
  return (
    <header className="top-bar">
      <div
        className={"container top-bar-inner" + (admin ? " top-bar-admin" : "")}
      >
        <a href="/" className="brand-link" data-testid="brand-home">
          <span className="brand-mark">
            <Scissors size={15} aria-hidden="true" />
          </span>
          <span>{BRAND}</span>
        </a>
        {admin ? (
          <div className="top-admin-actions">
            <span>Panou Frizer</span>
            {onLogout && (
              <button
                type="button"
                className="button button-secondary"
                data-testid="admin-logout"
                onClick={onLogout}
              >
                <LogOut size={15} aria-hidden="true" /> Deconectare
              </button>
            )}
          </div>
        ) : (
          <>
            <nav className="top-navigation" aria-label="Navigare principală">
              {clientLinks.map(([id, label]) => (
                <a href={"/#" + id} key={id} data-testid={"nav-" + id}>
                  {label}
                </a>
              ))}
            </nav>
            <a
              href="/#booking"
              className="button button-primary top-booking"
              data-testid="header-booking"
            >
              Programează-te
            </a>
          </>
        )}
      </div>
    </header>
  );
}

function AdminAccess({ now }) {
  const [status, setStatus] = useState(() =>
    readAdminToken() ? "loading" : "login",
  );
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [checkCount, setCheckCount] = useState(0);

  useEffect(() => {
    function expire() {
      setError("Sesiunea s-a încheiat. Autentifică-te din nou.");
      setStatus("login");
    }
    window.addEventListener(ADMIN_SESSION_EXPIRED, expire);
    return () => window.removeEventListener(ADMIN_SESSION_EXPIRED, expire);
  }, []);

  useEffect(() => {
    if (!readAdminToken()) {
      setStatus("login");
      return undefined;
    }
    const controller = new AbortController();
    apiService
      .getAdminSession({ signal: controller.signal })
      .then((session) => {
        if (session?.authenticated !== true)
          throw new Error("Serverul nu a confirmat sesiunea.");
        if (!controller.signal.aborted && readAdminToken())
          setStatus("authenticated");
      })
      .catch((issue) => {
        if (controller.signal.aborted || issue.status === 401) return;
        setError(issue.message);
        setStatus("unavailable");
      });
    return () => controller.abort();
  }, [checkCount]);

  function logout() {
    clearAdminToken();
    setError("");
    setStatus("login");
  }

  async function login(event) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const password = new FormData(form).get("password");
    if (!password) return;

    setError("");
    setPending(true);
    try {
      const session = await apiService.login(password);
      saveAdminToken(session?.token);
      form.reset();
      setStatus("authenticated");
    } catch (issue) {
      setError(issue.message);
    } finally {
      setPending(false);
    }
  }

  function retry() {
    setError("");
    setStatus("loading");
    setCheckCount((count) => count + 1);
  }

  return (
    <>
      <Header
        admin
        onLogout={status === "authenticated" ? logout : undefined}
      />
      {status === "authenticated" ? (
        <Admin now={now} active />
      ) : (
        <main className="admin-access-page">
          <section
            className="admin-access-card"
            aria-labelledby="admin-access-title"
          >
            <span className="admin-access-icon">
              <LockKeyhole size={21} aria-hidden="true" />
            </span>
            <h1 id="admin-access-title">Panou Frizer</h1>
            {status === "loading" ? (
              <p role="status" data-testid="admin-session-loading">
                Se verifică sesiunea…
              </p>
            ) : status === "unavailable" ? (
              <>
                <p className="feedback-error" role="alert">
                  {error}
                </p>
                <button
                  className="button button-primary"
                  type="button"
                  onClick={retry}
                  data-testid="admin-session-retry"
                >
                  Reîncearcă
                </button>
              </>
            ) : (
              <form
                className="admin-login-form"
                onSubmit={login}
                data-testid="admin-login-form"
              >
                <label htmlFor="admin-password">Parolă sau PIN</label>
                <input
                  id="admin-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  maxLength={1024}
                  required
                  disabled={pending}
                  data-testid="admin-login-password"
                />
                {error && (
                  <p
                    className="feedback-error"
                    role="alert"
                    data-testid="admin-login-error"
                  >
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  className="button button-primary"
                  disabled={pending}
                  data-testid="admin-login-submit"
                >
                  {pending ? "Se autentifică…" : "Intră în panou"}
                </button>
              </form>
            )}
          </section>
        </main>
      )}
    </>
  );
}

function useLiveClock() {
  const [timestamp, setTimestamp] = useState(Date.now);
  useEffect(() => {
    const updateTime = () => setTimestamp(Date.now());
    const interval = window.setInterval(updateTime, 30_000);
    window.addEventListener("focus", updateTime);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", updateTime);
    };
  }, []);
  return new Date(timestamp);
}

function App() {
  const [location, setLocation] = useState(readLocation);
  const lastBooking = useRef(null);
  const now = useLiveClock();
  const route = readRoute(location);
  const routeView = route.view;

  useEffect(() => {
    const updateLocation = () => setLocation(readLocation());
    window.addEventListener("hashchange", updateLocation);
    window.addEventListener("popstate", updateLocation);
    return () => {
      window.removeEventListener("hashchange", updateLocation);
      window.removeEventListener("popstate", updateLocation);
    };
  }, []);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const anchor =
        routeView === "client" &&
        clientLinks.some(([id]) => "#" + id === location.hash)
          ? document.getElementById(location.hash.slice(1))
          : null;
      if (anchor) {
        anchor.scrollIntoView();
        return;
      }
      window.scrollTo({ top: 0, behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [location.hash, location.pathname, routeView]);

  function handleBooking(booking) {
    lastBooking.current = booking;
    window.history.pushState(
      null,
      "",
      "/confirmare/" + encodeURIComponent(booking.token),
    );
    setLocation(readLocation());
  }

  if (routeView === "admin") return <AdminAccess now={now} />;
  return (
    <>
      <Header />
      {routeView === "client" && <Public now={now} onBooked={handleBooking} />}
      {routeView === "booking" && (
        <BookingDetails
          key={location.pathname + location.hash}
          token={route.token}
          initialBooking={
            route.confirmation && lastBooking.current?.token === route.token
              ? lastBooking.current
              : null
          }
          confirmation={route.confirmation}
          now={now}
        />
      )}
      {routeView === "missing" && (
        <main className="details-page">
          <div className="details-card">
            <h1>Pagina nu a fost găsită</h1>
            <a
              className="button button-primary details-main-actions"
              href="/"
              data-testid="not-found-back"
            >
              Înapoi la The HairDoctor
            </a>
          </div>
        </main>
      )}
    </>
  );
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
