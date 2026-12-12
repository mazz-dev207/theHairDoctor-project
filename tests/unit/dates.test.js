import { describe, expect, it } from 'vitest'
import { BUSINESS_TIME_ZONE, appointmentTimestamp, todayKey } from '../../src/lib/dates.js'

describe('calendarul Europe/Bucharest', () => {
  it('schimbă data la miezul nopții în România', () => {
    expect(BUSINESS_TIME_ZONE).toBe('Europe/Bucharest')
    expect(todayKey(Date.parse('2026-01-14T21:59:59Z'))).toBe('2026-01-14')
    expect(todayKey(Date.parse('2026-01-14T22:00:00Z'))).toBe('2026-01-15')
    expect(todayKey(Date.parse('2026-07-14T20:59:59Z'))).toBe('2026-07-14')
    expect(todayKey(Date.parse('2026-07-14T21:00:00Z'))).toBe('2026-07-15')
  })

  it.each([
    ['2026-01-15', '13:00', '2026-01-15T11:00:00Z'],
    ['2026-07-15', '13:00', '2026-07-15T10:00:00Z'],
    ['2026-03-28', '09:00', '2026-03-28T07:00:00Z'],
    ['2026-03-29', '09:00', '2026-03-29T06:00:00Z'],
    ['2026-10-24', '09:00', '2026-10-24T06:00:00Z'],
    ['2026-10-25', '09:00', '2026-10-25T07:00:00Z'],
  ])('convertește intervalul %s %s în %s', (date, time, utc) => {
    expect(appointmentTimestamp(date, time)).toBe(Date.parse(utc))
  })
})
