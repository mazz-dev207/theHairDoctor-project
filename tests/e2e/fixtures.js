import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { join } from 'node:path'
import express from 'express'
import { test as base, expect } from '@playwright/test'
import { createApiApp } from '../../server/index.js'
import { createStore } from '../../server/store.js'

export const FIXED_NOW = Date.parse('2026-07-06T06:00:00Z')

export const test = base.extend({
  app: async ({}, use) => {
    let now = FIXED_NOW
    const store = await createStore(':memory:', { now: () => now })
    const password = randomBytes(12).toString('hex')
    const dist = process.env.HAIRDOCTOR_E2E_DIST
    const app = express()
    const api = createApiApp(store, { password, secret: randomBytes(32).toString('hex') })

    app.use((req, res, next) => {
      if (req.path === '/api' || req.path.startsWith('/api/')) return api(req, res, next)
      next()
    })
    app.use(express.static(dist))
    app.get(/.*/, (_req, res) => res.sendFile(join(dist, 'index.html')))

    const server = app.listen(0, '127.0.0.1')
    try {
      await once(server, 'listening')
      await use({
        password,
        url: `http://127.0.0.1:${server.address().port}`,
        setNow(value) { now = value },
      })
    } finally {
      try {
        if (server.listening) await new Promise((resolve) => server.close(resolve))
      } finally {
        await store.close()
      }
    }
  },
  baseURL: async ({ app }, use) => {
    await use(app.url)
  },
  page: async ({ page }, use) => {
    await page.clock.setFixedTime(new Date(FIXED_NOW))
    await use(page)
  },
})

export { expect }
