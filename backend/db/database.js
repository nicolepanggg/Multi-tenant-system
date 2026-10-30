import { createSqliteDatabase } from './sqlite.js'
import { config } from '../config.js'
import { SQLITE_DATABASE_SCHEMA } from './schema.js'

export const createDatabase = (options = config) => createSqliteDatabase(options.sqlitePath)

export const initializeDatabase = async ({ db }) => {
  const schema = SQLITE_DATABASE_SCHEMA
  await db.transaction(async (transactionDb) => {
    for (const sql of schema.tables) await transactionDb.run(sql)
    for (const sql of schema.indexes) await transactionDb.run(sql)
    await schema.seeds(transactionDb)
  })
}
