import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import { createFixture, credentials } from '../helpers/fixture.js'
import { hashPassword } from '../../backend/utils/password.js'

test('endpoint catalog filters school roles and validates active developer accounts', async () => {
  const { app, db, database } = await createFixture()
  try {
    await request(app).get('/api/endpoints').expect(401)
    const admin = request.agent(app)
    const teacher = request.agent(app)
    const dev = request.agent(app)
    await admin.post('/api/login').send(credentials).expect(200)
    await teacher.post('/api/login').send({ ...credentials, userCode: 'teacher' }).expect(200)
    const teacherList = (await teacher.get('/api/endpoints').expect(200)).body.data
    assert.ok(teacherList.some(item => item.path === '/api/templates/:code'))
    assert.ok(teacherList.some(item => item.path === '/api/roles'))
    assert.ok(teacherList.every(item => ['common', 'school'].includes(item.scope) && item.access !== 'school-admin'))
    const adminList = (await admin.get('/api/endpoints').expect(200)).body.data
    assert.ok(adminList.some(item => item.method === 'PATCH' && item.path === '/api/users/:userCode/password'))
    assert.ok(adminList.some(item => item.method === 'DELETE' && item.path === '/api/roles/by-code/:roleCode/templates/:templateCode'))
    assert.ok(adminList.every(item => !item.path.startsWith('/api/developer')))
    // Listing APIs does not relax the endpoint's own authorization.
    await teacher.get('/api/users').expect(403)
    await db.run('INSERT INTO developer_accounts(user_code, chi_name, password_hash) VALUES (?, ?, ?)', 'developer-admin', 'Developer', await hashPassword(credentials.password))
    await dev.post('/api/developer/login').send({ userCode: 'developer-admin', password: credentials.password }).expect(200)
    const devList = (await dev.get('/api/endpoints').expect(200)).body.data
    assert.ok(devList.some(item => item.path === '/api/developer/import/schools'))
    assert.ok(devList.some(item => item.path === '/api/developer/schools/:schoolCode/users/:userCode/password'))
    assert.ok(devList.some(item => item.path === '/api/users'))
    for (const list of [teacherList, adminList, devList]) {
      assert.equal(new Set(list.map(item => `${item.method} ${item.path}`)).size, list.length)
      assert.ok(list.every(item => item.description && item.access && item.scope))
    }
    await db.run('UPDATE developer_accounts SET is_active = 0')
    await dev.get('/api/endpoints').expect(401)
  } finally { await database.pool.end() }
})
