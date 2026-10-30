import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

export const createSqliteDatabase = (filename) => {
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite')
  if (filename !== ':memory:') mkdirSync(dirname(resolve(filename)), { recursive: true })
  const connection = new DatabaseSync(filename)
  connection.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;')
  const paramsFor = (params) => params.map((value) => typeof value === 'boolean' ? Number(value) : value)
  const client = {
    async all(sql, ...params) {
      return connection.prepare(sql).all(...paramsFor(params))
    },
    async get(sql, ...params) {
      return connection.prepare(sql).get(...paramsFor(params)) ?? null
    },
    async run(sql, ...params) {
      const result = connection.prepare(sql).run(...paramsFor(params))
      return { affectedRows: Number(result.changes), insertId: Number(result.lastInsertRowid) }
    },
  }
  // Serialize public operations so requests cannot enter another request's transaction.
  let queue = Promise.resolve()
  const enqueue = (operation) => {
    const result = queue.then(operation)
    queue = result.catch(() => {})
    return result
  }
  const db = Object.fromEntries(Object.entries(client).map(([name, operation]) => [
    name, (...args) => enqueue(() => operation(...args)),
  ]))
  db.transaction = (callback) => enqueue(async () => {
    connection.exec('BEGIN IMMEDIATE')
    try {
      const result = await callback(client)
      connection.exec('COMMIT')
      return result
    } catch (error) {
      connection.exec('ROLLBACK')
      throw error
    }
  })
  return {
    dialect: 'sqlite', db,
    pool: { end: () => enqueue(() => connection.close()) },
  }
}
