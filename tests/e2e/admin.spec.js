import { test, expect, FIXED_NOW } from './fixtures.js'

const monday = '2026-07-06'
const tuesday = '2026-07-07'

const publicDay = (page, date) => page.getByTestId(`calendar-day-${date}`)
const publicHour = (page, time) => page.getByTestId(`booking-slot-${time}`)
const adminHour = (dialog, testId, time) =>
  dialog.getByTestId(testId).and(dialog.locator(`[data-time="${time}"]`))

async function seedBooking(request, { date, time, name, phone }) {
  const response = await request.post('/api/bookings', {
    data: { date, time, name, phone, serviceId: 'srv-tuns-45' },
  })
  expect(response.status()).toBe(201)
}

async function logIn(page, password) {
  await page.goto('/admin')
  await page.getByTestId('admin-login-password').fill(password)
  await page.getByTestId('admin-login-submit').click()
  await expect(page.getByTestId('admin-dashboard')).toBeVisible()
}

async function openPublicCalendar(context, date) {
  const visitor = await context.newPage()
  await visitor.clock.install({ time: new Date(FIXED_NOW) })
  await visitor.goto('/#booking')
  await expect(publicDay(visitor, date)).toBeEnabled()
  await publicDay(visitor, date).click()
  return visitor
}

async function refreshPublicCalendar(visitor) {
  await visitor.bringToFront()
  // Trigger the public calendar's normal refresh while leaving its page open.
  await visitor.clock.fastForward(30_001)
}

test('Mutarea unei programări eliberează ora veche și ocupă ora nouă în calendarul public', async ({
  app, context, page, request,
}) => {
  await seedBooking(request, {
    date: monday, time: '15:00', name: 'Andrei Test', phone: '0740123456',
  })

  const visitor = await openPublicCalendar(context, monday)
  await expect(publicHour(visitor, '15:00')).toHaveAccessibleName('15:00, Rezervată')
  await expect(publicHour(visitor, '15:00')).toBeDisabled()
  await expect(publicHour(visitor, '16:00')).toBeEnabled()

  await logIn(page, app.password)
  const booking = page.getByTestId('admin-booking-row').filter({ hasText: 'Andrei Test' })
  await booking.getByTestId('admin-edit-booking').click()
  const dialog = page.getByTestId('admin-booking-dialog')
  await dialog.getByTestId('admin-booking-time').selectOption('16:00')
  await dialog.getByTestId('admin-save-booking').click()
  await expect(dialog).toBeHidden()
  await expect(booking.locator('time')).toHaveAttribute('datetime', '16:00')

  await refreshPublicCalendar(visitor)
  await expect(publicHour(visitor, '15:00')).toBeEnabled()
  await expect(publicHour(visitor, '16:00')).toHaveAccessibleName('16:00, Rezervată')
  await expect(publicHour(visitor, '16:00')).toBeDisabled()
})

test('Eliberează Ziua cere confirmarea contactării fiecărui client și blochează ziua publică', async ({
  app, context, page, request,
}) => {
  await seedBooking(request, {
    date: tuesday, time: '15:00', name: 'Ana Test', phone: '0740123456',
  })
  await seedBooking(request, {
    date: tuesday, time: '16:00', name: 'Mihai Test', phone: '0740123457',
  })

  const visitor = await openPublicCalendar(context, tuesday)
  await expect(publicHour(visitor, '17:00')).toBeEnabled()
  await logIn(page, app.password)
  await page.getByTestId('admin-date-picker').fill(tuesday)
  await expect(page.getByTestId('admin-booking-row')).toHaveCount(2)
  await page.getByTestId('admin-release-day').click()

  const dialog = page.getByTestId('admin-release-dialog')
  const clients = dialog.getByTestId('admin-release-client')
  const ana = clients.filter({ hasText: 'Ana Test' })
  const mihai = clients.filter({ hasText: 'Mihai Test' })
  const confirm = dialog.getByTestId('admin-confirm-release')

  await expect(clients).toHaveCount(2)
  await expect(ana).toContainText('15:00')
  await expect(mihai).toContainText('16:00')
  await expect(ana.getByTestId('admin-release-contacted')).not.toBeChecked()
  await expect(mihai.getByTestId('admin-release-contacted')).not.toBeChecked()
  await expect(confirm).toBeDisabled()

  await ana.getByTestId('admin-release-contacted').check()
  await expect(confirm).toBeDisabled()
  await mihai.getByTestId('admin-release-contacted').check()
  await expect(confirm).toBeEnabled()
  await confirm.click()
  await expect(dialog).toBeHidden()

  await refreshPublicCalendar(visitor)
  await expect(publicDay(visitor, tuesday)).toHaveAttribute('title', 'Zi indisponibilă')
  await expect(publicDay(visitor, tuesday)).toBeDisabled()
  await expect(publicDay(visitor, '2026-07-08')).toBeEnabled()
})

test('Eliberează ore blochează doar intervalele selectate și permite reactivarea individuală', async ({
  app, context, page,
}) => {
  const visitor = await openPublicCalendar(context, tuesday)
  for (const time of ['15:00', '16:00', '17:00']) {
    await expect(publicHour(visitor, time)).toBeEnabled()
  }

  await logIn(page, app.password)
  await page.getByTestId('admin-date-picker').fill(tuesday)
  await page.getByTestId('admin-release-hours').click()
  const dialog = page.getByTestId('admin-release-hours-dialog')
  await expect(dialog.getByTestId('admin-release-hours-date')).toHaveValue(tuesday)

  await adminHour(dialog, 'admin-release-hour', '15:00').click()
  await adminHour(dialog, 'admin-release-hour', '17:00').click()
  await dialog.getByTestId('admin-confirm-release-hours').click()
  await expect(dialog.getByTestId('admin-blocked-hour')).toHaveCount(2)

  await refreshPublicCalendar(visitor)
  for (const time of ['15:00', '17:00']) {
    await expect(publicHour(visitor, time)).toHaveAccessibleName(`${time}, Indisponibilă`)
    await expect(publicHour(visitor, time)).toBeDisabled()
  }
  await expect(publicHour(visitor, '16:00')).toBeEnabled()
  await expect(publicDay(visitor, tuesday)).toBeEnabled()

  const reopened = adminHour(dialog, 'admin-blocked-hour', '15:00')
  await reopened.getByTestId('admin-reopen-hour').click()
  await expect(reopened).toHaveCount(0)
  await expect(dialog.getByTestId('admin-blocked-hour')).toHaveCount(1)

  await refreshPublicCalendar(visitor)
  await expect(publicHour(visitor, '15:00')).toBeEnabled()
  await expect(publicHour(visitor, '16:00')).toBeEnabled()
  await expect(publicHour(visitor, '17:00')).toHaveAccessibleName('17:00, Indisponibilă')
  await expect(publicHour(visitor, '17:00')).toBeDisabled()
})
