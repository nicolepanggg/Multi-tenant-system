import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { config } from '../../config.js'
import { createDatabase } from '../../db/database.js'
import { SQLITE_DATABASE_SCHEMA } from '../../db/schema.js'

// Only repair empty legacy template tables; never discard existing template data.
export const repairEmptyTemplateTables = (db) => db.transaction(async (tx) => {
  const tables = ['role_templates', 'school_templates', 'templates']
  for (const table of tables) {
    const exists = await tx.get("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", table)
    if (exists && (await tx.get(`SELECT COUNT(*) AS count FROM ${table}`)).count) {
      throw new Error(`${table} contains data; manual migration required. No changes made.`)
    }
  }
  for (const table of tables) await tx.run(`DROP TABLE IF EXISTS ${table}`)
  for (const table of [...tables].reverse()) {
    await tx.run(SQLITE_DATABASE_SCHEMA.tables.find(sql => sql.includes(`EXISTS ${table} (`)))
  }
  if ((await tx.all('PRAGMA foreign_key_check')).length) throw new Error('Foreign key check failed')
})

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const database = createDatabase(config)
  try {
    const backup = `${resolve(config.sqlitePath)}.backup-templates-${Date.now()}`
    await database.db.run('VACUUM INTO ?', backup)
    console.log(`Backup saved: ${backup}`)
    await repairEmptyTemplateTables(database.db)
    console.log('Empty template tables repaired. School and account data preserved.')
  } finally { await database.pool.end() }
}
