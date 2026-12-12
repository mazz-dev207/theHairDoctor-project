import { createServer } from 'node:http'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAdminAuth } from './auth.js'
import { createStore } from './store.js'

const MAX_BODY_BYTES = 128 * 1_024
const MAX_DATES = 366
const MAX_TIMES = 24
const DEFAULT_DB_PATH = fileURLToPath(new URL('./data/hairdoctor.sqlite', import.meta.url))

class HttpError extends Error {
  constructor(status, message, code) {
    super(message)
    this.status = status
    this.code = code
  }
}

function json(response, status, data) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  response.end(JSON.stringify(data))
}

function empty(response) {
  response.writeHead(204, { 'Cache-Control': 'no-store' })
  response.end()
}

function errorResponse(response, error) {
  if (response.destroyed || response.writableEnded) return
  const status = Number.isInteger(error?.status) && error.status >= 400 && error.status < 500
    ? error.status : 500
  if (status === 500) {
    console.error('Eroare internă în API', error?.name, error?.code)
    json(response, 500, { message: 'A apărut o eroare internă. Încearcă din nou.' })
    return
  }
  if (status === 413) response.setHeader('Connection', 'close')
  if (status === 401) response.setHeader('WWW-Authenticate', 'Bearer')
  if (error.retryAfter) response.setHeader('Retry-After', String(error.retryAfter))
  const payload = { message: error.message }
  if (typeof error.code === 'string') payload.code = error.code
  if (Array.isArray(error.affected)) payload.affected = error.affected
  json(response, status, payload)
}

function object(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'Trimite un obiect JSON valid.')
  }
  return value
}

function field(data, name, optional = false) {
  const value = Object.hasOwn(data, name) ? data[name] : undefined
  if (optional && value === undefined) return undefined
  if (typeof value !== 'string') throw new HttpError(400, `Câmpul ${name} este invalid.`)
  return value
}

function stringArray(data, name, maxLength) {
  const values = data[name]
  if (!Array.isArray(values) || values.length === 0 || values.length > maxLength
    || values.some((value) => typeof value !== 'string')) {
    throw new HttpError(400, `Selecția pentru ${name} este invalidă.`)
  }
  return values
}

function bookingDetails(data, update = false) {
  const details = {
    serviceId: field(data, 'serviceId', update),
    date: field(data, 'date', update),
    time: field(data, 'time', update),
    notes: field(data, 'notes', true),
  }
  if (update) return details
  return { ...details, name: field(data, 'name'), phone: field(data, 'phone') }
}

function contactList(data) {
  const contacts = data.contacts ?? []
  if (!Array.isArray(contacts) || contacts.length > MAX_TIMES) {
    throw new HttpError(400, 'Confirmările de contact sunt invalide.')
  }
  return contacts.map((value) => {
    const contact = object(value)
    return {
      bookingId: field(contact, 'bookingId'),
      time: field(contact, 'time'),
      serviceId: field(contact, 'serviceId'),
      message: field(contact, 'message', true),
    }
  })
}

function notificationDetails(data) {
  const notified = data.notified
  if (notified !== undefined && typeof notified !== 'boolean') {
    throw new HttpError(400, 'Starea notificării este invalidă.')
  }
  const message = field(data, 'message', true)
  if (message === undefined && notified === undefined) {
    throw new HttpError(400, 'Trimite un mesaj sau starea notificării.')
  }
  return { date: field(data, 'date'), message, notified }
}

function publicBooking(booking) {
  if (!booking) throw new HttpError(404, 'Programarea nu a fost găsită.', 'BOOKING_NOT_FOUND')
  const { id, token, serviceId, date, time, name, status, canSelfCancel } = booking
  return { id, token, serviceId, date, time, name, status, canSelfCancel }
}

function parseJson(request) {
  const type = request.headers['content-type']?.split(';', 1)[0].trim().toLowerCase()
  if (type !== 'application/json') {
    throw new HttpError(415, 'Folosește formatul application/json.')
  }
  const tooLarge = () => new HttpError(413, 'Cererea este prea mare.')
  if (Number(request.headers['content-length']) > MAX_BODY_BYTES) throw tooLarge()

  return new Promise((resolveBody, rejectBody) => {
    const chunks = []
    let size = 0
    request.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        if (chunks.length) chunks.length = 0
        rejectBody(tooLarge())
      } else {
        chunks.push(chunk)
      }
    })
    request.on('end', () => {
      if (size > MAX_BODY_BYTES) return
      try {
        resolveBody(object(JSON.parse(Buffer.concat(chunks).toString('utf8'))))
      } catch {
        rejectBody(new HttpError(400, 'Trimite un obiect JSON valid.'))
      }
    })
    request.on('aborted', () => rejectBody(new HttpError(400, 'Cererea a fost întreruptă.')))
    request.on('error', rejectBody)
  })
}

function decodeSegment(segment) {
  try {
    return decodeURIComponent(segment)
  } catch {
    throw new HttpError(400, 'Adresa cererii este invalidă.')
  }
}

function query(url, name) {
  return url.searchParams.get(name) ?? undefined
}

function requestUrl(value) {
  try {
    return new URL(value, 'http://localhost')
  } catch {
    throw new HttpError(400, 'Adresa cererii este invalidă.')
  }
}

function corsOrigin(configured) {
  if (!configured) return undefined
  try {
    const url = new URL(configured)
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
      && url.pathname === '/' && !url.search && !url.hash) return url.origin
  } catch {
    // Invalid configuration is rejected before the server starts.
  }
  throw new Error('HAIRDOCTOR_CORS_ORIGIN trebuie să fie o origine HTTP sau HTTPS.')
}

function applyCors(request, response, allowedOrigin) {
  response.setHeader('Vary', 'Origin')
  const origin = request.headers.origin
  const allowed = Boolean(allowedOrigin && origin === allowedOrigin)
  if (allowed) response.setHeader('Access-Control-Allow-Origin', origin)
  if (request.method !== 'OPTIONS') return false
  if (origin && !allowed) throw new HttpError(403, 'Originea cererii nu este permisă.')
  if (allowed) {
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS')
    response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
    response.setHeader('Access-Control-Max-Age', '600')
  }
  empty(response)
  return true
}

function listRoutes(store, auth) {
  return [
    ['GET', /^\/api\/health$/, () => ({ status: 'ok' })],
    ['GET', /^\/api\/availability$/, ({ url }) => store.availability(query(url, 'date'), query(url, 'month'))],
    ['POST', /^\/api\/bookings$/, async ({ body }) => (
      publicBooking(await store.createBooking(bookingDetails(await body())))
    ), 201],
    ['GET', /^\/api\/bookings\/([^/]+)$/, async ({ params }) => publicBooking(await store.getBooking(params[0]))],
    ['POST', /^\/api\/bookings\/([^/]+)\/cancel$/, async ({ params }) => (
      publicBooking(await store.cancelByToken(params[0]))
    )],
    ['POST', /^\/api\/admin\/login$/, async ({ request, body }) => {
      const address = request.socket.remoteAddress || 'local'
      const password = field(await body(), 'password')
      const retryAfter = auth.retryAfter(address)
      if (retryAfter) {
        const error = new HttpError(429, 'Prea multe încercări. Încearcă din nou mai târziu.', 'LOGIN_RATE_LIMIT')
        error.retryAfter = retryAfter
        throw error
      }
      if (password.length > 1_024 || !auth.checkPassword(password)) {
        auth.recordFailure(address)
        throw new HttpError(401, 'Parola sau PIN-ul este incorect.', 'INVALID_CREDENTIALS')
      }
      auth.clearFailures(address)
      return { token: auth.issueToken() }
    }],
    ['GET', /^\/api\/admin\/session$/, () => ({ authenticated: true })],
    ['GET', /^\/api\/admin\/agenda$/, ({ url }) => store.agenda(query(url, 'date'))],
    ['POST', /^\/api\/admin\/bookings$/, async ({ body }) => store.createBooking(bookingDetails(await body())), 201],
    ['PATCH', /^\/api\/admin\/bookings\/([^/]+)$/, async ({ params, body }) => (
      store.updateBooking(params[0], bookingDetails(await body(), true))
    )],
    ['POST', /^\/api\/admin\/bookings\/([^/]+)\/cancel$/, ({ params }) => store.cancelBooking(params[0])],
    ['GET', /^\/api\/admin\/closures$/, () => store.closures()],
    ['POST', /^\/api\/admin\/closures\/preview$/, async ({ body }) => (
      store.previewClosures(stringArray(await body(), 'dates', MAX_DATES))
    )],
    ['POST', /^\/api\/admin\/closures\/days$/, async ({ body }) => {
      const data = await body()
      return store.closeDays(stringArray(data, 'dates', MAX_DATES), field(data, 'reason', true))
    }],
    ['POST', /^\/api\/admin\/closures\/day$/, async ({ body }) => {
      const data = await body()
      return store.releaseDay(field(data, 'date'), contactList(data))
    }],
    ['POST', /^\/api\/admin\/closures\/hours$/, async ({ body }) => {
      const data = await body()
      return store.releaseHours(field(data, 'date'), stringArray(data, 'times', MAX_TIMES), contactList(data))
    }],
    ['DELETE', /^\/api\/admin\/closures\/days\/([^/]+)$/, ({ params }) => store.reopenDay(params[0]), 204],
    ['DELETE', /^\/api\/admin\/closures\/hours\/([^/]+)\/([^/]+)$/, ({ params }) => (
      store.reopenHour(params[0], params[1])
    ), 204],
    ['PATCH', /^\/api\/admin\/bookings\/([^/]+)\/notification$/, async ({ params, body }) => (
      store.updateNotification(params[0], notificationDetails(await body()))
    )],
  ]
}

export function createApiServer(store, { password, secret, allowedOrigin } = {}) {
  const auth = createAdminAuth({ password, secret })
  const origin = corsOrigin(allowedOrigin)
  const routes = listRoutes(store, auth)
  return createServer({ headersTimeout: 10_000, requestTimeout: 20_000 }, async (request, response) => {
    try {
      if (applyCors(request, response, origin)) return
      const url = requestUrl(request.url)
      const pathname = url.pathname.replace(/\/$/, '')
      const route = routes.find(([method, path]) => request.method === method && path.test(pathname))
      if (!route) throw new HttpError(404, 'Ruta API nu a fost găsită.', 'ROUTE_NOT_FOUND')
      const isLogin = request.method === 'POST' && pathname === '/api/admin/login'
      if (pathname.startsWith('/api/admin/') && !isLogin && !auth.validSession(request.headers.authorization)) {
        throw new HttpError(401, 'Sesiunea a expirat. Autentifică-te din nou.', 'UNAUTHORIZED')
      }

      const [, path, handle, status = 200] = route
      const params = path.exec(pathname).slice(1).map(decodeSegment)
      const result = await handle({ url, params, request, body: () => parseJson(request) })
      if (status === 204) empty(response)
      else json(response, status, result)
    } catch (error) {
      errorResponse(response, error)
    }
  })
}

function main() {
  const env = process.env
  const host = env.HAIRDOCTOR_API_HOST || '127.0.0.1'
  const port = Number(env.HAIRDOCTOR_API_PORT || 3001)
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('HAIRDOCTOR_API_PORT trebuie să fie un port valid.')
  }
  const configuredPath = env.HAIRDOCTOR_DB_PATH || DEFAULT_DB_PATH
  const dbPath = configuredPath === ':memory:' ? configuredPath : resolve(configuredPath)
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true, mode: 0o700 })
  const store = createStore(dbPath)

  let server
  try {
    server = createApiServer(store, {
      password: env.HAIRDOCTOR_ADMIN_PASSWORD,
      secret: env.HAIRDOCTOR_JWT_SECRET,
      allowedOrigin: env.HAIRDOCTOR_CORS_ORIGIN,
    })
  } catch (error) {
    store.close()
    throw error
  }
  server.once('error', (error) => {
    store.close()
    console.error(`Serverul API nu a putut porni (${error.code || 'EROARE'}).`)
    process.exitCode = 1
  })

  let stopping = false
  function stop() {
    if (stopping) return
    stopping = true
    server.close(() => store.close())
  }

  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  server.listen(port, host, () => console.log(`The HairDoctor API · http://${host}:${port}/api`))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
