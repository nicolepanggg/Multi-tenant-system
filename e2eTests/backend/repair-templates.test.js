import assert from 'node:assert/strict'
import test from 'node:test'
import { createFixture } from '../helpers/fixture.js'
import { repairEmptyTemplateTables } from '../../backend/scripts/legacy/repair-template-tables.js'

test('repair empty legacy template tables and refuse to discard template data', async () => {
  const { db, database } = await createFixture()
  try {
    const users = await db.all('SELECT * FROM users ORDER BY id')
    await db.run('DROP TABLE templates')
    await db.run(`CREATE TABLE templates (
      id INTEGER PRIMARY KEY, school_code TEXT NOT NULL REFERENCES schools(school_code),
      template_code TEXT NOT NULL, template_name TEXT NOT NULL, UNIQUE(school_code, template_code))`)
    await repairEmptyTemplateTables(db)
    await db.run("INSERT INTO templates(template_code,template_name) VALUES ('tpl_activity','Activity') ON CONFLICT(template_code) DO UPDATE SET template_name = excluded.template_name")
    const school = await db.get("SELECT id FROM schools WHERE school_code = 'school-a'")
    await db.run('INSERT INTO school_templates VALUES (?, ?)', 'school-a', 'tpl_activity')
    assert.deepEqual(await db.all('PRAGMA foreign_key_check'), [])
    await assert.rejects(repairEmptyTemplateTables(db), /contains data/)
    assert.equal((await db.all('SELECT * FROM templates')).length, 1)
    assert.deepEqual(await db.all('SELECT * FROM users ORDER BY id'), users)
  } finally { await database.pool.end() }
})
