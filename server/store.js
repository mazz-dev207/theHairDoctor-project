import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { appointmentTimestamp, dayOfWeek, formatDate, isDateKey, todayKey } from '../src/lib/dates.js'
import { getService } from '../src/lib/services.js'

const SCHEMA = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')
const BOOKING_FIELDS = 'id, token, service_id AS serviceId, date, time, name, phone, notes, status'
const CONTACT_FIELDS = 'booking_id AS bookingId, service_id AS serviceId, date, time, name, phone, message, notified'
const TWO_HOURS = 2 * 60 * 60 * 1000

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

function missingBooking() {
  return storeError(404, 'BOOKING_NOT_FOUND', 'Programarea nu a fost găsită.')
}

function validDate(date) {
  return typeof date === 'string' && isDateKey(date)
}

function checkDate(date) {
  if (!validDate(date)) throw invalid('Alege o dată validă.')
}

function checkService(serviceId) {
  if (!getService(serviceId)) throw invalid('Alege un serviciu pentru programare.')
}

function text(value, limit, message) {
  if (value === undefined) return ''
  if (typeof value !== 'string' || value.trim().length > limit) throw invalid(message)
  return value.trim()
}

function object(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid('Datele trimise sunt invalide.')
  return value
}

function schedule(date) {
  const weekday = dayOfWeek(date)
  const openingHour = weekday === 0 || weekday === 6 ? 9 : 13
  return Array.from({ length: 20 - openingHour }, (_, index) =>
    `${String(openingHour + index).padStart(2, '0')}:00`)
}

function canSelfCancel(booking, now) {
  return booking.status === 'confirmed' && appointmentTimestamp(booking.date, booking.time) - now > TWO_HOURS
}

function bookingDTO(booking, now) {
  return { ...booking, canSelfCancel: canSelfCancel(booking, now) }
}

function contactDTO(row) {
  return { ...row, notified: Boolean(row.notified) }
}

function affectedContact(booking, hourOnly = false) {
  const { id: bookingId, serviceId, date, time, name, phone } = booking
  const when = `din data de ${formatDate(date)}`
  const cancellation = hourOnly
    ? `programarea ta la The HairDoctor ${when}, de la ora ${time}, a fost anulată`
    : `programul The HairDoctor ${when} (ora ${time}) a fost anulat`
  const message = `Salut ${name}, din motive neprevăzute ${cancellation}. Te rog să-mi scrii aici ca să găsim o altă zi potrivită pentru tunsoare!`
  return { bookingId, serviceId, date, time, name, phone, message, notified: false }
}

function acknowledge(affected, contacts, hourOnly = false) {
  if (!Array.isArray(contacts)) throw invalid('Lista clienților notificați este invalidă.')
  const byBooking = new Map(contacts.map((contact) => {
    object(contact)
    return [contact.bookingId, contact]
  }))
  const missing = affected.some((current) => {
    const acknowledgement = byBooking.get(current.bookingId)
    return acknowledgement?.time !== current.time || acknowledgement?.serviceId !== current.serviceId
  })
  if (missing) {
    const operation = hourOnly ? 'a elibera orele selectate' : 'a elibera ziua'
    throw storeError(409, 'CONTACT_REQUIRED',
      `Mai sunt clienți care trebuie marcați ca notificați înainte de ${operation}.`, affected)
  }
  return affected.map((current) => {
    const { message } = byBooking.get(current.bookingId)
    return { ...current, message: typeof message === 'string' ? message : current.message, notified: true }
  })
}

export function createStore(dbPath = ':memory:', { now = Date.now } = {}) {
  const db = new DatabaseSync(dbPath)

  function transaction(operation, write = true) {
    db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN')
    try {
      const result = operation()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  try {
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON')
    transaction(() => db.exec(SCHEMA))
  } catch (error) {
    db.close()
    throw error
  }

  const byId = db.prepare(`SELECT ${BOOKING_FIELDS} FROM bookings WHERE id = ?`)
  const byToken = db.prepare(`SELECT ${BOOKING_FIELDS} FROM bookings WHERE token = ?`)
  const dayBookings = db.prepare(`SELECT ${BOOKING_FIELDS} FROM bookings WHERE date = ? ORDER BY time, id`)
  const futureCandidates = db.prepare(`
    SELECT ${BOOKING_FIELDS} FROM bookings WHERE date = ? AND status = 'confirmed' ORDER BY time, id
  `)
  const insertBooking = db.prepare(`
    INSERT INTO bookings (id, token, service_id, date, time, name, phone, notes, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'confirmed')
  `)
  const editBooking = db.prepare('UPDATE bookings SET service_id = ?, date = ?, time = ?, notes = ? WHERE id = ?')
  const markCancelled = db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?")
  const activeDay = db.prepare(`
    SELECT id, date, reason FROM schedule_blocks WHERE date = ? AND time IS NULL AND reopened_at IS NULL
  `)
  const activeDays = db.prepare(`
    SELECT id, date, reason FROM schedule_blocks WHERE time IS NULL AND reopened_at IS NULL ORDER BY date
  `)
  const activeHours = db.prepare(`
    SELECT id, date, time FROM schedule_blocks WHERE date = ? AND time IS NOT NULL AND reopened_at IS NULL ORDER BY time
  `)
  const publicClosedDays = db.prepare(`
    SELECT date FROM schedule_blocks
    WHERE date >= ? AND date <= ? AND time IS NULL AND reopened_at IS NULL
    ORDER BY date
  `)
  const insertBlock = db.prepare(`
    INSERT INTO schedule_blocks (date, time, reason, created_at) VALUES (?, ?, ?, ?) RETURNING id
  `)
  const reopenDayBlock = db.prepare(`
    UPDATE schedule_blocks SET reopened_at = ? WHERE date = ? AND time IS NULL AND reopened_at IS NULL
  `)
  const reopenHourBlock = db.prepare(`
    UPDATE schedule_blocks SET reopened_at = ? WHERE date = ? AND time = ? AND reopened_at IS NULL
  `)
  const getContacts = db.prepare(`SELECT ${CONTACT_FIELDS} FROM closure_contacts WHERE block_id = ? ORDER BY time, booking_id`)
  const insertContact = db.prepare(`
    INSERT INTO closure_contacts (block_id, booking_id, service_id, date, time, name, phone, message, notified)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const getContact = db.prepare(`
    SELECT contacts.*
    FROM closure_contacts AS contacts JOIN schedule_blocks AS blocks ON blocks.id = contacts.block_id
    WHERE contacts.booking_id = ? AND contacts.date = ? AND blocks.reopened_at IS NULL
  `)
  const saveContact = db.prepare('UPDATE closure_contacts SET message = ?, notified = ? WHERE block_id = ? AND booking_id = ?')
  const contactByBlock = db.prepare(`SELECT ${CONTACT_FIELDS} FROM closure_contacts WHERE block_id = ? AND booking_id = ?`)

  function slots(date, at, ignoreId) {
    const dayIsClosed = Boolean(activeDay.get(date))
    const blockedTimes = new Set(activeHours.all(date).map(({ time }) => time))
    const bookedTimes = new Set(futureCandidates.all(date).filter(({ id }) => id !== ignoreId).map(({ time }) => time))
    return schedule(date).map((time) => {
      let reason = null
      if (dayIsClosed) reason = 'closed'
      else if (appointmentTimestamp(date, time) <= at) reason = 'past'
      else if (blockedTimes.has(time)) reason = 'blocked'
      else if (bookedTimes.has(time)) reason = 'booked'
      return { time, available: reason === null, reason }
    })
  }

  function checkSlot(date, time, at, ignoreId) {
    checkDate(date)
    if (!schedule(date).includes(time)) throw invalid('Alege o oră din programul zilei.')
    if (!slots(date, at, ignoreId).some((slot) => slot.time === time && slot.available)) {
      throw storeError(409, 'SLOT_UNAVAILABLE', 'Ora aleasă nu mai este disponibilă. Alege o altă oră.')
    }
  }

  function dayDTO({ id, date, reason }) {
    return { date, reason, affected: getContacts.all(id).map(contactDTO) }
  }

  function hourDTO({ id, date, time }) {
    return { date, time, affected: getContacts.all(id).map(contactDTO) }
  }

  function affectedForDate(date, at) {
    return futureCandidates.all(date).filter((booking) => appointmentTimestamp(date, booking.time) > at)
  }

  function storeBlock(date, time, reason, at, affected) {
    const { id } = insertBlock.get(date, time, reason, at)
    for (const contact of affected) {
      insertContact.run(
        id, contact.bookingId, contact.serviceId, contact.date, contact.time,
        contact.name, contact.phone, contact.message, Number(contact.notified),
      )
      markCancelled.run(contact.bookingId)
    }
  }

  function checkClosureDates(dates, at) {
    const today = todayKey(at)
    if (!Array.isArray(dates) || !dates.length || dates.some((date) => !validDate(date) || date < today)) {
      throw invalid('Alege cel puțin o zi din prezent sau viitor.')
    }
    return [...new Set(dates)].sort()
  }

  function cancel(booking, at) {
    if (booking.status !== 'cancelled') markCancelled.run(booking.id)
    return bookingDTO({ ...booking, status: 'cancelled' }, at)
  }

  return {
    availability(date, month) {
      checkDate(date)
      const visibleMonth = month ?? date.slice(0, 7)
      if (typeof visibleMonth !== 'string' || !isDateKey(`${visibleMonth}-01`)) throw invalid('Alege o lună validă.')
      return transaction(() => ({
        date,
        slots: slots(date, now()),
        closedDays: publicClosedDays.all(`${visibleMonth}-01`, `${visibleMonth}-31`).map(({ date }) => ({ date })),
      }), false)
    },

    getBooking(token) {
      if (typeof token !== 'string' || !token) return null
      const booking = byToken.get(token)
      return booking ? bookingDTO(booking, now()) : null
    },

    createBooking(details) {
      const { serviceId, date, time } = object(details)
      const name = text(details.name, 100, 'Introdu un nume de cel mult 100 de caractere.')
      const phone = text(details.phone, 30, 'Introdu un număr de telefon valid.')
      const notes = text(details.notes, 500, 'Mențiunile pot avea cel mult 500 de caractere.')
      checkService(serviceId)
      if (!name) throw invalid('Introdu numele pentru programare.')
      if (!/^\+?[\d\s().-]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, ''))) {
        throw invalid('Introdu un număr de telefon valid.')
      }

      return transaction(() => {
        const at = now()
        checkSlot(date, time, at)
        const id = randomUUID()
        const token = randomBytes(24).toString('hex')
        insertBooking.run(id, token, serviceId, date, time, name, phone, notes)
        return bookingDTO(byId.get(id), at)
      })
    },

    cancelByToken(token) {
      if (typeof token !== 'string' || !token) throw missingBooking()
      return transaction(() => {
        const booking = byToken.get(token)
        if (!booking) throw missingBooking()
        const at = now()
        if (booking.status !== 'cancelled' && !canSelfCancel(booking, at)) {
          throw storeError(409, 'CANCELLATION_WINDOW', 'Pentru această programare, scrie-i frizerului.')
        }
        return cancel(booking, at)
      })
    },

    agenda(date) {
      checkDate(date)
      return transaction(() => {
        const at = now()
        const day = activeDay.get(date)
        return {
          bookings: dayBookings.all(date).map((booking) => bookingDTO(booking, at)),
          closedDays: day ? [dayDTO(day)] : [],
          blockedSlots: activeHours.all(date).map(hourDTO),
          slots: slots(date, at),
        }
      }, false)
    },

    updateBooking(id, changes) {
      object(changes)
      if (typeof id !== 'string' || !id) throw missingBooking()
      return transaction(() => {
        const current = byId.get(id)
        if (!current) throw missingBooking()
        if (current.status === 'cancelled') {
          throw storeError(409, 'BOOKING_CANCELLED', 'O programare anulată nu poate fi modificată.')
        }
        const at = now()
        const serviceId = changes.serviceId === undefined ? current.serviceId : changes.serviceId
        const date = changes.date === undefined ? current.date : changes.date
        const time = changes.time === undefined ? current.time : changes.time
        const notes = changes.notes === undefined
          ? current.notes
          : text(changes.notes, 500, 'Mențiunile pot avea cel mult 500 de caractere.')
        checkService(serviceId)
        if (date !== current.date || time !== current.time) checkSlot(date, time, at, id)
        editBooking.run(serviceId, date, time, notes, id)
        return bookingDTO(byId.get(id), at)
      })
    },

    cancelBooking(id) {
      if (typeof id !== 'string' || !id) throw missingBooking()
      return transaction(() => {
        const booking = byId.get(id)
        if (!booking) throw missingBooking()
        return cancel(booking, now())
      })
    },

    closures() {
      return transaction(() => ({ closedDays: activeDays.all().map(dayDTO) }), false)
    },

    previewClosures(dates) {
      return transaction(() => {
        const at = now()
        const affected = checkClosureDates(dates, at)
          .flatMap((date) => affectedForDate(date, at).map((booking) => affectedContact(booking)))
        return { count: affected.length, affected }
      }, false)
    },

    closeDays(dates, reason) {
      const savedReason = text(reason, 250, 'Motivul poate avea cel mult 250 de caractere.')
      return transaction(() => {
        const at = now()
        return checkClosureDates(dates, at).map((date) => {
          const existing = activeDay.get(date)
          if (existing) return dayDTO(existing)
          const affected = affectedForDate(date, at).map((booking) => affectedContact(booking))
          storeBlock(date, null, savedReason, at, affected)
          return { date, reason: savedReason, affected }
        })
      })
    },

    releaseDay(date, contacts = []) {
      checkDate(date)
      return transaction(() => {
        const existing = activeDay.get(date)
        if (existing) return dayDTO(existing)
        const at = now()
        checkClosureDates([date], at)
        const affected = acknowledge(affectedForDate(date, at).map((booking) => affectedContact(booking)), contacts)
        storeBlock(date, null, '', at, affected)
        return { date, reason: '', affected }
      })
    },

    releaseHours(date, times, contacts = []) {
      checkDate(date)
      const workingTimes = schedule(date)
      const invalidHours = 'Alege cel puțin o oră viitoare din programul zilei.'
      if (!Array.isArray(times) || !times.length || times.some((time) => !workingTimes.includes(time))) {
        throw invalid(invalidHours)
      }
      const selectedTimes = [...new Set(times)].sort()

      return transaction(() => {
        const at = now()
        if (selectedTimes.some((time) => appointmentTimestamp(date, time) <= at)) throw invalid(invalidHours)
        if (activeDay.get(date)) {
          throw storeError(409, 'DAY_CLOSED', 'Ziua este deja indisponibilă în calendar.')
        }
        const existing = new Map(activeHours.all(date).map((block) => [block.time, block]))
        const newTimes = new Set(selectedTimes.filter((time) => !existing.has(time)))
        const candidates = affectedForDate(date, at)
          .filter((booking) => newTimes.has(booking.time))
          .map((booking) => affectedContact(booking, true))
        const affected = acknowledge(candidates, contacts, true)
        return selectedTimes.map((time) => {
          if (existing.has(time)) return hourDTO(existing.get(time))
          const contactsForHour = affected.filter((contact) => contact.time === time)
          storeBlock(date, time, '', at, contactsForHour)
          return { date, time, affected: contactsForHour }
        })
      })
    },

    reopenDay(date) {
      checkDate(date)
      return transaction(() => {
        reopenDayBlock.run(now(), date)
        return date
      })
    },

    reopenHour(date, time) {
      checkDate(date)
      if (!schedule(date).includes(time)) throw invalid('Alege o oră din programul zilei.')
      return transaction(() => {
        reopenHourBlock.run(now(), date, time)
        return time
      })
    },

    updateNotification(id, changes) {
      const { date, message, notified } = object(changes)
      checkDate(date)
      if (message !== undefined && typeof message !== 'string') throw invalid('Mesajul trebuie să fie text.')
      if (notified !== undefined && typeof notified !== 'boolean') throw invalid('Starea notificării este invalidă.')
      if (typeof id !== 'string' || !id) throw missingBooking()
      return transaction(() => {
        const current = getContact.get(id, date)
        if (!current) {
          throw storeError(404, 'NOTIFICATION_NOT_FOUND', 'Clientul nu mai apare în lista zilei indisponibile.')
        }
        saveContact.run(message ?? current.message, Number(notified ?? current.notified), current.block_id, id)
        return contactDTO(contactByBlock.get(current.block_id, id))
      })
    },

    close() {
      db.close()
    },
  }
}
