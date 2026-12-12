const configuredUrl = (import.meta.env.VITE_API_URL || "")
  .trim()
  .replace(/\/+$/, "");
const apiRoot = configuredUrl.endsWith("/api")
  ? configuredUrl
  : configuredUrl + "/api";
const sessionKey = "the-hairdoctor:admin-jwt";
export const ADMIN_SESSION_EXPIRED = "the-hairdoctor:admin-session-expired";

export class ApiError extends Error {
  constructor(message, { status = 0, code, affected } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.affected = Array.isArray(affected) ? affected : [];
  }
}

export function readAdminToken() {
  try {
    return sessionStorage.getItem(sessionKey);
  } catch {
    return null;
  }
}

export function saveAdminToken(token) {
  if (typeof token !== "string" || !token) {
    throw new ApiError("Serverul nu a returnat o sesiune validă.");
  }
  try {
    sessionStorage.setItem(sessionKey, token);
  } catch {
    throw new ApiError("Browserul nu a putut salva sesiunea de administrare.");
  }
}

export function clearAdminToken() {
  try {
    sessionStorage.removeItem(sessionKey);
  } catch {
    // Login cannot persist a session when browser storage is unavailable.
  }
}

function expireAdminSession(token) {
  if (readAdminToken() !== token) return;
  clearAdminToken();
  window.dispatchEvent(new Event(ADMIN_SESSION_EXPIRED));
}

const encode = encodeURIComponent;

function query(path, params) {
  const search = new URLSearchParams(
    Object.entries(params).filter(([, value]) => value != null),
  );
  return path + "?" + search.toString();
}

async function request(
  path,
  { method = "GET", body, signal, admin = false } = {},
) {
  const token = admin ? readAdminToken() : null;
  if (admin && !token) {
    expireAdminSession(null);
    throw new ApiError("Autentifică-te pentru a accesa panoul.", {
      status: 401,
    });
  }

  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = "Bearer " + token;

  let response;
  try {
    response = await fetch(apiRoot + path, {
      method,
      headers,
      signal,
      cache: "no-store",
      credentials: "omit",
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (issue) {
    if (issue.name === "AbortError") throw issue;
    throw new ApiError("Conexiunea cu serverul a eșuat. Încearcă din nou.", {
      code: "NETWORK_ERROR",
    });
  }

  if (admin && response.status === 401) expireAdminSession(token);
  if (response.status === 204) return null;

  let result;
  try {
    result = await response.json();
  } catch (issue) {
    if (issue.name === "AbortError") throw issue;
    if (response.ok) {
      throw new ApiError(
        "Serverul a returnat un răspuns în format neașteptat.",
        {
          status: response.status,
          code: "INVALID_RESPONSE",
        },
      );
    }
  }

  if (!response.ok) {
    const message =
      result?.message ||
      (response.status === 409
        ? "Disponibilitatea s-a schimbat. Verifică orele actualizate."
        : "Cererea nu a putut fi finalizată. Încearcă din nou.");
    throw new ApiError(message, {
      status: response.status,
      code: result?.code,
      affected: result?.affected,
    });
  }

  return result;
}

export const apiService = {
  getAvailability(date, month, { signal } = {}) {
    return request(query("/availability", { date, month }), { signal });
  },
  createBooking(details) {
    return request("/bookings", { method: "POST", body: details });
  },
  getBooking(token, { signal } = {}) {
    return request("/bookings/" + encode(token), { signal });
  },
  cancelBooking(token) {
    return request("/bookings/" + encode(token) + "/cancel", {
      method: "POST",
    });
  },
  login(password) {
    return request("/admin/login", { method: "POST", body: { password } });
  },
  getAdminSession({ signal } = {}) {
    return request("/admin/session", { signal, admin: true });
  },
  getAgenda(date, { signal } = {}) {
    return request(query("/admin/agenda", { date }), { signal, admin: true });
  },
  createAdminBooking(details) {
    return request("/admin/bookings", {
      method: "POST",
      body: details,
      admin: true,
    });
  },
  updateBooking(id, changes) {
    return request("/admin/bookings/" + encode(id), {
      method: "PATCH",
      body: changes,
      admin: true,
    });
  },
  cancelAdminBooking(id) {
    return request("/admin/bookings/" + encode(id) + "/cancel", {
      method: "POST",
      admin: true,
    });
  },
  getClosures({ signal } = {}) {
    return request("/admin/closures", { signal, admin: true });
  },
  previewClosures(dates, { signal } = {}) {
    return request("/admin/closures/preview", {
      method: "POST",
      body: { dates },
      signal,
      admin: true,
    });
  },
  closeDays(dates, reason) {
    return request("/admin/closures/days", {
      method: "POST",
      body: { dates, reason },
      admin: true,
    });
  },
  releaseDay(date, contacts = []) {
    return request("/admin/closures/day", {
      method: "POST",
      body: { date, contacts },
      admin: true,
    });
  },
  releaseHours(date, times, contacts = []) {
    return request("/admin/closures/hours", {
      method: "POST",
      body: { date, times, contacts },
      admin: true,
    });
  },
  reopenDay(date) {
    return request("/admin/closures/days/" + encode(date), {
      method: "DELETE",
      admin: true,
    });
  },
  reopenHour(date, time) {
    return request(
      "/admin/closures/hours/" + encode(date) + "/" + encode(time),
      { method: "DELETE", admin: true },
    );
  },
  updateNotification(id, changes) {
    return request("/admin/bookings/" + encode(id) + "/notification", {
      method: "PATCH",
      body: changes,
      admin: true,
    });
  },
};
