import assert from 'node:assert/strict'
import test from 'node:test'
import { createDatabase, initializeDatabase } from '../../backend/db/database.js'
import { SQLITE_DATABASE_SCHEMA } from '../../backend/db/schema.js'

test('shared templates support independent school grants and reject invalid or duplicate references', async () => {
  const database = createDatabase({ sqlitePath: ':memory:' })
  try {
    const { db } = database
    await initializeDatabase(database)
    await initializeDatabase(database)
    for (const schoolCode of ['school-a', 'school-b']) {
      await db.transaction((transaction) => SQLITE_DATABASE_SCHEMA.seeds(transaction, schoolCode, schoolCode))
    }
    const roleA = await db.get("SELECT id FROM roles WHERE school_code = 'school-a' AND role_code = 'admin'")
    const roleB = await db.get("SELECT id FROM roles WHERE school_code = 'school-b' AND role_code = 'admin'")
    await db.run('INSERT INTO templates (template_code, template_name) VALUES (?, ?)', 'tpl_activity', 'Activity')
    await db.run('INSERT INTO templates (template_code, template_name) VALUES (?, ?)', 'tpl_report', 'Report')
    assert.equal((await db.all('SELECT * FROM role_templates')).length, 0)
    await db.run('INSERT INTO school_templates VALUES (?, ?)', 'school-a', 'tpl_activity')
    await db.run('INSERT INTO school_templates VALUES (?, ?)', 'school-b', 'tpl_report')
    await db.run('INSERT INTO role_templates VALUES (?, ?, ?)', 'school-a', 'admin', 'tpl_activity')
    await db.run('INSERT INTO role_templates VALUES (?, ?, ?)', 'school-b', 'admin', 'tpl_report')
    const grants = schoolCode => db.all('SELECT template_code AS templateCode FROM role_templates WHERE school_code = ? AND role_code = ?', schoolCode, 'admin')
    assert.deepEqual((await grants('school-a')).map(row => row.templateCode), ['tpl_activity'])
    assert.deepEqual((await grants('school-b')).map(row => row.templateCode), ['tpl_report'])
    await assert.rejects(db.run('INSERT INTO role_templates VALUES (?, ?, ?)', 'school-a', 'admin', 'tpl_activity'), /UNIQUE/)
    await assert.rejects(db.run('INSERT INTO role_templates VALUES (?, ?, ?)', 'school-a', 'missing', 'tpl_activity'), /FOREIGN KEY/)
    await assert.rejects(db.run('INSERT INTO role_templates VALUES (?, ?, ?)', 'school-b', 'admin', 'tpl_activity'), /FOREIGN KEY/)
    await assert.rejects(db.run('INSERT INTO school_templates VALUES (?, ?)', 'missing', 'tpl_activity'), /FOREIGN KEY/)
    await assert.rejects(db.run('INSERT INTO school_templates VALUES (?, ?)', 'school-a', 'missing'), /FOREIGN KEY/)
    await db.run('INSERT INTO school_templates VALUES (?, ?)', 'school-b', 'tpl_activity')
    await db.run('INSERT INTO role_templates VALUES (?, ?, ?)', 'school-b', 'admin', 'tpl_activity')
    await db.run('DELETE FROM school_templates WHERE school_code = ? AND template_code = ?', 'school-a', 'tpl_activity')
    assert.deepEqual(await grants('school-a'), [])
    assert.equal((await grants('school-b')).length, 2)
    await db.run("INSERT INTO roles (school_code,role_code,role_name,author) VALUES ('school-b','temporary','Temp','test')")
    await db.run("INSERT INTO role_templates VALUES ('school-b','temporary','tpl_activity')")
    await db.run("DELETE FROM roles WHERE school_code = 'school-b' AND role_code = 'temporary'")
    assert.equal((await db.all("SELECT * FROM role_templates WHERE role_code = 'temporary'")).length, 0)
    assert.deepEqual(await db.all('PRAGMA foreign_key_check'), [])
  } finally { await database.pool.end() }
})
