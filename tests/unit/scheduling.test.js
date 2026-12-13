import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createStore } from '../../server/store.js'

const weekday = '2026-06-08'
const weekdayHours = ['13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00']
const weekendHours = ['09:00', '10:00', '11:00', '12:00', ...weekdayHours]
const minute = 60_000
let store
let now

beforeEach(async () => {
  now = Date.parse('2026-06-07T05:00:00Z')
  store = await createStore(':memory:', { now: () => now })
})

afterEach(async () => {
  await store?.close()
})

function available(hours) {
  return hours.map((time) => ({ time, available: true, reason: null }))
}

describe('intervalele orare ale salonului', () => {
  it.each([
    ['2026-06-08', weekdayHours],
    ['2026-06-12', weekdayHours],
    ['2026-06-13', weekendHours],
    ['2026-06-14', weekendHours],
  ])('oferă programul corect pentru %s', async (date, hours) => {
    expect((await store.availability(date)).slots).toEqual(available(hours))
  })

  it('consideră indisponibile orele trecute și începutul exact al intervalului', async () => {
    now = Date.parse('2026-06-08T11:00:00Z') // 14:00 în București
    expect((await store.availability(weekday)).slots).toEqual([
      { time: '13:00', available: false, reason: 'past' },
      { time: '14:00', available: false, reason: 'past' },
      ...available(weekdayHours.slice(2)),
    ])
    expect((await store.availability('2026-06-07')).slots.every((slot) => slot.reason === 'past')).toBe(true)
  })

  it.each([
    ['2026-03-29', '2026-03-29T06:00:00Z'],
    ['2026-10-25', '2026-10-25T07:00:00Z'],
  ])('aplică schimbarea orei de vară la intervalul de deschidere %s', async (date, openingUtc) => {
    now = Date.parse(openingUtc) - 1
    expect((await store.availability(date)).slots[0]).toEqual(available(['09:00'])[0])
    now += 1
    expect((await store.availability(date)).slots[0]).toEqual({ time: '09:00', available: false, reason: 'past' })
  })

  it('blochează numai orele alese și păstrează blocajele individuale la redeschiderea zilei', async () => {
    await store.releaseHours(weekday, ['15:00', '17:00'])
    const blockedHours = weekdayHours.map((time) => ['15:00', '17:00'].includes(time)
      ? { time, available: false, reason: 'blocked' }
      : { time, available: true, reason: null })
    expect((await store.availability(weekday)).slots).toEqual(blockedHours)

    await store.releaseDay(weekday)
    expect(await store.availability(weekday)).toMatchObject({
      isDayBlocked: true,
      closedDays: [{ date: weekday }],
      slots: weekdayHours.map((time) => ({ time, available: false, reason: 'closed' })),
    })

    await store.reopenDay(weekday)
    expect((await store.availability(weekday)).slots).toEqual(blockedHours)
    await store.reopenHour(weekday, '15:00')
    expect((await store.availability(weekday)).slots).toEqual(blockedHours.map((slot) => slot.time === '15:00'
      ? { time: '15:00', available: true, reason: null }
      : slot))
  })
})

describe('limita de anulare de către client', () => {
  it.each([
    [121, true],
    [120, false],
    [119, false],
  ])('cu %i minute înainte, anularea permisă este %s', async (minutes, allowed) => {
    const booking = await store.createBooking({
      date: weekday,
      time: '15:00',
      serviceId: 'srv-tuns-45',
      clientName: 'Client test',
      clientPhone: '+40740222333',
    })
    now = Date.parse('2026-06-08T12:00:00Z') - minutes * minute

    expect(await store.getBooking(booking.token)).toMatchObject({ canSelfCancel: allowed })
    if (allowed) {
      expect(await store.cancelByToken(booking.token)).toMatchObject({ status: 'cancelled', canSelfCancel: false })
    } else {
      await expect(store.cancelByToken(booking.token)).rejects.toMatchObject({ status: 403, code: 'CANCELLATION_WINDOW' })
      expect(await store.getBooking(booking.token)).toMatchObject({ status: 'confirmed' })
    }
  })
})
