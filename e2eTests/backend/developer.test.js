import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import { createFixture, credentials } from '../helpers/fixture.js'
import { hashPassword } from '../../backend/utils/password.js'

test('developer manages schools and templates while school accounts remain isolated', async () => {
  const { db, database, app } = await createFixture()
  try {
    await db.run('INSERT INTO developer_accounts (user_code, chi_name, password_hash) VALUES (?, ?, ?)', 'developer-account', 'Developer', await hashPassword(credentials.password))
    const dev = request.agent(app)
    const school = request.agent(app)
    await request(app).get('/api/developer/schools').expect(401)
    await school.post('/api/login').send(credentials).expect(200)
    await school.get('/api/developer/schools').expect(403)
    await school.post('/api/developer/import/templates').send({ templateCode: 'x', templateName: 'X' }).expect(403)
    for (const roleName of ['developer']) {
      await school.post('/api/import/roles').send({ roleName }).expect(403)
      await school.post('/api/import/users').send({ userCode: 'evil', chiName: 'Evil', role: roleName, password: credentials.password }).expect(403)
    }
    await dev.post('/api/developer/login').send({ userCode: 'developer-account', password: 'wrong' }).expect(401)
    await dev.post('/api/developer/login').send({ userCode: 'developer-account', password: credentials.password }).expect(200)
    assert.equal((await dev.get('/api/developer/schools').expect(200)).body.data.length, 3)
    await dev.post('/api/developer/import/schools').send({ schoolCode: 'school-c', schoolName: 'School C' }).expect(200)
    for (const code of ['school-a', 'school-b']) {
      const users = await dev.get(`/api/developer/schools/${code}/users`).expect(200)
      assert.ok(users.body.data.every(user => user.schoolCode === code))
      assert.ok(users.body.data.every(user => !('password_hash' in user)))
    }
    await dev.post('/api/developer/schools/school-c/import/users').send({ userCode: 'admin', chiName: 'Admin C', role: 'admin', password: credentials.password }).expect(200)
    await dev.post('/api/developer/import/templates').send({ templateCode: 'tpl_test', templateName: 'Test' }).expect(200)
    await dev.put('/api/developer/schools/school-a/templates/tpl_test').expect(200)
    const role = await db.get("SELECT id FROM roles WHERE school_code = 'school-a' AND role_code = 'teacher'")
    await dev.put(`/api/developer/schools/school-a/roles/${role.id}/templates`).send({ templateCodes: ['tpl_test'] }).expect(200)
    await dev.put(`/api/developer/schools/school-b/roles/${role.id}/templates`).send({ templateCodes: [] }).expect(404)
    const isolated = await school.get('/api/users?schoolCode=school-b').expect(200)
    assert.ok(isolated.body.data.every(user => user.schoolCode === 'school-a'))
    await dev.delete('/api/developer/schools/school-a/templates/tpl_test').expect(200)
    assert.equal((await db.all('SELECT * FROM role_templates WHERE role_id = ?', role.id)).length, 0)
    await dev.put('/api/developer/schools/school-a/templates/tpl_test').expect(200)
    assert.equal((await db.all('SELECT * FROM role_templates WHERE role_id = ?', role.id)).length, 0)
    await dev.delete('/api/developer/templates/tpl_test').expect(200)
    assert.equal((await db.all('SELECT * FROM school_templates')).length, 0)
    await db.run('UPDATE developer_accounts SET is_active = 0')
    await dev.get('/api/developer/schools').expect(401)
    await dev.post('/api/developer/login').send({ userCode: 'developer-account', password: credentials.password }).expect(401)
  } finally { await database.pool.end() }
})
