import assert from 'node:assert/strict'
import test from 'node:test'
import { createFixture } from '../helpers/fixture.js'
import { initializeDatabase } from '../../backend/db/database.js'

const installLegacyGrants = async db => {
  await db.run('DROP TABLE role_templates')
  await db.run('DROP TABLE school_templates')
  await db.run(`CREATE TABLE school_templates (
    school_id INTEGER NOT NULL REFERENCES schools(id),
    template_code TEXT NOT NULL REFERENCES templates(template_code),
    PRIMARY KEY(school_id, template_code))`)
  await db.run(`CREATE TABLE role_templates (
    role_id INTEGER NOT NULL REFERENCES roles(id),
    template_code TEXT NOT NULL REFERENCES templates(template_code),
    PRIMARY KEY(role_id, template_code))`)
  await db.run("INSERT INTO templates(template_code, template_name) VALUES ('legacy', 'Legacy template')")
  const school = await db.get("SELECT id FROM schools WHERE school_code = 'school-a'")
  await db.run('INSERT INTO school_templates VALUES (?, ?)', school.id, 'legacy')
}

test('legacy grants migrate without losing roles, users, grants or IDs and initialization is repeatable', async () => {
  const { db, database } = await createFixture()
  try {
    await installLegacyGrants(db)
    const role = await db.get("SELECT id FROM roles WHERE school_code = 'school-a' AND role_code = 'teacher'")
    await db.run('INSERT INTO role_templates VALUES (?, ?)', role.id, 'legacy')
    const users = await db.all('SELECT * FROM users ORDER BY id')
    const roles = await db.all('SELECT * FROM roles ORDER BY id')
    await initializeDatabase(database)
    await initializeDatabase(database)
    assert.deepEqual((await db.all('SELECT * FROM role_templates')).map(row => ({ ...row })), [{ school_code: 'school-a', role_code: 'teacher', template_code: 'legacy' }])
    assert.deepEqual((await db.all('SELECT * FROM school_templates')).map(row => ({ ...row })), [{ school_code: 'school-a', template_code: 'legacy' }])
    assert.deepEqual(await db.all('SELECT * FROM roles ORDER BY id'), roles)
    assert.deepEqual(await db.all('SELECT * FROM users ORDER BY id'), users)
    await db.run("DELETE FROM school_templates WHERE school_code = 'school-a'")
    assert.equal((await db.all('SELECT * FROM role_templates')).length, 0)
    assert.deepEqual(await db.all('PRAGMA foreign_key_check'), [])
  } finally { await database.pool.end() }
})

test('invalid legacy school/role entitlement stops migration and preserves original tables', async () => {
  const { db, database } = await createFixture()
  try {
    await installLegacyGrants(db)
    const role = await db.get("SELECT id FROM roles WHERE school_code = 'school-b' AND role_code = 'teacher'")
    await db.run('INSERT INTO role_templates VALUES (?, ?)', role.id, 'legacy')
    await assert.rejects(initializeDatabase(database), /invalid role grant/)
    assert.ok((await db.all('PRAGMA table_info(role_templates)')).some(column => column.name === 'role_id'))
    assert.equal((await db.all('SELECT * FROM role_templates')).length, 1)
    assert.equal((await db.all('SELECT * FROM school_templates')).length, 1)
  } finally { await database.pool.end() }
})
