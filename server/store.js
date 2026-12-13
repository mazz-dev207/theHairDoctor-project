import { randomBytes, randomUUID } from 'node:crypto'
import { addDays, appointmentTimestamp, dayOfWeek, formatDate, isDateKey, todayKey } from '../src/lib/dates.js'
import { openDatabase } from './database.js'

const TWO_HOURS = 120 * 60_000
const LEGACY_SERVICE_IDS = new Map([
  ['tuns', 'srv-tuns'],
  ['fade', 'srv-fade'],
  ['fade-spalare', 'srv-fade-wash'],
])

const SERVICES_QUERY = `SELECT id, name, price, duration_minutes AS "durationMinutes", is_active AS "isActive" FROM services`
const BOOKINGS_QUERY = `
  SELECT b.id, b.token, b.service_id AS "serviceId", b.booking_date AS date, b.start_time AS time,
    b.client_name AS name, b.client_phone AS phone, b.notes, b.status, b.notified,
    b.notification_message AS "notificationMessage", b.created_at AS "createdAt", b.updated_at AS "updatedAt",
    b.closed_by_day_id AS "closedByDayId", b.closed_by_slot_id AS "closedBySlotId",
    s.name AS "serviceName", s.price AS "servicePrice", s.duration_minutes AS "durationMinutes",
    s.is_active AS "isActive"
  FROM bookings AS b JOIN services AS s ON s.id = b.service_id`
const DAY_QUERY = 'SELECT id, block_date AS date, reason FROM blocked_days'
const SLOT_QUERY = 'SELECT id, block_date AS date, start_time AS time, reason FROM blocked_slots'

function storeError(status, code, message, affected) {
  const error = new Error(message)
  error.status = status
  error.code = code
  if (affected !== undefined) error.affected = affected
  return error
}

function invalid(message) {
  return storeError(400, 'INVALID_INPUT', message)
}

function unavailable() {
  return storeError(409, 'SLOT_UNAVAILABLE', 'Ora aleasă nu mai este disponibilă. Alege o altă oră.')
}

function missingBooking() {
  return storeError(404, 'BOOKING_NOT_FOUND', 'Programarea nu a fost găsită.')
}

function validDate(date) {
  return typeof date === 'string' && !date.startsWith('0000-') && isDateKey(date)
}

function checkDate(date) {
  if (!validDate(date)) throw invalid('Alege o dată validă.')
}

function validId(id) {
  return typeof id === 'string' && id.length > 0 && !id.includes('\0')
}

function checkId(id) {
  if (!validId(id)) throw missingBooking()
}

function text(value, limit, message) {
  if (value === undefined) return ''
  if (typeof value !== 'string' || value.includes('\0') || value.trim().length > limit) throw invalid(message)
  return value.trim()
}

function object(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid('Datele trimise sunt invalide.')
  return value
}

function statusValue(value) {
  if (value !== 'confirmed' && value !== 'cancelled') throw invalid('Starea programării este invalidă.')
  return value
}

function canonicalServiceId(id) {
  return LEGACY_SERVICE_IDS.get(id) ?? id
}

function serviceDTO({ id, name, price, durationMinutes, isActive }) {
  return { id, name, price, durationMinutes, duration: durationMinutes, isActive: Boolean(isActive) }
}

function schedule(date) {
  const weekday = dayOfWeek(date)
  const openingHour = weekday === 0 || weekday === 6 ? 9 : 13
  return Array.from({ length: 20 - openingHour }, (_, index) =>
    `${String(openingHour + index).padStart(2, '0')}:00`)
}

function canSelfCancel(booking, at, isDayBlocked) {
  return booking.status === 'confirmed' && !isDayBlocked
    && appointmentTimestamp(booking.date, booking.time) - at > TWO_HOURS
}

function bookingDTO(booking, at, isDayBlocked = false) {
  const { id, token, serviceId, date, time, name, phone, notes, status, notified, notificationMessage,
    createdAt, updatedAt, serviceName, servicePrice, durationMinutes, isActive } = booking
  return {
    id, token, serviceId, date, time, name, phone, clientName: name, clientPhone: phone,
    notes: notes ?? '', status, notified: Boolean(notified), notificationMessage, createdAt, updatedAt,
    service: serviceDTO({ id: serviceId, name: serviceName, price: servicePrice, durationMinutes, isActive }),
    canSelfCancel: canSelfCancel(booking, at, isDayBlocked),
  }
}

function affectedContact(booking, hourOnly = false) {
  const { id: bookingId, serviceId, serviceName, date, time, name, phone } = booking
  const when = `din data de ${formatDate(date)}`
  const cancellation = hourOnly
    ? `programarea ta la The HairDoctor ${when}, de la ora ${time}, a fost anulată`
    : `programul The HairDoctor ${when} (ora ${time}) a fost anulat`
  const message = `Salut ${name}, din motive neprevăzute ${cancellation}. Te rog să-mi scrii aici ca să găsim o altă zi potrivită pentru tunsoare!`
  return { bookingId, serviceId, serviceName, date, time, name, phone, message, notified: false }
}

function savedContact(booking, hourOnly) {
  const contact = affectedContact(booking, hourOnly)
  return { ...contact, message: booking.notificationMessage ?? contact.message, notified: Boolean(booking.notified) }
}

function checkNotificationMessage(message) {
  if (message !== undefined && (typeof message !== 'string' || message.includes('\0'))) {
    throw invalid('Mesajul trebuie să fie text.')
  }
}

function acknowledge(affected, contacts, confirmedClientIds, hourOnly = false) {
  if (!Array.isArray(contacts) || !Array.isArray(confirmedClientIds)
    || confirmedClientIds.some((id) => typeof id !== 'string' || !id)) {
    throw invalid('Lista clienților notificați este invalidă.')
  }
  const byBooking = new Map(contacts.map((contact) => {
    object(contact)
    checkNotificationMessage(contact.message)
    return [contact.bookingId, contact]
  }))
  const confirmedIds = new Set(confirmedClientIds)
  const missing = affected.some(({ bookingId, time, serviceId }) => {
    const acknowledgement = byBooking.get(bookingId)
    if (!acknowledgement) return !confirmedIds.has(bookingId)
    return acknowledgement.time !== time || canonicalServiceId(acknowledgement.serviceId) !== serviceId
  })
  if (missing) {
    const operation = hourOnly ? 'a elibera orele selectate' : 'a elibera ziua'
    throw storeError(409, 'CONTACT_REQUIRED',
      `Mai sunt clienți care trebuie marcați ca notificați înainte de ${operation}.`, affected)
  }
  return affected.map((current) => ({
    ...current,
    message: byBooking.get(current.bookingId)?.message ?? current.message,
    notified: true,
  }))
}

function monthDates(month) {
  const first = `${month}-01`
  if (!validDate(first)) throw invalid('Alege o lună validă.')
  const dates = []
  for (let date = first; date.slice(0, 7) === month; date = addDays(date, 1)) dates.push(date)
  return dates
}

function slotsForDate(date, at, isDayBlocked, bookedTimes, blockedTimes) {
  return schedule(date).map((time) => {
    let reason = null
    if (isDayBlocked) reason = 'closed'
    else if (appointmentTimestamp(date, time) <= at) reason = 'past'
    else if (blockedTimes?.has(time)) reason = 'blocked'
    else if (bookedTimes?.has(time)) reason = 'booked'
    return { time, available: reason === null, reason }
  })
}

function timesByDate(rows) {
  const byDate = new Map()
  for (const { date, time } of rows) {
    if (!byDate.has(date)) byDate.set(date, new Set())
    byDate.get(date).add(time)
  }
  return byDate
}

const byId = (tx, id) => tx.get(`${BOOKINGS_QUERY} WHERE b.id = ?`, [id])
const byToken = (tx, token) => tx.get(`${BOOKINGS_QUERY} WHERE b.token = ?`, [token])
const dayBlock = (tx, date) => tx.get(`${DAY_QUERY} WHERE block_date = ?`, [date])
const hourBlocks = (tx, date) => tx.all(`${SLOT_QUERY} WHERE block_date = ? ORDER BY start_time`, [date])

async function activeServiceId(tx, id) {
  const canonicalId = canonicalServiceId(id)
  if (!validId(canonicalId)
    || !await tx.get('SELECT id FROM services WHERE id = ? AND is_active = ?', [canonicalId, true])) {
    throw invalid('Alege un serviciu pentru programare.')
  }
  return canonicalId
}

async function checkSlot(tx, date, time, at, ignoreId) {
  checkDate(date)
  if (!schedule(date).includes(time)) throw invalid('Alege o oră din programul zilei.')
  if (appointmentTimestamp(date, time) <= at
    || await dayBlock(tx, date)
    || await tx.get('SELECT id FROM blocked_slots WHERE block_date = ? AND start_time = ?', [date, time])) {
    throw unavailable()
  }
  const occupied = await tx.get(
    "SELECT id FROM bookings WHERE booking_date = ? AND start_time = ? AND status = 'confirmed'",
    [date, time],
  )
  if (occupied && occupied.id !== ignoreId) throw unavailable()
}

function readBookedTimes(tx, from, to) {
  return tx.all(`
    SELECT booking_date AS date, start_time AS time FROM bookings
    WHERE booking_date BETWEEN ? AND ? AND status = 'confirmed'`, [from, to])
}

async function affectedForDate(tx, date, at) {
  const candidates = await tx.all(`
    ${BOOKINGS_QUERY} WHERE b.booking_date = ? AND b.status = 'confirmed' ORDER BY b.start_time, b.id`, [date])
  return candidates.filter((booking) => appointmentTimestamp(date, booking.time) > at)
}

async function blockDTO(tx, block, hourOnly = false) {
  const association = hourOnly ? 'closed_by_slot_id' : 'closed_by_day_id'
  const bookings = await tx.all(`
    ${BOOKINGS_QUERY} WHERE b.${association} = ? ORDER BY b.start_time, b.id`, [block.id])
  return { ...block, reason: block.reason ?? '', affected: bookings.map((booking) => savedContact(booking, hourOnly)) }
}

async function persistBlock(tx, date, time, reason, stamp, affected) {
  const id = randomUUID()
  if (time) {
    await tx.run('INSERT INTO blocked_slots (id, block_date, start_time, reason, created_at) VALUES (?, ?, ?, ?, ?)',
      [id, date, time, reason, stamp])
  } else {
    await tx.run('INSERT INTO blocked_days (id, block_date, reason, created_at) VALUES (?, ?, ?, ?)', [id, date, reason, stamp])
  }
  for (const contact of affected) {
    await tx.run(`
      UPDATE bookings SET status = 'cancelled', notified = ?, notification_message = ?, updated_at = ?,
        closed_by_day_id = ?, closed_by_slot_id = ? WHERE id = ?`,
    [contact.notified, contact.message, stamp, time ? null : id, time ? id : null, contact.bookingId])
  }

  return time ? { id, date, time, reason, affected } : { id, date, reason, affected }
}

function checkClosureDates(dates, at) {
  const today = todayKey(at)
  if (!Array.isArray(dates) || !dates.length || dates.some((date) => !validDate(date) || date < today)) {
    throw invalid('Alege cel puțin o zi din prezent sau viitor.')
  }
  return [...new Set(dates)].sort()
}

async function cancel(tx, booking, at) {
  if (booking.status !== 'cancelled') {
    await tx.run("UPDATE bookings SET status = 'cancelled', updated_at = ? WHERE id = ?",
      [new Date(at).toISOString(), booking.id])
  }
  return bookingDTO(await byId(tx, booking.id), at)
}

function slotConstraint(error) {
  return (error?.code === '23505' && error.constraint === 'idx_unique_active_slot')
    || (error?.errcode === 2_067 && /bookings\.booking_date, bookings\.start_time/.test(error.message))
}

export async function createStore(dbPathOrOptions = ':memory:', { now = Date.now } = {}) {
  const options = typeof dbPathOrOptions === 'string' ? { dbPath: dbPathOrOptions } : dbPathOrOptions
  const db = await openDatabase(options)
  const readNow = () => Number(now())

  async function bookingTransaction(operation) {
    try {
      return await db.transaction(operation)
    } catch (error) {
      if (slotConstraint(error)) throw unavailable()
      throw error
    }
  }

  return {
    async listServices() {
      return db.transaction(async (tx) => {
        const services = await tx.all(`${SERVICES_QUERY} WHERE is_active = ? ORDER BY display_order, price, id`, [true])
        return services.map(serviceDTO)
      }, { write: false })
    },

    async availability(date, month) {
      if (date !== undefined && date !== null) checkDate(date)
      const visibleMonth = month ?? date?.slice(0, 7)
      if (typeof visibleMonth !== 'string') throw invalid('Alege o dată sau o lună validă.')
      const dates = monthDates(visibleMonth)
      const first = dates[0]
      const last = dates.at(-1)
      return db.transaction(async (tx) => {
        const at = readNow()
        const days = await tx.all('SELECT block_date AS date FROM blocked_days WHERE block_date BETWEEN ? AND ? ORDER BY block_date',
          [first, last])
        const closedDays = days.map((row) => ({ date: row.date }))

        if (date) {
          const isDayBlocked = date.slice(0, 7) === visibleMonth
            ? closedDays.some((row) => row.date === date)
            : Boolean(await dayBlock(tx, date))
          const bookedTimes = new Set((await readBookedTimes(tx, date, date)).map(({ time }) => time))
          const blockedTimes = new Set((await hourBlocks(tx, date)).map(({ time }) => time))
          return { date, slots: slotsForDate(date, at, isDayBlocked, bookedTimes, blockedTimes), closedDays, isDayBlocked }
        }

        const closedDates = new Set(closedDays.map((row) => row.date))
        const bookedTimes = timesByDate(await readBookedTimes(tx, first, last))
        const blockedTimes = timesByDate(await tx.all(`
          SELECT block_date AS date, start_time AS time FROM blocked_slots WHERE block_date BETWEEN ? AND ?`, [first, last]))
        return {
          month: visibleMonth,
          days: dates.map((day) => {
            const isDayBlocked = closedDates.has(day)
            return { date: day, isDayBlocked, slots: slotsForDate(day, at, isDayBlocked, bookedTimes.get(day), blockedTimes.get(day)) }
          }),
          closedDays,
        }
      }, { write: false })
    },

    async getBooking(token) {
      if (!validId(token)) return null
      return db.transaction(async (tx) => {
        const booking = await byToken(tx, token)
        if (!booking) return null
        return bookingDTO(booking, readNow(), Boolean(await dayBlock(tx, booking.date)))
      }, { write: false })
    },

    async createBooking(details) {
      const { serviceId, date, time } = object(details)
      const name = text(details.clientName ?? details.name, 100, 'Introdu un nume de cel mult 100 de caractere.')
      const phone = text(details.clientPhone ?? details.phone, 30, 'Introdu un număr de telefon valid.')
      const notes = text(details.notes, 500, 'Mențiunile pot avea cel mult 500 de caractere.')
      if (!name) throw invalid('Introdu numele pentru programare.')
      if (!/^\+?[\d\s().-]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, ''))) {
        throw invalid('Introdu un număr de telefon valid.')
      }

      return bookingTransaction(async (tx) => {
        const at = readNow()
        const canonicalId = await activeServiceId(tx, serviceId)
        await checkSlot(tx, date, time, at)
        const id = randomUUID()
        const token = randomBytes(24).toString('hex')
        const stamp = new Date(at).toISOString()
        await tx.run(`
          INSERT INTO bookings (id, token, service_id, booking_date, start_time, client_name, client_phone,
            notes, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?)`,
        [id, token, canonicalId, date, time, name, phone, notes, stamp, stamp])
        return bookingDTO(await byId(tx, id), at)
      })
    },

    async cancelByToken(token) {
      checkId(token)
      return db.transaction(async (tx) => {
        const booking = await byToken(tx, token)
        if (!booking) throw missingBooking()
        const at = readNow()
        if (!canSelfCancel(booking, at, Boolean(await dayBlock(tx, booking.date)))) {
          throw storeError(403, 'CANCELLATION_WINDOW', 'Scrie-i frizerului')
        }
        return cancel(tx, booking, at)
      })
    },

    async agenda(date) {
      checkDate(date)
      return db.transaction(async (tx) => {
        const at = readNow()
        const day = await dayBlock(tx, date)
        const isDayBlocked = Boolean(day)
        const rows = await tx.all(`${BOOKINGS_QUERY} WHERE b.booking_date = ? ORDER BY b.start_time, b.created_at, b.id`, [date])
        const bookings = rows.map((row) => bookingDTO(row, at, isDayBlocked))
        const hours = await hourBlocks(tx, date)
        const blockedSlots = []
        for (const hour of hours) blockedSlots.push(await blockDTO(tx, hour, true))
        const active = bookings.filter(({ status }) => status === 'confirmed')
        return {
          bookings,
          closedDays: day ? [await blockDTO(tx, day)] : [],
          blockedSlots,
          slots: slotsForDate(date, at, isDayBlocked,
            new Set(active.map(({ time }) => time)), new Set(hours.map(({ time }) => time))),
          isDayBlocked,
          activeCount: active.length,
          occupiedHours: active.reduce((sum, { service }) => sum + service.durationMinutes / 60, 0),
          estimatedRevenue: active.reduce((sum, { service }) => sum + service.price, 0),
        }
      }, { write: false })
    },

    async updateBooking(id, changes) {
      object(changes)
      checkId(id)
      return bookingTransaction(async (tx) => {
        const current = await byId(tx, id)
        if (!current) throw missingBooking()
        const at = readNow()
        const requestedService = changes.serviceId === undefined ? current.serviceId : canonicalServiceId(changes.serviceId)
        const serviceId = requestedService === current.serviceId
          ? current.serviceId
          : await activeServiceId(tx, requestedService)
        const date = changes.date === undefined ? current.date : changes.date
        const time = changes.time === undefined ? current.time : changes.time
        const status = changes.status === undefined ? current.status : statusValue(changes.status)
        const notes = changes.notes === undefined
          ? current.notes
          : text(changes.notes, 500, 'Mențiunile pot avea cel mult 500 de caractere.')
        const moved = date !== current.date || time !== current.time
        const reactivated = status === 'confirmed' && current.status === 'cancelled'
        if (moved || reactivated) await checkSlot(tx, date, time, at, id)
        const keepBlock = status === 'cancelled' && !moved
        await tx.run(`
          UPDATE bookings SET service_id = ?, booking_date = ?, start_time = ?, notes = ?, status = ?, updated_at = ?,
            closed_by_day_id = ?, closed_by_slot_id = ? WHERE id = ?`,
        [serviceId, date, time, notes, status, new Date(at).toISOString(),
          keepBlock ? current.closedByDayId : null, keepBlock ? current.closedBySlotId : null, id])
        return bookingDTO(await byId(tx, id), at, Boolean(await dayBlock(tx, date)))
      })
    },

    async cancelBooking(id) {
      checkId(id)
      return db.transaction(async (tx) => {
        const booking = await byId(tx, id)
        if (!booking) throw missingBooking()
        return cancel(tx, booking, readNow())
      })
    },

    async closures() {
      return db.transaction(async (tx) => {
        const days = await tx.all(`${DAY_QUERY} ORDER BY block_date`)
        const closedDays = []
        for (const day of days) closedDays.push(await blockDTO(tx, day))
        return { closedDays }
      }, { write: false })
    },

    async previewClosures(dates) {
      return db.transaction(async (tx) => {
        const at = readNow()
        const affected = []
        for (const date of checkClosureDates(dates, at)) {
          affected.push(...(await affectedForDate(tx, date, at)).map((booking) => affectedContact(booking)))
        }
        return { count: affected.length, affected }
      }, { write: false })
    },

    async closeDays(dates, reason) {
      const savedReason = text(reason, 250, 'Motivul poate avea cel mult 250 de caractere.')
      return db.transaction(async (tx) => {
        const at = readNow()
        const stamp = new Date(at).toISOString()
        const blocks = []
        for (const date of checkClosureDates(dates, at)) {
          const existing = await dayBlock(tx, date)
          if (existing) {
            blocks.push(await blockDTO(tx, existing))
          } else {
            const affected = (await affectedForDate(tx, date, at)).map((booking) => affectedContact(booking))
            blocks.push(await persistBlock(tx, date, null, savedReason, stamp, affected))
          }
        }
        return blocks
      })
    },

    async releaseDay(date, contacts = [], reason, confirmedClientIds = []) {
      checkDate(date)
      const savedReason = text(reason, 250, 'Motivul poate avea cel mult 250 de caractere.')
      return db.transaction(async (tx) => {
        const existing = await dayBlock(tx, date)
        if (existing) return blockDTO(tx, existing)
        const at = readNow()
        checkClosureDates([date], at)
        const candidates = (await affectedForDate(tx, date, at)).map((booking) => affectedContact(booking))
        const affected = acknowledge(candidates, contacts, confirmedClientIds)
        return persistBlock(tx, date, null, savedReason, new Date(at).toISOString(), affected)
      })
    },

    async releaseHours(date, times, contacts = [], reason, confirmedClientIds = []) {
      checkDate(date)
      const savedReason = text(reason, 250, 'Motivul poate avea cel mult 250 de caractere.')
      const workingTimes = schedule(date)
      const invalidHours = 'Alege cel puțin o oră viitoare din programul zilei.'
      if (!Array.isArray(times) || !times.length || times.some((time) => !workingTimes.includes(time))) {
        throw invalid(invalidHours)
      }
      const selectedTimes = [...new Set(times)].sort()

      return db.transaction(async (tx) => {
        const at = readNow()
        if (selectedTimes.some((time) => appointmentTimestamp(date, time) <= at)) throw invalid(invalidHours)
        if (await dayBlock(tx, date)) {
          throw storeError(409, 'DAY_CLOSED', 'Ziua este deja indisponibilă în calendar.')
        }
        const stamp = new Date(at).toISOString()
        const existing = new Map((await hourBlocks(tx, date)).map((block) => [block.time, block]))
        const newTimes = new Set(selectedTimes.filter((time) => !existing.has(time)))
        const candidates = (await affectedForDate(tx, date, at))
          .filter((booking) => newTimes.has(booking.time))
          .map((booking) => affectedContact(booking, true))
        const affected = acknowledge(candidates, contacts, confirmedClientIds, true)
        const blocks = []
        for (const time of selectedTimes) {
          const block = existing.get(time)
          const contactsForHour = affected.filter((contact) => contact.time === time)
          blocks.push(block
            ? await blockDTO(tx, block, true)
            : await persistBlock(tx, date, time, savedReason, stamp, contactsForHour))
        }
        return blocks
      })
    },

    async reopenDay(date) {
      checkDate(date)
      return db.transaction(async (tx) => {
        await tx.run('DELETE FROM blocked_days WHERE block_date = ?', [date])
        return date
      })
    },

    async reopenHour(date, time) {
      checkDate(date)
      if (!schedule(date).includes(time)) throw invalid('Alege o oră din programul zilei.')
      return db.transaction(async (tx) => {
        await tx.run('DELETE FROM blocked_slots WHERE block_date = ? AND start_time = ?', [date, time])
        return time
      })
    },

    async updateNotification(id, changes) {
      const { date, notified } = object(changes)
      const message = changes.notificationMessage === undefined ? changes.message : changes.notificationMessage
      if (date !== undefined) checkDate(date)
      checkNotificationMessage(message)
      if (notified !== undefined && typeof notified !== 'boolean') throw invalid('Starea notificării este invalidă.')
      if (message === undefined && notified === undefined) throw invalid('Trimite un mesaj sau starea notificării.')
      checkId(id)
      return db.transaction(async (tx) => {
        const current = await byId(tx, id)
        if (!current || (date !== undefined && current.date !== date)) throw missingBooking()
        await tx.run('UPDATE bookings SET notification_message = ?, notified = ?, updated_at = ? WHERE id = ?',
          [message ?? current.notificationMessage, notified ?? Boolean(current.notified), new Date(readNow()).toISOString(), id])
        const updated = await byId(tx, id)
        return { ...savedContact(updated, Boolean(updated.closedBySlotId)), notificationMessage: updated.notificationMessage }
      })
    },

    async close() {
      return db.close()
    },
  }
}
