import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import { config } from '../../backend/config.js'
import { createFixture, credentials } from '../helpers/fixture.js'

test('login rejects invalid credentials, unknown schools, inactive accounts and missing fields', async () => {
  const { app, database, db } = await createFixture()
  try {
    for (const override of [{ password: 'wrong' }, { schoolCode: 'missing' }, { userCode: 'missing' }, { userCode: 'disabled' }]) {
      await request(app).post('/api/login').send({ ...credentials, ...override }).expect(401)
    }
    for (const field of ['schoolCode', 'userCode', 'password']) {
      await request(app).post('/api/login').send({ ...credentials, [field]: '' }).expect(400)
    }
    await db.run("UPDATE schools SET status = 0 WHERE school_code = 'school-a'")
    await request(app).post('/api/login').send(credentials).expect(401)
  } finally { await database.pool.end() }
})

test('cookies survive a new client, expire cryptographically, reject tampering, and clear on logout', async () => {
  const { app, database } = await createFixture()
  try {
    const login = await request(app).post('/api/login').send(credentials).expect(200)
    const cookie = login.headers['set-cookie'][0].split(';')[0]
    const token = decodeURIComponent(cookie.slice(cookie.indexOf('=') + 1))
    const claims = jwt.verify(token, config.jwtSecret, { issuer: 'sheklei-api', audience: 'sheklei-web' })
    assert.equal(claims.exp - claims.iat, 43200)
    assert.equal(claims.schoolCode, 'school-a')
    assert.equal('token' in login.body, false)
    await request(app).get('/api/auth/me').set('Cookie', cookie).expect(200)
    const { exp: _exp, iat: _iat, ...payload } = claims
    const expired = jwt.sign(payload, config.jwtSecret, { expiresIn: -1 })
    await request(app).get('/api/auth/me').set('Cookie', `${config.authCookieName}=${expired}`).expect(401)
    await request(app).get('/api/auth/me').set('Cookie', `${config.authCookieName}=${token}invalid`).expect(401)
    const logout = await request(app).post('/api/logout').set('Cookie', cookie).expect(200)
    assert.match(logout.headers['set-cookie'][0], /Expires=Thu, 01 Jan 1970/)
    await request(app).get('/api/auth/me').expect(401)
  } finally { await database.pool.end() }
})

test('all management endpoints enforce authentication and teacher permissions', async () => {
  const { app, database } = await createFixture()
  try {
    const teacher = request.agent(app)
    await teacher.post('/api/login').send({ ...credentials, userCode: 'teacher' }).expect(200)
    for (const [method, path] of [['get', '/api/users'], ['post', '/api/import/roles'], ['post', '/api/import/users'], ['patch', '/api/update/roles'], ['delete', '/api/update/roles/999']]) {
      await request(app)[method](path).expect(401)
      await teacher[method](path).send({}).expect(403)
    }
    await teacher.get('/api/roles').expect(200)
  } finally { await database.pool.end() }
})

test('role lifecycle handles duplicate names, invalid input, missing IDs, built-ins and assigned roles', async () => {
  const { app, database, db } = await createFixture()
  try {
    const agent = request.agent(app)
    await agent.post('/api/login').send(credentials).expect(200)
    for (let i = 0; i < 2; i++) await agent.post('/api/import/roles').send({ roleName: 'Coordinator', author: 'spoofed' }).expect(200)
    const rows = await db.all("SELECT * FROM roles WHERE school_code = 'school-a' AND role_code = 'coordinator'")
    assert.equal(rows.length, 1)
    assert.equal(rows[0].author, 'admin')
    await agent.patch('/api/update/roles').send({ id: rows[0].id, roleName: 'New name' }).expect(200)
    assert.equal((await db.get('SELECT role_name FROM roles WHERE id = ?', rows[0].id)).role_name, 'New name')
    await agent.delete(`/api/update/roles/${rows[0].id}`).expect(200)
    await agent.delete(`/api/update/roles/${rows[0].id}`).expect(404)
    await agent.patch('/api/update/roles').send({ id: 999999, roleName: 'Missing' }).expect(404)
    await agent.patch('/api/update/roles').send({ id: 'bad', roleName: 'Bad' }).expect(400)
    await agent.post('/api/import/roles').send({ roleName: '' }).expect(200)
    for (const code of ['admin', 'super_admin']) {
      const role = await db.get('SELECT id FROM roles WHERE school_code = ? AND role_code = ?', 'school-a', code)
      await agent.post('/api/import/roles').send({ roleName: code }).expect(200)
      await agent.patch('/api/update/roles').send({ id: role.id, roleName: 'Changed' }).expect(403)
      await agent.delete(`/api/update/roles/${role.id}`).expect(403)
    }
    const assigned = await db.get("SELECT id FROM roles WHERE school_code = 'school-a' AND role_code = 'teacher'")
    await agent.delete(`/api/update/roles/${assigned.id}`).expect(409)
  } finally { await database.pool.end() }
})

test('user upserts validate input, hash passwords, protect administrators and stay within school', async () => {
  const { app, database, db } = await createFixture()
  try {
    const agent = request.agent(app)
    await agent.post('/api/login').send(credentials).expect(200)
    const user = { userCode: 'new-user', chiName: 'New', role: 'teacher', password: 'first-password' }
    await agent.post('/api/import/users').send({ ...user, schoolCode: 'school-b' }).expect(200)
    await agent.post('/api/import/users').send({ ...user, chiName: 'Updated', password: 'second-password' }).expect(200)
    const rows = await db.all("SELECT * FROM users WHERE user_code = 'new-user'")
    assert.equal(rows.length, 1)
    assert.equal(rows[0].school_code, 'school-a')
    assert.equal(rows[0].chi_name, 'Updated')
    assert.notEqual(rows[0].password_hash, 'second-password')
    await request(app).post('/api/login').send({ ...credentials, userCode: 'new-user', password: 'second-password' }).expect(200)
    for (const change of [{ role: 'missing' }, { chiName: '' }, { isActive: 'yes' }, { password: '' }]) {
      await agent.post('/api/import/users').send({ ...user, ...change }).expect(400)
    }
    await agent.post('/api/import/users').send({ ...user, role: 'admin' }).expect(403)
    await agent.post('/api/import/users').send({ ...user, userCode: 'admin' }).expect(403)
    const users = await agent.get('/api/users').expect(200)
    assert.ok(users.body.data.every((item) => item.schoolCode === 'school-a' && !('password_hash' in item)))
  } finally { await database.pool.end() }
})

test('untrusted browser origins cannot mutate API data', async () => {
  const { app, database } = await createFixture()
  try {
    await request(app).post('/api/login').set('Referer', 'https://untrusted.example/').send(credentials).expect(403)
  } finally { await database.pool.end() }
})
