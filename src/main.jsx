import { lazy, StrictMode, Suspense, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { LogOut } from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource-variable/plus-jakarta-sans";
import "./style.css";
import Public from "./components/Public.jsx";
import InstallApp from "./components/InstallApp.jsx";
import { BRAND } from "./lib/brand.js";

const AdminAccess = lazy(() => import("./components/AdminAccess.jsx"));
const BookingDetails = lazy(() => import("./components/BookingDetails.jsx"));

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

function Header({ admin = false, onLogout, loading = false }) {
  return (
    <header className="top-bar">
      <div
        className={"container top-bar-inner" + (admin ? " top-bar-admin" : "")}
      >
        <a href="/" className="brand-link" data-testid="brand-home">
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
              strokeWidth="4"
              strokeLinecap="round"
            />
            <circle
              cx="98"
              cy="63"
              r="6"
              fill="#9AAAB5"
              stroke="#111B21"
              strokeWidth="3"
            />
            <circle cx="98" cy="63" r="2.5" fill="#DCE4E8" />

            <g
              stroke="#111B21"
              strokeWidth="3"
              strokeLinejoin="round"
              strokeLinecap="round"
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
                strokeWidth="3.5"
              />
              <circle
                cx="27"
                cy="79"
                r="5.5"
                fill="none"
                stroke="#9AAAB5"
                strokeWidth="2.5"
              />
              <path d="M39 58 L46 69" strokeWidth="3.5" />
              <circle cx="35" cy="54" r="1.5" fill="#FFFFFF" stroke="none" />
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
                strokeWidth="2.5"
              />
              <path
                d="M78 18 V22 M82 18 V22 M86 18 V22 M90 18 V22 M93 18 V22"
                stroke="#111B21"
                strokeWidth="1.5"
              />

              <rect
                x="73"
                y="23"
                width="24"
                height="54"
                rx="8"
                fill="#46555E"
                stroke="#111B21"
                strokeWidth="3"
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
                strokeWidth="2"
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
                strokeWidth="3.5"
              />

              <g clipPath="url(#pole-clip)">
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
                  fillOpacity="0.18"
                />
              </g>

              <rect
                x="46"
                y="28"
                width="28"
                height="64"
                stroke="#111B21"
                strokeWidth="3.5"
              />

              <path
                d="M46 60 H52 L55 52 L59 69 L63 45 L67 66 L70 60 H74"
                stroke="#FFFFFF"
                strokeWidth="5.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M46 60 H52 L55 52 L59 69 L63 45 L67 66 L70 60 H74"
                stroke="#111B21"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              <path
                d="M46 24 C46 13, 74 13, 74 24 Z"
                fill="#9AAAB5"
                stroke="#111B21"
                strokeWidth="3.5"
              />
              <path
                d="M51 20 C52 16, 58 15, 61 16"
                stroke="#FFFFFF"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <rect
                x="43"
                y="23"
                width="34"
                height="6"
                rx="3"
                fill="#B8C4CC"
                stroke="#111B21"
                strokeWidth="3"
              />

              <rect
                x="43"
                y="90"
                width="34"
                height="7"
                rx="3.5"
                fill="#9AAAB5"
                stroke="#111B21"
                strokeWidth="3"
              />
            </g>
          </svg>
          <span>{BRAND}</span>
        </a>
        {admin ? (
          <div className="top-admin-actions">
            <span>Panou Frizer</span>
            {!loading && <InstallApp admin />}
            {onLogout && (
              <button
                type="button"
                className="button button-secondary admin-logout"
                data-testid="admin-logout"
                onClick={onLogout}
                aria-label="Deconectare"
                title="Deconectare"
              >
                <LogOut size={15} aria-hidden="true" /> <span>Deconectare</span>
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

function RouteLoading() {
  return (
    <main className="details-page">
      <div className="details-card">
        <p role="status">Se încarcă…</p>
      </div>
    </main>
  );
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

  if (routeView === "admin") {
    return (
      <Suspense
        fallback={
          <>
            <Header admin loading />
            <RouteLoading />
          </>
        }
      >
        <AdminAccess now={now} Header={Header} />
      </Suspense>
    );
  }
  return (
    <>
      <Header />
      {routeView === "client" && <Public now={now} onBooked={handleBooking} />}
      {routeView === "booking" && (
        <Suspense fallback={<RouteLoading />}>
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
        </Suspense>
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

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch((error) => {
    console.warn("Modul offline nu este disponibil.", error);
  });
}
