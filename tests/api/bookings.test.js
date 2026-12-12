import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import pg from 'pg'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApiServer } from '../../server/index.js'
import { createStore } from '../../server/store.js'

const now = () => Date.parse('2027-01-11T12:00:00Z')
const date = '2027-01-14'
const time = '15:00'
const booking = { serviceId: 'srv-tuns', date, time, clientName: 'Client test', clientPhone: '0712345678' }
const authOptions = {
  password: 'fixture-only',
  secret: 'booking-integration-test-fixture-secret',
}
const postgresUrl = process.env.HAIRDOCTOR_TEST_DATABASE_URL

async function sqliteFixture() {
  const directory = await mkdtemp(join(tmpdir(), 'hairdoctor-api-'))
  const dbPath = join(directory, 'hairdoctor.sqlite')

  return {
    storeOptions: { dbPath },
    uniqueSlotError: { errcode: 2067 },
    async query(sql, params) {
      const connection = new DatabaseSync(dbPath)
      try {
        return connection.prepare(sql).all(...params).map((row) => ({ ...row }))
      } finally {
        connection.close()
      }
    },
    close: () => rm(directory, { recursive: true, force: true }),
  }
}

async function postgresFixture() {
  const schema = 'hairdoctor_test_' + randomBytes(8).toString('hex')
  const admin = new pg.Client({ connectionString: postgresUrl })
  const scopedUrl = new URL(postgresUrl)
  const options = [scopedUrl.searchParams.get('options'), '-c search_path=' + schema].filter(Boolean)
  scopedUrl.searchParams.set('options', options.join(' '))
  const databaseUrl = scopedUrl.toString()
  const connection = new pg.Client({ connectionString: databaseUrl })
  let schemaCreated = false

  async function close() {
    try {
      await connection.end()
    } finally {
      try {
        if (schemaCreated) await admin.query(`DROP SCHEMA "${schema}" CASCADE`)
      } finally {
        await admin.end()
      }
    }
  }

  try {
    await admin.connect()
    await admin.query(`CREATE SCHEMA "${schema}"`)
    schemaCreated = true
    await connection.connect()
    const { rows } = await connection.query('SELECT current_schema() AS schema')
    if (rows[0].schema !== schema) throw new Error('PostgreSQL test schema could not be isolated.')
  } catch (issue) {
    await close()
    throw issue
  }

  return {
    storeOptions: { databaseUrl },
    uniqueSlotError: { code: '23505', constraint: 'idx_unique_active_slot' },
    async query(sql, params) {
      let parameter = 0
      const { rows } = await connection.query(sql.replaceAll('?', () => '$' + (++parameter)), params)
      return rows
    },
    close,
  }
}

async function post(origin, path, body) {
  const response = await fetch(origin + path, {
    method: 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(8_000),
  })
  return { status: response.status, data: await response.json() }
}

function bookingTests(connect) {
  let database
  let stores
  let servers

  beforeEach(async () => {
    stores = []
    servers = []
    database = await connect()
  })

  afterEach(async () => {
    try {
      await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))))
    } finally {
      try {
        await Promise.all(stores.map((store) => store.close()))
      } finally {
        await database?.close()
        database = undefined
      }
    }
  })

  async function startServer() {
    const store = await createStore(database.storeOptions, { now })
    stores.push(store)
    const server = createApiServer(store, authOptions)
    servers.push(server)
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    return 'http://127.0.0.1:' + server.address().port
  }

  function slotHistory() {
    return database.query(
      'SELECT id, status FROM bookings WHERE booking_date = ? AND start_time = ? ORDER BY status, id',
      [date, time],
    )
  }

  it('accepts one of two simultaneous HTTP requests for the same slot', async () => {
    const first = await startServer()
    const second = await startServer()
    const responses = await Promise.all([
      post(first, '/api/bookings', { ...booking, clientName: 'Primul client' }),
      post(second, '/api/bookings', { ...booking, clientName: 'Al doilea client' }),
    ])

    expect(responses.map(({ status }) => status).sort((a, b) => a - b)).toEqual([201, 409])
    const created = responses.find(({ status }) => status === 201)
    const conflict = responses.find(({ status }) => status === 409)
    expect(conflict.data.code).toBe('SLOT_UNAVAILABLE')
    expect(await slotHistory()).toEqual([{ id: created.data.id, status: 'confirmed' }])
  })

  it('preserves the cancelled booking when the same slot is booked again', async () => {
    const origin = await startServer()
    const first = await post(origin, '/api/bookings', booking)
    expect(first.status).toBe(201)
    const cancelled = await post(origin, '/api/bookings/' + first.data.token + '/cancel')
    expect(cancelled).toMatchObject({ status: 200, data: { id: first.data.id, status: 'cancelled' } })

    const second = await post(origin, '/api/bookings', { ...booking, clientName: 'Al doilea client' })
    expect(second.status).toBe(201)
    expect(second.data.id).not.toBe(first.data.id)
    expect(await slotHistory()).toEqual([
      { id: first.data.id, status: 'cancelled' },
      { id: second.data.id, status: 'confirmed' },
    ])

    await expect(database.query(
      'INSERT INTO bookings (id, token, service_id, booking_date, start_time, client_name, client_phone, status)'
        + " VALUES (?, ?, ?, ?, ?, ?, ?, 'confirmed')",
      [randomUUID(), randomBytes(24).toString('hex'), booking.serviceId, date, time, booking.clientName, booking.clientPhone],
    )).rejects.toMatchObject(database.uniqueSlotError)
  })
}

describe('Booking API with SQLite', () => bookingTests(sqliteFixture))
describe.skipIf(!postgresUrl)('Booking API with PostgreSQL', () => bookingTests(postgresFixture))
