import { expect, test } from './fixtures.js'

test('Clientul și frizerul au instalări distincte, cu pornire fără token', async ({ page, request }) => {
  for (const [path, role, startUrl] of [['/', 'client', '/#booking'], ['/admin', 'admin', '/admin']]) {
    const rawHtml = await (await request.get(path)).text()
    if (role === 'admin') {
      expect(rawHtml).toContain('href="/admin.webmanifest"')
      expect(rawHtml).toContain('href="/pwa/admin-180.png"')
      expect(rawHtml).toContain('content="Panou Frizer"')
      expect(rawHtml).not.toContain('href="/manifest.webmanifest"')
    }
    await page.goto(path)
    await expect(page.getByTestId(`install-${role}`)).toBeVisible()
    const url = await page.locator('link[rel="manifest"]').getAttribute('href')
    const manifest = await (await request.get(url)).json()
    expect(manifest).toMatchObject({ id: path, start_url: startUrl, scope: path, display: 'standalone' })
    const appleIcon = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')
    expect(appleIcon).toBe(`/pwa/${role}-180.png`)
    for (const { src, sizes } of [...manifest.icons, { src: appleIcon, sizes: '180x180' }]) {
      const response = await request.get(src)
      expect(response.headers()['content-type']).toBe('image/png')
      const png = await response.body()
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(sizes)
    }
    if (role === 'admin') {
      await expect(page.getByTestId('admin-login-form')).toBeVisible()
      await expect(page.getByTestId('admin-dashboard')).toHaveCount(0)
    }
  }
})

test('Rutele /admin livrează direct HTML-ul panoului, fără redirecționare', async ({ request }) => {
  const read = async (path) => {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status(), path).toBe(200)
    return response.text()
  }
  for (const path of ['/admin', '/admin/', '/admin/agenda', '/admin?source=pwa']) {
    const html = await read(path)
    expect(html).toContain('href="/admin.webmanifest"')
    expect(html).toContain('href="/pwa/admin-180.png"')
    expect(html).toContain('content="Panou Frizer"')
    expect(html).not.toContain('href="/manifest.webmanifest"')
  }
  for (const path of ['/', '/programare/token', '/administrator']) {
    const html = await read(path)
    expect(html).toContain('href="/manifest.webmanifest"')
    expect(html).not.toContain('href="/admin.webmanifest"')
  }
})

test('Butonul folosește dialogul nativ și dispare după instalare', async ({ page }) => {
  await page.goto('/')
  const button = page.getByTestId('install-client')
  await expect(button).toBeVisible()
  for (const outcome of ['dismissed', 'accepted']) {
    const deferred = await page.evaluate((outcome) => {
      const event = new Event('beforeinstallprompt', { cancelable: true })
      event.prompt = () => { window.promptCount = (window.promptCount || 0) + 1 }
      event.userChoice = Promise.resolve({ outcome })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }, outcome)
    expect(deferred).toBe(true)
    await button.click()
    await expect(page.getByTestId('install-dialog')).toBeHidden()
    if (outcome === 'dismissed') await expect(button).toBeEnabled()
  }
  await expect(button).toBeHidden()
  expect(await page.evaluate(() => window.promptCount)).toBe(2)
})

test('Pe iPhone apar pașii pentru Safari, iar în aplicația instalată butonul dispare', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'iPhone Safari' })
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault()
      event.stopImmediatePropagation()
    })
  })
  for (const [path, role] of [['/', 'client'], ['/admin', 'admin']]) {
    await page.goto(path)
    const button = page.getByTestId(`install-${role}`)
    await button.click()
    const dialog = page.getByTestId('install-dialog')
    await expect(dialog).toContainText('Safari')
    await expect(dialog).toContainText('Adăugați la ecranul principal')
    await dialog.getByTestId('install-close').click()
    await expect(dialog).toBeHidden()
    await expect(button).toBeFocused()
  }
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }))
  await page.goto('/#booking')
  await expect(page.getByTestId('booking-section')).toBeVisible()
  await expect(page.getByTestId('install-client')).toHaveCount(0)
})

test('Offline se ascund orele, iar reconectarea reîncarcă agenda fără date private în cache', async ({
  page, context,
}) => {
  await page.goto('/#booking')
  const slot = page.getByTestId('booking-slot-15:00')
  await slot.click()
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await context.setOffline(true)
  await expect(page.getByTestId('booking-availability-error')).toContainText('offline')
  await expect(slot).toHaveCount(0)
  await expect(page.getByTestId('confirm-booking')).toBeDisabled()
  await context.setOffline(false)
  await expect(slot).toBeEnabled()

  await context.setOffline(true)
  await page.goto('/admin')
  await expect(page.getByTestId('offline-retry')).toBeVisible()
  await expect(page.getByTestId('admin-login-form')).toHaveCount(0)
  await context.setOffline(false)
  await expect(page.getByTestId('admin-login-form')).toBeVisible()
  const paths = await page.evaluate(async () => {
    const cached = []
    for (const name of await caches.keys()) {
      const entries = await (await caches.open(name)).keys()
      cached.push(...entries.map(request => new URL(request.url).pathname))
    }
    return cached
  })
  expect(paths).toEqual(['/offline.html'])
})
