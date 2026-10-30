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
    await db.run('INSERT INTO role_templates (role_id, template_code) VALUES (?, ?)', roleA.id, 'tpl_activity')
    await db.run('INSERT INTO role_templates (role_id, template_code) VALUES (?, ?)', roleB.id, 'tpl_report')
    const grants = (schoolCode) => db.all(`SELECT rt.template_code AS templateCode
      FROM role_templates AS rt JOIN roles AS r ON r.id = rt.role_id
      WHERE r.school_code = ? AND r.role_code = ?`, schoolCode, 'admin')
    assert.deepEqual((await grants('school-a')).map((row) => row.templateCode), ['tpl_activity'])
    assert.deepEqual((await grants('school-b')).map((row) => row.templateCode), ['tpl_report'])
    assert.deepEqual(await grants('unknown'), [])
    await assert.rejects(db.run('INSERT INTO role_templates (role_id, template_code) VALUES (?, ?)', roleA.id, 'tpl_activity'), /UNIQUE/)
    await assert.rejects(db.run('INSERT INTO role_templates (role_id, template_code) VALUES (?, ?)', -1, 'tpl_activity'), /FOREIGN KEY/)
    await assert.rejects(db.run('INSERT INTO role_templates (role_id, template_code) VALUES (?, ?)', roleA.id, 'tpl_missing'), /FOREIGN KEY/)
    await assert.rejects(db.run('INSERT INTO templates (template_code, template_name) VALUES (?, ?)', 'tpl_activity', 'Duplicate'), /UNIQUE/)
    // One shared template can be assigned separately to roles in both schools.
    await db.run('INSERT INTO role_templates (role_id, template_code) VALUES (?, ?)', roleB.id, 'tpl_activity')
    assert.deepEqual((await grants('school-b')).map((row) => row.templateCode).sort(), ['tpl_activity', 'tpl_report'])
    await db.run('DELETE FROM role_templates WHERE role_id = ? AND template_code = ?', roleA.id, 'tpl_activity')
    assert.deepEqual(await grants('school-a'), [])
    assert.equal((await grants('school-b')).length, 2)
    assert.deepEqual(await db.all('PRAGMA foreign_key_check'), [])
  } finally { await database.pool.end() }
})
