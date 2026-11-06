import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { config } from '../../config.js'
import { createDatabase } from '../../db/database.js'
import { SQLITE_DATABASE_SCHEMA } from '../../db/schema.js'

// One-time repair for development databases created before school -> schools.
// Legacy school tables remain intact, and roles/users retain their IDs and data.
export const repairSchoolTables = (db) => db.transaction(async (transaction) => {
  const schoolSql = SQLITE_DATABASE_SCHEMA.tables.find((sql) => sql.includes('EXISTS schools ('))
  await transaction.run(schoolSql)
  for (const table of ['school', 'seedSchool']) {
    if (!await transaction.get("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", table)) continue
    const columns = await transaction.all(`PRAGMA table_info(${table})`)
    const status = columns.some(({ name }) => name === 'status') ? 'legacy.status' : '1'
    await transaction.run(`INSERT INTO schools
      (school_code, school_name_chi, school_name_eng, school_features, status, author, create_at, update_at)
      SELECT school_code, school_name_chi, school_name_eng, school_features, ${status}, author, create_at, update_at
      FROM ${table} AS legacy
      WHERE NOT EXISTS (SELECT 1 FROM schools WHERE schools.school_code = legacy.school_code)`)
  }
  for (const table of ['roles', 'users']) {
    const sql = SQLITE_DATABASE_SCHEMA.tables.find((statement) => statement.includes(`EXISTS ${table} (`))
    await transaction.run(sql.replace(`EXISTS ${table}`, `EXISTS ${table}_repaired`).replace('REFERENCES roles(', 'REFERENCES roles_repaired('))
  }
  const roleColumns = await transaction.all('PRAGMA table_info(roles)')
  const chiName = roleColumns.some(column => column.name === 'role_name_chi') ? 'role_name_chi' : 'NULL'
  await transaction.run(`INSERT INTO roles_repaired
    (id, school_code, role_code, role_name, role_name_chi, author, create_at, update_at)
    SELECT id, school_code, role_code, role_name, ${chiName}, author, create_at, update_at FROM roles`)
  const userColumns = await transaction.all('PRAGMA table_info(users)')
  const version = userColumns.some(column => column.name === 'session_version') ? 'session_version' : '0'
  await transaction.run(`INSERT INTO users_repaired
    (id, school_code, role_code, user_code, chi_name, eng_name, is_active, password_hash, session_version, create_at, update_at)
    SELECT id, school_code, role_code, user_code, chi_name, eng_name, is_active, password_hash, ${version}, create_at, update_at FROM users`)
  const grantTable = await transaction.get("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'role_templates'")
  const grants = grantTable ? await transaction.all('SELECT * FROM role_templates') : []
  if (grantTable) await transaction.run('DROP TABLE role_templates')
  await transaction.run('DROP TABLE users')
  await transaction.run('DROP TABLE roles')
  await transaction.run('ALTER TABLE roles_repaired RENAME TO roles')
  await transaction.run('ALTER TABLE users_repaired RENAME TO users')
  if (grantTable) {
    await transaction.run(grantTable.sql)
    for (const row of grants) {
      const columns = Object.keys(row)
      await transaction.run(`INSERT INTO role_templates (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, ...Object.values(row))
    }
  }
  for (const sql of SQLITE_DATABASE_SCHEMA.indexes) await transaction.run(sql)
  if ((await transaction.all('PRAGMA foreign_key_check')).length) throw new Error('Foreign key validation failed; changes rolled back')
})

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const database = createDatabase(config)
  try {
    const backupPath = `${resolve(config.sqlitePath)}.backup-${Date.now()}`
    await database.db.run('VACUUM INTO ?', backupPath)
    console.log(`Backup saved: ${backupPath}`)
    await repairSchoolTables(database.db)
    console.log('School references repaired. Existing users and legacy school tables preserved.')
  } finally {
    await database.pool.end()
  }
}
