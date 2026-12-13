import { mkdirSync, readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const sqliteSchema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')
const legacyMigration = readFileSync(new URL('./migrate-sqlite-v1.sql', import.meta.url), 'utf8')
const sqliteCatalogMigration = readFileSync(new URL('./migrate-sqlite-catalog.sql', import.meta.url), 'utf8')
const postgresSchema = readFileSync(new URL('./schema.postgresql.sql', import.meta.url), 'utf8')
const sqliteQueues = new Map()
const postgresWriteLock = [4_826_295, 15_406_786]

function sqliteParams(params) {
  return params.map((value) => typeof value === 'boolean' ? Number(value) : value)
}

function sqliteAdapter(db) {
  return {
    get: (sql, params = []) => db.prepare(sql).get(...sqliteParams(params)),
    all: (sql, params = []) => db.prepare(sql).all(...sqliteParams(params)),
    run: (sql, params = []) => ({ changes: db.prepare(sql).run(...sqliteParams(params)).changes }),
  }
}

function initializeSqlite(db) {
  // The catalog rebuild replaces a referenced table without removing its bookings.
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = OFF')
  db.exec('BEGIN IMMEDIATE')
  try {
    const columns = db.prepare('PRAGMA table_info(bookings)').all()
    const legacy = columns.some(({ name }) => name === 'date')
      && !columns.some(({ name }) => name === 'booking_date')
    if (legacy) {
      db.exec('ALTER TABLE bookings RENAME TO bookings_legacy_v1')
      db.exec('ALTER TABLE schedule_blocks RENAME TO schedule_blocks_legacy_v1')
      db.exec('ALTER TABLE closure_contacts RENAME TO closure_contacts_legacy_v1')
    }

    const services = db.prepare('PRAGMA table_info(services)').all()
    const catalogUpgrade = services.length > 0 && !services.some(({ name }) => name === 'display_order')
    if (catalogUpgrade) db.exec(sqliteCatalogMigration)

    db.exec(sqliteSchema)
    if (legacy) db.exec(legacyMigration)
    if ((legacy || catalogUpgrade) && db.prepare('PRAGMA foreign_key_check').get()) {
      throw new Error('Migrarea bazei SQLite a detectat referințe invalide.')
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  } finally {
    db.exec('PRAGMA foreign_keys = ON')
  }
}

function sqlitePath(path) {
  if (path === ':memory:') return path
  const filename = resolve(path)
  mkdirSync(dirname(filename), { recursive: true, mode: 0o700 })
  try {
    return realpathSync(filename)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return resolve(realpathSync(dirname(filename)), basename(filename))
  }
}

function acquireSqliteQueue(path) {
  const entry = sqliteQueues.get(path) ?? { tail: Promise.resolve(), count: 0 }
  entry.count += 1
  if (path !== ':memory:') sqliteQueues.set(path, entry)
  return entry
}

function releaseSqliteQueue(path, entry) {
  entry.count -= 1
  if (!entry.count) sqliteQueues.delete(path)
}

async function openSqlite(dbPath) {
  const path = sqlitePath(dbPath)
  const queue = acquireSqliteQueue(path)
  let db

  function enqueue(work) {
    const result = queue.tail.then(work)
    queue.tail = result.catch(() => {})
    return result
  }

  try {
    await enqueue(() => {
      db = new DatabaseSync(path)
      initializeSqlite(db)
    })
  } catch (error) {
    db?.close()
    releaseSqliteQueue(path, queue)
    throw error
  }

  const tx = sqliteAdapter(db)
  let closing
  return {
    transaction(work, { write = true } = {}) {
      if (closing) return Promise.reject(new Error('Baza de date este închisă.'))
      return enqueue(async () => {
        db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN')
        try {
          const result = await work(tx)
          db.exec('COMMIT')
          return result
        } catch (error) {
          db.exec('ROLLBACK')
          throw error
        }
      })
    },
    close() {
      closing ??= enqueue(() => {
        try {
          db.close()
        } finally {
          releaseSqliteQueue(path, queue)
        }
      })
      return closing
    },
  }
}

function postgresSql(sql) {
  let index = 0
  // Leave quoted values, quoted identifiers and comments as written.
  const quotedOrParameter = /--[^\r\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|(\$(?:[a-zA-Z_]\w*)?\$)[\s\S]*?\1|\?/g
  return sql.replace(quotedOrParameter, (token) => token === '?' ? '$' + (++index) : token)
}

function postgresAdapter(client) {
  async function query(sql, params) {
    return client.query(postgresSql(sql), params)
  }
  return {
    get: async (sql, params = []) => (await query(sql, params)).rows[0],
    all: async (sql, params = []) => (await query(sql, params)).rows,
    run: async (sql, params = []) => ({ changes: (await query(sql, params)).rowCount }),
  }
}

async function openPostgres(databaseUrl) {
  const { default: pg } = await import('pg')
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    types: {
      getTypeParser(type, format) {
        if (format !== 'binary') {
          if (type === 1082) return (value) => value // calendar date
          if (type === 1184) return (value) => new Date(value).toISOString()
        }
        return pg.types.getTypeParser(type, format)
      },
    },
  })
  pool.on('error', (issue) => {
    console.error('Conexiunea PostgreSQL inactivă s-a închis (' + (issue.code || 'EROARE') + ').')
  })

  async function transaction(work, { write = true } = {}) {
    const client = await pool.connect()
    let open = false
    let discard = false
    try {
      await client.query(write ? 'BEGIN ISOLATION LEVEL READ COMMITTED' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
      open = true
      await client.query("SET LOCAL DateStyle TO 'ISO, YMD'; SET LOCAL TIME ZONE 'UTC'")
      if (write) await client.query('SELECT pg_advisory_xact_lock($1, $2)', postgresWriteLock)
      const result = await work(postgresAdapter(client))
      await client.query('COMMIT')
      open = false
      return result
    } catch (error) {
      if (open) {
        try {
          await client.query('ROLLBACK')
        } catch {
          discard = true
        }
      }
      throw error
    } finally {
      client.release(discard)
    }
  }

  try {
    await transaction((tx) => tx.run(postgresSchema))
  } catch (error) {
    await pool.end()
    throw error
  }
  return { transaction, close: () => pool.end() }
}

export function openDatabase({ dbPath = ':memory:', databaseUrl } = {}) {
  return databaseUrl ? openPostgres(databaseUrl) : openSqlite(dbPath)
}
