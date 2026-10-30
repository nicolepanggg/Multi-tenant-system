import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import { createDatabase, initializeDatabase } from '../../backend/db/database.js'
import { SQLITE_DATABASE_SCHEMA } from '../../backend/db/schema.js'
import { hashPassword } from '../../backend/utils/password.js'
import { createApp } from '../../backend/app.js'
import { config } from '../../backend/config.js'

test('schools may reuse accounts and roles while API reads and mutations stay isolated', async () => {
  const database = createDatabase({ dbType: 'sqlite', sqlitePath: ':memory:' })
  try {
    await initializeDatabase(database)
    const { db } = database
    const passwordHash = await hashPassword('password123')
    for (const schoolCode of ['school-a', 'school-b']) {
      await db.transaction((transaction) => SQLITE_DATABASE_SCHEMA.seeds(transaction, schoolCode, schoolCode))
      await db.run('INSERT INTO users (school_code, user_code, role_code, chi_name, password_hash) VALUES (?, ?, ?, ?, ?)',
        schoolCode, 'admin', 'admin', schoolCode, passwordHash)
    }
    const app = createApp({ db })
    const a = request.agent(app)
    const b = request.agent(app)
    await a.post('/api/login').send({ schoolCode: 'school-a', userCode: 'admin', password: 'password123' }).expect(200)
    await b.post('/api/login').send({ schoolCode: 'school-b', userCode: 'admin', password: 'password123' }).expect(200)
    await request(app).post('/api/login').send({ userCode: 'admin', password: 'password123' }).expect(400)
    await request(app).post('/api/login').send({ schoolCode: 'missing', userCode: 'admin', password: 'password123' }).expect(401)
    for (const agent of [a, b]) {
      await agent.post('/api/import/roles').send({ roleName: 'Teacher', schoolCode: 'spoofed' }).expect(200)
      await agent.post('/api/import/users').send({ userCode: 'teacher', chiName: 'Teacher', role: 'teacher', password: 'password123' }).expect(200)
    }
    const list = await a.get('/api/users').expect(200)
    assert.equal(list.body.data.length, 2)
    assert.ok(list.body.data.every(({ schoolCode }) => schoolCode === 'school-a'))
    const foreignRole = await db.get("SELECT id FROM roles WHERE school_code = 'school-b' AND role_code = 'teacher'")
    await a.patch('/api/update/roles').send({ id: foreignRole.id, roleName: 'Hacked' }).expect(404)
    await a.delete(`/api/update/roles/${foreignRole.id}`).expect(404)
    await a.post('/api/import/users').send({ userCode: 'admin', chiName: 'Hacked', role: 'teacher', password: 'password123' }).expect(403)
    await b.post('/api/import/roles').send({ roleName: 'Only B' }).expect(200)
    await a.post('/api/import/users').send({ userCode: 'cross', chiName: 'Cross', role: 'only_b', password: 'password123' }).expect(400)
    await assert.rejects(db.run("INSERT INTO users (school_code, role_code, user_code, chi_name, password_hash) VALUES ('school-a', 'only_b', 'cross', 'Cross', 'hash')"), /FOREIGN KEY/)
    await assert.rejects(db.run("INSERT INTO schools (school_code, school_name_chi, author, status) VALUES ('invalid', 'Invalid', 'test', 2)"), /CHECK/)
    const oldToken = jwt.sign({ userId: 1, userCode: 'admin', role: 'admin' }, config.jwtSecret, { issuer: 'sheklei-api', audience: 'sheklei-web' })
    await request(app).get('/api/users').set('Authorization', `Bearer ${oldToken}`).expect(401)
    await db.run("UPDATE schools SET status = 0 WHERE school_code = 'school-b'")
    await request(app).post('/api/login').send({ schoolCode: 'school-b', userCode: 'admin', password: 'password123' }).expect(401)
  } finally {
    await database.pool.end()
  }
})
