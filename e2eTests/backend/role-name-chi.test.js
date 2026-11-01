import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import { createFixture, credentials } from '../helpers/fixture.js'
import { initializeDatabase } from '../../backend/db/database.js'

test('Chinese role names persist, validate, update and stay school scoped', async () => {
  const { app, db, database } = await createFixture()
  try {
    const admin = request.agent(app)
    await admin.post('/api/login').send(credentials).expect(200)
    const created = await admin.post('/api/import/roles').send({ roleName: 'New Teacher', roleName_chi: '教師' }).expect(200)
    const id = created.body.data.roleId
    assert.equal(created.body.data.roleName_chi, '教師')
    assert.equal(created.body.data.roleCode, 'new_teacher')
    await admin.post('/api/import/roles').send({ roleName: 'New Teacher' }).expect(200)
    assert.equal((await db.get('SELECT role_name_chi FROM roles WHERE id = ?', id)).role_name_chi, '教師')
    await admin.patch('/api/update/roles').send({ id, roleName: 'Class Teacher', roleName_chi: '班主任' }).expect(200)
    const listed = await admin.get('/api/roles').expect(200)
    assert.equal(listed.body.data.find(role => role.roleId === id).roleName_chi, '班主任')
    await admin.patch('/api/update/roles').send({ id, roleName: 'Class Teacher' }).expect(200)
    assert.equal((await db.get('SELECT role_name_chi FROM roles WHERE id = ?', id)).role_name_chi, '班主任')
    await admin.post('/api/import/roles').send({ roleName: 'New Teacher', roleName_chi: 123 }).expect(200)
    const foreign = await db.get("SELECT id FROM roles WHERE school_code = 'school-b' AND role_code = 'teacher'")
    await admin.patch('/api/update/roles').send({ id: foreign.id, roleName: 'Teacher', roleName_chi: '其他學校' }).expect(404)
    for (const value of [null, '']) {
      await admin.post('/api/import/roles').send({ roleName: 'New Teacher', roleName_chi: value }).expect(200)
      assert.equal((await db.get('SELECT role_name_chi FROM roles WHERE id = ?', id)).role_name_chi, null)
    }
    // Simulate an existing database before the additive column upgrade.
    await db.run('ALTER TABLE roles DROP COLUMN role_name_chi')
    await initializeDatabase(database)
    await initializeDatabase(database)
    assert.equal((await db.get('SELECT role_code FROM roles WHERE id = ?', id)).role_code, 'new_teacher')
    assert.equal((await db.get('SELECT role_name_chi FROM roles WHERE id = ?', id)).role_name_chi, null)
  } finally { await database.pool.end() }
})
