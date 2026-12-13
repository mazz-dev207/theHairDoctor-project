import { useEffect, useState } from "react";
import { LockKeyhole } from "lucide-react";
import Admin from "./Admin.jsx";
import {
  ADMIN_SESSION_EXPIRED,
  apiService,
  clearAdminToken,
  readAdminToken,
  saveAdminToken,
} from "../services/apiService.js";

export default function AdminAccess({ now, Header }) {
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
