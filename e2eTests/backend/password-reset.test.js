import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import { createFixture, credentials } from '../helpers/fixture.js'
import { initializeDatabase } from '../../backend/db/database.js'

test('school password reset preserves profile, isolates schools and revokes old cookie and bearer sessions', async () => {
  const { db, app, database } = await createFixture()
  try {
    const previousUsers = await db.all('SELECT id, user_code, password_hash FROM users ORDER BY id')
    await db.run('ALTER TABLE users DROP COLUMN session_version')
    await initializeDatabase(database)
    await initializeDatabase(database)
    assert.deepEqual(await db.all('SELECT id, user_code, password_hash FROM users ORDER BY id'), previousUsers)
    const admin = request.agent(app)
    const teacher = request.agent(app)
    await admin.post('/api/login').send(credentials).expect(200)
    const login = await teacher.post('/api/login').send({ ...credentials, userCode: 'teacher' }).expect(200)
    const token = decodeURIComponent(login.headers['set-cookie'][0].split(';')[0].split('=').slice(1).join('='))
    const path = '/api/users/teacher/password'
    await request(app).patch(path).send({ password: 'NewPassword123!' }).expect(401)
    await teacher.patch(path).send({ password: 'NewPassword123!' }).expect(403)
    await admin.patch(path).send({ password: '' }).expect(400)
    await admin.patch('/api/users/missing/password').send({ password: 'NewPassword123!' }).expect(404)
    await admin.patch('/api/users/admin/password').send({ password: 'NewPassword123!' }).expect(403)
    const before = await db.get("SELECT * FROM users WHERE school_code = 'school-a' AND user_code = 'teacher'")
    const foreign = await db.get("SELECT * FROM users WHERE school_code = 'school-b' AND user_code = 'teacher'")
    await admin.patch(path).send({ password: 'NewPassword123!', schoolCode: 'school-b', role: 'admin', chiName: 'Spoofed' }).expect(200)
    const after = await db.get('SELECT * FROM users WHERE id = ?', before.id)
    for (const key of Object.keys(before).filter(key => !['password_hash', 'session_version', 'update_at'].includes(key))) assert.equal(after[key], before[key])
    assert.notEqual(after.password_hash, before.password_hash)
    assert.notEqual(after.password_hash, 'NewPassword123!')
    assert.deepEqual(await db.get('SELECT * FROM users WHERE id = ?', foreign.id), foreign)
    await teacher.get('/api/auth/me').expect(401)
    await request(app).get('/api/templates').set('Authorization', `Bearer ${token}`).expect(401)
    await teacher.post('/api/login').send({ ...credentials, userCode: 'teacher' }).expect(401)
    await teacher.post('/api/login').send({ ...credentials, userCode: 'teacher', password: 'NewPassword123!' }).expect(200)
    await teacher.get('/api/auth/me').expect(200)
    await admin.get('/api/auth/me').expect(200)
  } finally { await database.pool.end() }
})
