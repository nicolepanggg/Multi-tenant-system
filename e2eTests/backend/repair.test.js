import assert from 'node:assert/strict'
import test from 'node:test'
import { createDatabase, initializeDatabase } from '../../backend/db/database.js'
import { SQLITE_DATABASE_SCHEMA } from '../../backend/db/schema.js'
import { repairSchoolTables } from '../../backend/scripts/legacy/repair-school-tables.js'

test('school rename repair preserves legacy data and fixes foreign keys', async () => {
  const database = createDatabase({ sqlitePath: ':memory:' })
  try {
    const { db } = database
    for (const sql of SQLITE_DATABASE_SCHEMA.tables) {
      await db.run(sql.replace('EXISTS schools (', 'EXISTS school (').replaceAll('REFERENCES schools(', 'REFERENCES school('))
    }
    await db.run("INSERT INTO school (school_code, school_name_chi, author) VALUES ('legacy', 'Legacy school', 'system')")
    await db.run("INSERT INTO roles (id, school_code, role_code, role_name, author) VALUES (7, 'legacy', 'admin', 'Admin', 'system')")
    await db.run("INSERT INTO users (id, school_code, role_code, user_code, chi_name, password_hash) VALUES (42, 'legacy', 'admin', 'existing', 'Existing user', 'unchanged-hash')")
    await repairSchoolTables(db)
    await repairSchoolTables(db)
    await initializeDatabase(database)
    assert.equal((await db.get('SELECT password_hash FROM users WHERE id = 42')).password_hash, 'unchanged-hash')
    assert.equal((await db.get('SELECT school_name_chi FROM schools WHERE school_code = ?', 'legacy')).school_name_chi, 'Legacy school')
    assert.ok((await db.all('PRAGMA foreign_key_list(roles)')).every((key) => key.table === 'schools'))
    assert.deepEqual(await db.all('PRAGMA foreign_key_check'), [])
    await SQLITE_DATABASE_SCHEMA.seeds(db, 'new-school', 'New school')
  } finally { await database.pool.end() }
})
