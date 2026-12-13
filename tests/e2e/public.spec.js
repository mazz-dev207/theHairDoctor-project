import { readFile } from 'node:fs/promises'
import { expect, test } from './fixtures.js'

const salonDate = '2026-07-06'

async function seedBooking(request, time, clientName) {
  const response = await request.post('/api/bookings', {
    data: {
      serviceId: 'srv-tuns-45',
      date: salonDate,
      time,
      clientName,
      clientPhone: '0712345678',
    },
  })
  expect(response.status()).toBe(201)
  return response.json()
}

test('books a future slot and provides a working management link and calendar event', async ({ page }) => {
  const date = '2026-07-08'
  const time = '16:00'
  const serviceName = 'Tuns'

  await page.goto('/')
  await page.getByTestId('hero-booking').click()
  await expect(page.getByTestId('booking-section')).toBeInViewport()
  await expect(page.getByRole('radiogroup').getByRole('radio')).toHaveCount(4)
  for (const [testId, name, price, duration] of [
    ['service-tuns', 'Tuns', '40 lei', '45 min'],
    ['service-tuns-model', 'Tuns + model', '40 lei', '60 min'],
    ['service-tuns-barba', 'Tuns + barbă', '50 lei', '60 min'],
    ['service-tuns-barba-model', 'Tuns + barbă + model', '50 lei', '60 min'],
  ]) {
    const card = page.getByTestId(testId).locator('..')
    await expect(card).toContainText(name)
    await expect(card).toContainText(price)
    await expect(card).toContainText(duration)
  }
  await page.getByTestId('service-tuns-barba-model').check()
  await expect(page.getByTestId('booking-duration')).toContainText('60 min')
  await page.getByTestId('service-tuns').check()
  await expect(page.getByTestId('booking-duration')).toContainText('45 min')
  await page.getByTestId(`calendar-day-${date}`).click()
  await page.getByTestId(`booking-slot-${time}`).click()
  await page.getByTestId('client-name').fill('Alex Popescu')
  await page.getByTestId('client-phone').fill('0712345678')
  await page.getByTestId('client-notes').fill('Păstrează lungimea de sus.')

  const summary = page.getByTestId('booking-summary')
  await expect(summary).toContainText(serviceName)
  await expect(summary).toContainText('40 lei')
  await expect(summary).toContainText('45 min')
  await expect(summary).toContainText('8 iulie 2026')
  await expect(summary).toContainText(time)
  await page.getByTestId('confirm-booking').click()

  const confirmation = page.getByTestId('booking-confirmation')
  await expect(confirmation).toContainText('Programare confirmată')
  await expect(confirmation).toContainText('Alex Popescu')
  await expect(confirmation).toContainText(serviceName)
  await expect(confirmation).toContainText('45 min')
  await expect(confirmation).toContainText(time)
  await expect(page).toHaveURL(/\/confirmare\/[^/?#]+$/)

  const confirmationUrl = new URL(page.url())
  const token = confirmationUrl.pathname.split('/').at(-1)
  const managementPath = `/programare/${token}`
  const managementUrl = new URL(managementPath, confirmationUrl).href
  const managementLink = page.getByTestId('manage-booking-link')
  await expect(page.getByTestId('booking-link-url')).toHaveValue(managementUrl)
  await expect(managementLink).toHaveAttribute('href', managementPath)

  const downloadStarted = page.waitForEvent('download')
  await page.getByTestId('download-ics').click()
  const download = await downloadStarted
  expect(download.suggestedFilename()).toBe(`the-hairdoctor-${date}.ics`)
  const event = (await readFile(await download.path(), 'utf8')).replace(/\r\n[ \t]/g, '')
  const lines = event.split('\r\n')
  expect(lines).toEqual(expect.arrayContaining([
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'DTSTART:20260708T130000Z',
    'DTEND:20260708T134500Z',
    `SUMMARY:The HairDoctor – ${serviceName}`,
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ]))
  expect(lines).toEqual(expect.arrayContaining([expect.stringMatching(/^UID:.+/)]))

  await managementLink.click()
  await expect(page).toHaveURL(managementUrl)
  const management = page.getByTestId('booking-management')
  await expect(management).toContainText('Alex Popescu')
  await expect(management).toContainText(serviceName)
  await expect(management).toContainText('45 min')
  await expect(management).toContainText(time)
})

test('requires barber contact at the two-hour cutoff and frees an eligible cancelled slot', async ({ app, page, request }) => {
  const near = await seedBooking(request, '13:00', 'Client prag')
  const far = await seedBooking(request, '14:00', 'Client anulare')
  const nearPath = `/programare/${near.token}`
  const cutoff = Date.parse('2026-07-06T08:00:00Z')

  async function setTime(timestamp) {
    app.setNow(timestamp)
    await page.clock.setFixedTime(new Date(timestamp))
  }

  await setTime(cutoff - 1)
  await page.goto(nearPath)
  await expect(page.getByTestId('cancel-booking')).toBeVisible()

  for (const timestamp of [cutoff, cutoff + 1]) {
    await setTime(timestamp)
    await page.reload()
    await expect(page.getByTestId('barber-contact')).toContainText('Scrie-i frizerului')
    await expect(page.getByTestId('cancel-booking')).toHaveCount(0)
    await expect(page.getByTestId('manage-whatsapp')).toHaveAttribute('href', /^https:\/\/wa\.me\//)
    await expect(page.getByTestId('manage-phone')).toHaveAttribute('href', /^tel:/)
  }

  await page.goto('/#booking')
  const freedSlot = page.getByTestId('booking-slot-14:00')
  await expect(freedSlot).toBeDisabled()
  await expect(freedSlot).toHaveAttribute('aria-label', '14:00, Rezervată')

  await page.goto(`/programare/${far.token}`)
  await page.getByTestId('cancel-booking').click()
  await page.getByTestId('confirm-cancel-booking').click()
  await expect(page.getByTestId('booking-management')).toContainText('Programare anulată')

  await page.getByTestId('book-again').click()
  await expect(freedSlot).toBeEnabled()
  await expect(page.getByTestId('booking-slot-13:00')).toBeDisabled()
})
