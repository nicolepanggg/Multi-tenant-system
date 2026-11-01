import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import { createApp } from '../../backend/app.js'
import { hashPassword } from '../../backend/utils/password.js'

const createFakeDb = async () => {
  const user = {
    id: 1,
    user_code: 'admin',
    school_code: 'default',
    chi_name: '管理員',
    eng_name: 'Admin',
    role_code: 'super_admin',
    is_active: true,
    password_hash: await hashPassword('correct-password'),
  }
  const roles = [
    { roleId: 1, roleCode: 'super_admin', roleName: 'Super Admin', author: 'system' },
    { roleId: 2, roleCode: 'admin', roleName: 'Admin', author: 'system' },
    { roleId: 3, roleCode: 'teacher', roleName: 'Teacher', author: 'system' },
    { roleId: 9, roleCode: 'coordinator', roleName: 'Coordinator', author: 'admin' },
  ]
  const writes = []
  const db = {
    async get(sql, value) {
      if (sql.includes('SELECT users.session_version')) return { session_version: 0, is_active: true }
      if (sql.includes('FROM users JOIN schools')) return value === user.user_code ? user : null
      if (sql.includes('FROM roles WHERE id')) return roles.find((role) => role.roleId === value) ?? null
      if (sql.includes('FROM roles WHERE role_code')) {
        const role = roles.find((item) => item.roleCode === value)
        if (sql.includes('AS roleCode')) return role ?? null
        return role ? { role_code: role.roleCode } : null
      }
      return null
    },
    async run(sql, ...params) {
      writes.push({ sql, params })
      return { affectedRows: 1, insertId: null }
    },
    async all(sql) { return sql.includes('FROM roles') ? roles : [] },
    async transaction(callback) { return callback(db) },
  }
  return { db, writes }
}

test('cookie authentication lifecycle does not expose a token', async () => {
  const { db } = await createFakeDb()
  const app = createApp({ db })
  const agent = request.agent(app)
  const login = await agent.post('/api/login').send({ schoolCode: 'default', userCode: 'admin', password: 'correct-password' }).expect(200)
  assert.equal(login.body.user.userId, 1)
  assert.equal(login.body.user.userCode, 'admin')
  assert.equal('token' in login.body, false)
  const cookie = login.headers['set-cookie'][0]
  assert.match(cookie, /^sheklei_session=/)
  assert.match(cookie, /HttpOnly/i)
  assert.match(cookie, /SameSite=Lax/i)
  assert.match(cookie, /Max-Age=43200(?:;|$)/i)
  const token = decodeURIComponent(cookie.split(';')[0].split('=')[1])
  const claims = jwt.decode(token)
  assert.equal(claims.exp - claims.iat, 12 * 60 * 60)

  const me = await agent.get('/api/auth/me').expect(200)
  assert.equal(me.body.user.role, 'super_admin')
  await agent.post('/api/logout').expect(200)
  await agent.get('/api/auth/me').expect(401)
})

test('login rejects bad credentials and protected endpoints reject missing cookies', async () => {
  const { db } = await createFakeDb()
  const app = createApp({ db })
  await request(app).post('/api/login').send({ schoolCode: 'default', userCode: 'admin', password: 'wrong' }).expect(401)
  await request(app).get('/api/users').expect(401)
})

test('local token generator creates a Bearer token accepted by verifyToken', async () => {
  const { db } = await createFakeDb()
  const app = createApp({ db })
  const generated = await request(app).get('/api/test/generate-token/admin').expect(200)
  assert.equal(typeof generated.body.token, 'string')
  const users = await request(app)
    .get('/api/users')
    .set('Authorization', `Bearer ${generated.body.token}`)
    .expect(200)
  assert.deepEqual(users.body.data, [])
  await request(app).get('/api/test/generate-token/invalid-role').expect(400)
})

test('user INSERT API is available only under /api/import and uses upsert', async () => {
  const { db, writes } = await createFakeDb()
  const app = createApp({ db })
  const generated = await request(app).get('/api/test/generate-token/admin').expect(200)
  const authorization = `Bearer ${generated.body.token}`
  const input = {
    userCode: 'teacher-1',
    chiName: '測試老師',
    engName: 'Test Teacher',
    role: 'teacher',
    isActive: true,
    password: 'test-password',
  }

  await request(app).post('/api/users').set('Authorization', authorization).send(input).expect(404)
  await request(app).post('/api/import/users').set('Authorization', authorization).send(input).expect(200)

  const insert = writes.find(({ sql }) => sql.includes('INSERT INTO users'))
  assert.match(insert.sql, /ON CONFLICT DO UPDATE SET/)
})

test('role APIs derive role_code, use JWT role_code as author, and protect built-in roles', async () => {
  const { db, writes } = await createFakeDb()
  const app = createApp({ db })
  const generated = await request(app).get('/api/test/generate-token/admin').expect(200)
  const authorization = `Bearer ${generated.body.token}`

  const created = await request(app)
    .post('/api/import/roles')
    .set('Authorization', authorization)
    .send({ roleName: 'Senior Teacher' })
    .expect(200)
  assert.equal(created.body.data.roleCode, 'senior_teacher')
  assert.equal(created.body.data.author, 'admin')
  const insert = writes.find(({ sql }) => sql.includes('INSERT INTO roles'))
  assert.deepEqual(insert.params.slice(0, 4), ['default', 'senior_teacher', 'Senior Teacher', 'admin'])

  await request(app)
    .post('/api/import/roles')
    .set('Authorization', authorization)
    .send({ roleName: 'Super Admin' })
    .expect(200)
  await request(app)
    .patch('/api/update/roles')
    .set('Authorization', authorization)
    .send({ id: 1, roleName: 'Changed' })
    .expect(403)
  await request(app)
    .delete('/api/update/roles/2')
    .set('Authorization', authorization)
    .expect(403)
})

test('custom roles can be listed, renamed, and deleted', async () => {
  const { db, writes } = await createFakeDb()
  const app = createApp({ db })
  const generated = await request(app).get('/api/test/generate-token/admin').expect(200)
  const authorization = `Bearer ${generated.body.token}`

  const listed = await request(app).get('/api/roles').set('Authorization', authorization).expect(200)
  assert.equal(listed.body.data.find(({ roleCode }) => roleCode === 'admin').isProtected, true)
  assert.equal(listed.body.data.find(({ roleCode }) => roleCode === 'coordinator').isProtected, false)

  const updated = await request(app)
    .patch('/api/update/roles')
    .set('Authorization', authorization)
    .send({ id: 9, roleName: 'Programme Coordinator' })
    .expect(200)
  assert.equal(updated.body.data.roleCode, 'coordinator')
  assert.equal(updated.body.data.roleName, 'Programme Coordinator')
  await request(app).delete('/api/update/roles/9').set('Authorization', authorization).expect(200)

  assert.ok(writes.some(({ sql }) => sql === 'UPDATE roles SET role_name = ?, role_name_chi = CASE WHEN ? THEN ? ELSE role_name_chi END, update_at = CURRENT_TIMESTAMP WHERE id = ? AND school_code = ?'))
  assert.ok(writes.some(({ sql }) => sql === 'DELETE FROM roles WHERE id = ? AND school_code = ?'))
})

