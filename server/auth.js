import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto'

const SESSION_SECONDS = 8 * 60 * 60
const ISSUER = 'the-hairdoctor'
const AUDIENCE = 'the-hairdoctor-admin'
const TOKEN_HEADER = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
const MAX_FAILED_ATTEMPTS = 6
const ATTEMPT_WINDOW_MS = 10 * 60_000
const MAX_TRACKED_ADDRESSES = 1_024

function passwordHash(password) {
  return createHash('sha256').update(password).digest()
}

export function createAdminAuth({ password, secret }) {
  if (typeof password !== 'string' || !password.trim() || password.length > 1_024) {
    throw new Error('Configurează HAIRDOCTOR_ADMIN_PASSWORD cu o parolă sau un PIN.')
  }
  if (typeof secret !== 'string' || Buffer.byteLength(secret) < 32) {
    throw new Error('Configurează HAIRDOCTOR_JWT_SECRET cu minimum 32 de octeți.')
  }

  const expectedPassword = passwordHash(password)
  const attempts = new Map()
  const sign = (message) => createHmac('sha256', secret).update(message).digest()

  function checkPassword(candidate) {
    return timingSafeEqual(expectedPassword, passwordHash(candidate))
  }

  function issueToken() {
    const issued = Math.floor(Date.now() / 1_000)
    const claims = {
      iss: ISSUER,
      aud: AUDIENCE,
      sub: 'admin',
      iat: issued,
      exp: issued + SESSION_SECONDS,
      jti: randomUUID(),
    }
    const payload = Buffer.from(JSON.stringify(claims)).toString('base64url')
    const message = `${TOKEN_HEADER}.${payload}`
    return `${message}.${sign(message).toString('base64url')}`
  }

  function validSession(authorization) {
    const match = typeof authorization === 'string' && authorization.length <= 1_024
      ? /^Bearer ([\w-]+)\.([\w-]+)\.([\w-]{43})$/i.exec(authorization)
      : null
    if (!match) return false
    const [, header, payload, signature] = match
    if (header !== TOKEN_HEADER) return false

    const expected = sign(`${header}.${payload}`)
    const supplied = Buffer.from(signature, 'base64url')
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)
      || supplied.toString('base64url') !== signature) return false

    try {
      const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
      const now = Math.floor(Date.now() / 1_000)
      return claims.iss === ISSUER
        && claims.aud === AUDIENCE
        && claims.sub === 'admin'
        && Number.isSafeInteger(claims.iat)
        && Number.isSafeInteger(claims.exp)
        && claims.iat <= now
        && claims.exp === claims.iat + SESSION_SECONDS
        && claims.exp > now
    } catch {
      return false
    }
  }

  function retryAfter(address, now = Date.now()) {
    const record = attempts.get(address)
    if (!record) return 0
    if (record.expiresAt <= now) {
      attempts.delete(address)
      return 0
    }
    return record.count < MAX_FAILED_ATTEMPTS ? 0 : Math.ceil((record.expiresAt - now) / 1_000)
  }

  function recordFailure(address, now = Date.now()) {
    const record = attempts.get(address)
    if (record?.expiresAt > now) {
      record.count += 1
      return
    }

    if (attempts.size >= MAX_TRACKED_ADDRESSES) {
      for (const [key, entry] of attempts) {
        if (entry.expiresAt <= now) attempts.delete(key)
      }
      if (attempts.size >= MAX_TRACKED_ADDRESSES) {
        attempts.delete(attempts.keys().next().value)
      }
    }
    attempts.set(address, { count: 1, expiresAt: now + ATTEMPT_WINDOW_MS })
  }

  return {
    checkPassword,
    issueToken,
    validSession,
    retryAfter,
    recordFailure,
    clearFailures: (address) => attempts.delete(address),
  }
}
