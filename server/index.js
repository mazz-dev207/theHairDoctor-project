import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { createAdminAuth } from './auth.js'
import { createStore } from './store.js'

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

function object(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'Trimite un obiect JSON valid.')
  }
  return value
}

function field(data, name, optional = false, alias) {
  const key = alias && !Object.hasOwn(data, name) ? alias : name
  const value = Object.hasOwn(data, key) ? data[key] : undefined
  if (optional && value === undefined) return undefined
  if (typeof value !== 'string') throw new HttpError(400, `Câmpul ${name} este invalid.`)
  return value
}

function stringArray(data, name, maxLength, optional = false) {
  const values = data[name]
  if (optional && values === undefined) return []
  if (!Array.isArray(values) || (!optional && values.length === 0) || values.length > maxLength
    || values.some((value) => typeof value !== 'string' || value.length === 0)) {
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
  if (update) {
    const status = field(data, 'status', true)
    if (status !== undefined && status !== 'confirmed' && status !== 'cancelled') {
      throw new HttpError(400, 'Starea programării este invalidă.')
    }
    return { ...details, status }
  }

  return {
    ...details,
    clientName: field(data, 'clientName', false, 'name'),
    clientPhone: field(data, 'clientPhone', false, 'phone'),
  }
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
  const { notified } = data
  if (notified !== undefined && typeof notified !== 'boolean') {
    throw new HttpError(400, 'Starea notificării este invalidă.')
  }
  const message = field(data, 'notification_message', true, 'notificationMessage') ?? field(data, 'message', true)
  if (message === undefined && notified === undefined) {
    throw new HttpError(400, 'Trimite un mesaj sau starea notificării.')
  }
  return { date: field(data, 'date', true), message, notified }
}

function publicBooking(booking) {
  if (!booking) throw new HttpError(404, 'Programarea nu a fost găsită.', 'BOOKING_NOT_FOUND')
  const { id, token, serviceId, service, date, time, name, clientName, status, canSelfCancel } = booking
  return { id, token, serviceId, service, date, time, name, clientName, status, canSelfCancel }
}

function affectedBooking(contact) {
  return {
    ...contact,
    id: contact.id ?? contact.bookingId,
    clientName: contact.clientName ?? contact.name,
    clientPhone: contact.clientPhone ?? contact.phone,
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
  throw new Error('CORS_ORIGIN trebuie să fie o origine HTTP sau HTTPS.')
}

function responseHeaders(origin) {
  return (request, response, next) => {
    response.set({
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    response.vary('Origin')
    const requestOrigin = request.get('Origin')
    const allowed = Boolean(origin && requestOrigin === origin)
    if (allowed) response.set('Access-Control-Allow-Origin', requestOrigin)
    if (request.method !== 'OPTIONS') return next()
    if (requestOrigin && !allowed) {
      return next(new HttpError(403, 'Originea cererii nu este permisă.', 'ORIGIN_NOT_ALLOWED'))
    }
    if (allowed) {
      response.set({
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Max-Age': '600',
      })
    }
    return response.status(204).end()
  }
}

function errorResponse(error, _request, response, next) {
  if (response.destroyed || response.writableEnded) return
  if (response.headersSent) return next(error)

  const isClientError = Number.isInteger(error?.status) && error.status >= 400 && error.status < 500
  const status = error?.code === 'CANCELLATION_WINDOW' ? 403 : isClientError ? error.status : 500
  if (status === 500) {
    console.error('Eroare internă în API', error?.name, error?.code)
    return response.status(500).json({ message: 'A apărut o eroare internă. Încearcă din nou.' })
  }
  if (status === 413) response.set('Connection', 'close')
  if (status === 401) response.set('WWW-Authenticate', 'Bearer')
  if (error.retryAfter) response.set('Retry-After', String(error.retryAfter))
  const messages = {
    'entity.parse.failed': 'Trimite un obiect JSON valid.',
    'entity.too.large': 'Cererea este prea mare.',
    'encoding.unsupported': 'Trimite datele JSON fără compresie.',
    'charset.unsupported': 'Datele JSON trebuie codificate UTF-8.',
    'request.aborted': 'Cererea a fost întreruptă.',
  }
  const message = error.code === 'CANCELLATION_WINDOW'
    ? 'Scrie-i frizerului'
    : messages[error.type] ?? (error instanceof URIError ? 'Adresa cererii este invalidă.' : error.message)
  const payload = { message }
  if (typeof error.code === 'string') payload.code = error.code
  if (Array.isArray(error.affected)) {
    payload.affectedBookings = error.affected.map(affectedBooking)
    payload.affected = payload.affectedBookings
  }
  return response.status(status).json(payload)
}

function requireJson(request, _response, next) {
  const type = request.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase()
  if (type !== 'application/json') {
    return next(new HttpError(415, 'Folosește formatul application/json.'))
  }
  return next()
}

const jsonBody = [requireJson, express.json({ limit: 128 * 1_024, inflate: false })]

function login(auth) {
  return (request, response) => {
    const address = request.socket.remoteAddress || 'local'
    const password = field(object(request.body), 'password')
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
    response.json({ token: auth.issueToken() })
  }
}

function requireAdmin(auth) {
  return (request, _response, next) => {
    if (!auth.validSession(request.get('Authorization'))) {
      return next(new HttpError(401, 'Sesiunea a expirat. Autentifică-te din nou.', 'UNAUTHORIZED'))
    }
    return next()
  }
}

function adminRoutes(store, auth) {
  const router = express.Router({ caseSensitive: true })
  router.post('/login', jsonBody, login(auth))
  router.use(requireAdmin(auth))

  router.get('/session', (_request, response) => response.json({ authenticated: true }))
  router.get('/agenda', async (request, response) => response.json(await store.agenda(request.query.date)))
  router.post('/bookings', jsonBody, async (request, response) => (
    response.status(201).json(await store.createBooking(bookingDetails(object(request.body))))
  ))
  router.patch('/bookings/:id', jsonBody, async (request, response) => (
    response.json(await store.updateBooking(request.params.id, bookingDetails(object(request.body), true)))
  ))
  router.post('/bookings/:id/cancel', async (request, response) => (
    response.json(await store.cancelBooking(request.params.id))
  ))
  router.patch('/bookings/:id/notification', jsonBody, async (request, response) => {
    const notification = await store.updateNotification(request.params.id, notificationDetails(object(request.body)))
    const message = notification.notificationMessage ?? notification.message ?? null
    response.json({ ...notification, notification_message: message })
  })

  router.get('/closures', async (_request, response) => response.json(await store.closures()))
  router.post('/closures/preview', jsonBody, async (request, response) => (
    response.json(await store.previewClosures(stringArray(object(request.body), 'dates', MAX_DATES)))
  ))
  router.post(['/block-day', '/closures/day'], jsonBody, async (request, response) => {
    const data = object(request.body)
    const result = await store.releaseDay(
      field(data, 'date'),
      contactList(data),
      field(data, 'reason', true),
      stringArray(data, 'confirmedClientIds', MAX_TIMES, true),
    )
    response.json(result)
  })
  router.post(['/block-slots', '/closures/hours'], jsonBody, async (request, response) => {
    const data = object(request.body)
    const result = await store.releaseHours(
      field(data, 'date'),
      stringArray(data, 'times', MAX_TIMES),
      contactList(data),
      field(data, 'reason', true),
      stringArray(data, 'confirmedClientIds', MAX_TIMES, true),
    )
    response.json(result)
  })

  const closeDays = async (data) => store.closeDays(
    stringArray(data, 'dates', MAX_DATES), field(data, 'reason', true),
  )
  router.post('/block-days-bulk', jsonBody, async (request, response) => {
    const closedDays = await closeDays(object(request.body))
    response.json({
      closedDays,
      affectedBookings: closedDays.flatMap((day) => day.affected.map(affectedBooking)),
    })
  })
  router.post('/closures/days', jsonBody, async (request, response) => (
    response.json(await closeDays(object(request.body)))
  ))

  router.delete(['/blocked-days/:date', '/closures/days/:date'], async (request, response) => {
    await store.reopenDay(request.params.date)
    response.status(204).end()
  })
  router.delete('/blocked-slots', jsonBody, async (request, response) => {
    const data = object(request.body)
    await store.reopenHour(field(data, 'date'), field(data, 'time'))
    response.status(204).end()
  })
  router.delete('/closures/hours/:date/:time', async (request, response) => {
    const { date, time } = request.params
    await store.reopenHour(date, time)
    response.status(204).end()
  })

  return router
}

export function createApiApp(store, { password, secret, allowedOrigin } = {}) {
  const auth = createAdminAuth({ password, secret })
  const app = express()
  app.disable('x-powered-by')
  app.disable('etag')
  app.enable('case sensitive routing')
  app.set('query parser', 'simple')
  app.use(responseHeaders(corsOrigin(allowedOrigin)))

  app.get('/api/health', (_request, response) => response.json({ status: 'ok' }))
  app.get('/api/services', async (_request, response) => response.json(await store.listServices()))
  app.get('/api/availability', async (request, response) => {
    const { date, month } = request.query
    response.json(await store.availability(date, month))
  })
  app.post('/api/bookings', jsonBody, async (request, response) => {
    const booking = await store.createBooking(bookingDetails(object(request.body)))
    response.status(201).json(publicBooking(booking))
  })
  app.get('/api/bookings/:token', async (request, response) => (
    response.json(publicBooking(await store.getBooking(request.params.token)))
  ))
  app.post('/api/bookings/:token/cancel', async (request, response) => (
    response.json(publicBooking(await store.cancelByToken(request.params.token)))
  ))

  app.use('/api/admin', adminRoutes(store, auth))
  app.use((_request, _response, next) => next(new HttpError(404, 'Ruta API nu a fost găsită.', 'ROUTE_NOT_FOUND')))
  app.use(errorResponse)
  return app
}

// Serves a finished Vite build next to the API, with the same rewrites as netlify.toml.
export function createWebApp(api, distDir) {
  const root = resolve(distDir)
  const app = express()
  app.disable('x-powered-by')
  app.enable('case sensitive routing')
  app.use((request, response, next) => {
    if (request.path === '/api' || request.path.startsWith('/api/')) return api(request, response, next)
    return next()
  })
  app.get(['/admin', '/admin/*path'], (_request, response) => response.sendFile('admin-shell.html', { root }))
  app.use(express.static(root))
  app.get('/*path', (_request, response) => response.sendFile('index.html', { root }))
  return app
}

export function createApiServer(store, { distDir, ...options } = {}) {
  const api = createApiApp(store, options)
  return createServer(
    { headersTimeout: 10_000, requestTimeout: 20_000 },
    distDir ? createWebApp(api, distDir) : api,
  )
}

async function main() {
  const env = process.env
  const host = env.HAIRDOCTOR_API_HOST || '127.0.0.1'
  const port = Number(env.HAIRDOCTOR_API_PORT || 3001)
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('HAIRDOCTOR_API_PORT trebuie să fie un port valid.')
  }
  const databaseUrl = env.DATABASE_URL?.trim()
  const dbPath = env.HAIRDOCTOR_DB_PATH || DEFAULT_DB_PATH

  const store = await createStore({ dbPath, databaseUrl })
  let server
  try {
    server = createApiServer(store, {
      password: env.ADMIN_PASSWORD || env.HAIRDOCTOR_ADMIN_PASSWORD,
      secret: env.JWT_SECRET || env.HAIRDOCTOR_JWT_SECRET,
      allowedOrigin: env.CORS_ORIGIN || env.HAIRDOCTOR_CORS_ORIGIN,
      distDir: env.HAIRDOCTOR_DIST_DIR?.trim(),
    })
    await new Promise((resolveListening, rejectListening) => {
      server.once('error', rejectListening)
      server.listen(port, host, () => {
        server.removeListener('error', rejectListening)
        resolveListening()
      })
    })
  } catch (error) {
    await store.close()
    throw error
  }

  let stopping = false
  function stop() {
    if (stopping) return
    stopping = true
    server.close(async () => {
      try {
        await store.close()
      } catch {
        process.exitCode = 1
      }
    })
  }
  server.on('error', (error) => {
    console.error(`Serverul API s-a oprit (${error.code || 'EROARE'}).`)
    process.exitCode = 1
    stop()
  })
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  console.log(`The HairDoctor API · http://${host}:${port}/api`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
