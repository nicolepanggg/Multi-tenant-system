import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import { createFixture, credentials } from '../helpers/fixture.js'
import { setSchoolTemplateAccess } from '../../backend/scripts/template-access.js'

test('single grants are idempotent, preserve other grants and isolate schools', async () => {
  const { app, db, database } = await createFixture()
  try {
    const admin = request.agent(app)
    const teacher = request.agent(app)
    const other = request.agent(app)
    await admin.post('/api/login').send(credentials).expect(200)
    await teacher.post('/api/login').send({ ...credentials, userCode: 'teacher' }).expect(200)
    await other.post('/api/login').send({ ...credentials, schoolCode: 'school-b' }).expect(200)
    const school = await db.get("SELECT id FROM schools WHERE school_code = 'school-a'")
    const schoolB = await db.get("SELECT id FROM schools WHERE school_code = 'school-b'")
    for (const code of ['first', 'second']) await setSchoolTemplateAccess(db, 'grant', school.id, code, code)
    await setSchoolTemplateAccess(db, 'grant', schoolB.id, 'first')
    const path = '/api/roles/by-code/teacher/templates/first'
    for (const method of ['put', 'delete']) {
      await request(app)[method](path).expect(401)
      await teacher[method](path).expect(403)
      await admin[method]('/api/roles/by-code/missing/templates/first').expect(404)
    }
    await admin.put('/api/roles/by-code/teacher/templates/missing').expect(403)
    await other.put('/api/roles/by-code/teacher/templates/second').expect(403)
    await other.put(path).expect(200)
    await admin.put('/api/roles/by-code/teacher/templates/second').expect(200)
    await Promise.all([admin.put(path).expect(200), admin.put(path).expect(200)])
    assert.deepEqual((await teacher.get('/api/templates').expect(200)).body.data.map(row => row.templateCode), ['first', 'second'])
    for (let i = 0; i < 2; i++) await admin.delete(path).expect(200)
    await teacher.get('/api/templates/first').expect(403)
    await teacher.get('/api/templates/second').expect(200)
    assert.equal((await db.all("SELECT * FROM role_templates WHERE school_code = 'school-b' AND template_code = 'first'")).length, 1)
    await admin.put('/api/roles/by-code/admin/templates/first').expect(200)
    await admin.delete('/api/roles/by-code/admin/templates/first').expect(200)
    await admin.get('/api/templates/first').expect(200)
    assert.deepEqual(await db.all('PRAGMA foreign_key_check'), [])
  } finally { await database.pool.end() }
})
