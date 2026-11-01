import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import { createFixture, credentials } from '../helpers/fixture.js'
import { setSchoolTemplateAccess } from '../../backend/scripts/template-access.js'
import { hashPassword } from '../../backend/utils/password.js'

test('activities enforce template access, author identity, school isolation and developer read access', async () => {
  const { app, db, database } = await createFixture()
  try {
    const admin = request.agent(app), teacher = request.agent(app), other = request.agent(app), dev = request.agent(app)
    await admin.post('/api/login').send(credentials).expect(200)
    await teacher.post('/api/login').send({ ...credentials, userCode: 'teacher' }).expect(200)
    await other.post('/api/login').send({ ...credentials, schoolCode: 'school-b' }).expect(200)
    await request(app).get('/api/activities').expect(401)
    await admin.get('/api/activities').expect(403)
    for (const code of ['school-a', 'school-b']) {
      const school = await db.get('SELECT id FROM schools WHERE school_code = ?', code)
      await setSchoolTemplateAccess(db, 'grant', school.id, 'tpl_activity', 'Activity')
    }
    await teacher.get('/api/activities').expect(403)
    await admin.put('/api/roles/by-code/teacher/templates/tpl_activity').expect(200)
    await teacher.post('/api/import/activities').send({ title: 'Denied' }).expect(403)
    const created = await admin.post('/api/import/activities').send({ title: 'Activity A', description: 'Test', details: { venue: 'Hall' }, author: 'spoofed', userCode: 'spoofed', schoolCode: 'school-b' }).expect(201)
    const id = created.body.data.id
    assert.equal(created.body.data.schoolCode, 'school-a')
    assert.equal(created.body.data.author, 'admin')
    assert.equal(created.body.data.userCode, 'admin')
    assert.equal(created.body.data.sourceType, 'manual')
    assert.deepEqual(created.body.data.details, { venue: 'Hall' })
    const foreign = await other.post('/api/import/activities').send({ title: 'Activity B' }).expect(201)
    const visible = await teacher.get('/api/activities?schoolCode=school-b&limit=1').expect(200)
    assert.equal(visible.body.total, 1)
    assert.equal(visible.body.data[0].id, id)
    await teacher.get(`/api/activities/${id}`).expect(200)
    for (const method of ['get', 'patch', 'delete']) {
      const call = other[method](`/api/activities/${id}`)
      if (method === 'patch') call.send({ title: 'Cross school' })
      await call.expect(404)
    }
    for (const method of ['patch', 'delete']) await teacher[method](`/api/activities/${id}`).send({ title: 'Denied' }).expect(403)
    const updated = await admin.patch(`/api/activities/${id}`).send({ title: 'Changed', author: 'spoofed', details: { venue: 'Room' } }).expect(200)
    assert.equal(updated.body.data.author, 'admin')
    assert.equal(updated.body.data.description, 'Test')
    for (const payload of [{}, { title: '' }, { title: 'Bad', details: [] }, { title: 'Bad', description: 42 }]) await admin.post('/api/import/activities').send(payload).expect(400)
    await admin.patch(`/api/activities/${id}`).send({ author: 'spoofed' }).expect(400)
    await admin.get('/api/activities?limit=201').expect(400)
    await admin.get('/api/activities/no-id').expect(400)
    await admin.get('/api/activities/999999').expect(404)
    await db.run('INSERT INTO developer_accounts(user_code,chi_name,password_hash) VALUES (?,?,?)', 'developer-admin', 'Developer', await hashPassword(credentials.password))
    await dev.post('/api/developer/login').send({ userCode: 'developer-admin', password: credentials.password }).expect(200)
    await admin.get('/api/developer/activities').expect(403)
    assert.equal((await dev.get('/api/developer/activities').expect(200)).body.total, 2)
    assert.equal((await dev.get('/api/developer/activities?schoolCode=school-b').expect(200)).body.data[0].id, foreign.body.data.id)
    await dev.get(`/api/developer/activities/${id}`).expect(200)
    const school = await db.get("SELECT id FROM schools WHERE school_code = 'school-a'")
    await setSchoolTemplateAccess(db, 'revoke', school.id, 'tpl_activity')
    await teacher.get(`/api/activities/${id}`).expect(403)
    await admin.delete(`/api/activities/${id}`).expect(403)
    await dev.get(`/api/developer/activities/${id}`).expect(200)
    await setSchoolTemplateAccess(db, 'grant', school.id, 'tpl_activity')
    await admin.get(`/api/activities/${id}`).expect(200)
    await teacher.get(`/api/activities/${id}`).expect(403)
    await admin.delete(`/api/activities/${id}`).expect(200)
    await admin.get(`/api/activities/${id}`).expect(404)
    await db.run('UPDATE developer_accounts SET is_active = 0')
    await dev.get('/api/developer/activities').expect(401)
    assert.deepEqual(await db.all('PRAGMA foreign_key_check'), [])
  } finally { await database.pool.end() }
})
