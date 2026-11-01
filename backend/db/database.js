import { createSqliteDatabase } from './sqlite.js'
import { config } from '../config.js'
import { SQLITE_DATABASE_SCHEMA } from './schema.js'
import { hasLegacyTemplateGrants, migrateTemplateGrants } from './template-migration.js'

export const createDatabase = (options = config) => createSqliteDatabase(options.sqlitePath)

export const initializeDatabase = async ({ db }) => {
  const schema = SQLITE_DATABASE_SCHEMA
  if (await hasLegacyTemplateGrants(db)) {
    const main = (await db.all('PRAGMA database_list')).find(database => database.name === 'main')
    if (main?.file) {
      const backup = `${main.file}.backup-grants-${Date.now()}`
      await db.run('VACUUM INTO ?', backup)
      console.log(`Template migration backup saved: ${backup}`)
    }
  }
  await db.transaction(async (transactionDb) => {
    for (const sql of schema.tables) await transactionDb.run(sql)
    await migrateTemplateGrants(transactionDb)
    const roleColumns = await transactionDb.all('PRAGMA table_info(roles)')
    if (!roleColumns.some(column => column.name === 'role_name_chi')) {
      await transactionDb.run('ALTER TABLE roles ADD COLUMN role_name_chi TEXT')
    }
    const userColumns = await transactionDb.all('PRAGMA table_info(users)')
    if (!userColumns.some(column => column.name === 'session_version')) {
      await transactionDb.run('ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0')
    }
    for (const sql of schema.indexes) await transactionDb.run(sql)
    await schema.seeds(transactionDb)
  })
}
