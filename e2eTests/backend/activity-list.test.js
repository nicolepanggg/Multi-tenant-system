import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import { createFixture, credentials } from '../helpers/fixture.js'
import { setSchoolTemplateAccess } from '../../backend/scripts/template-access.js'

test('participant routes enforce entitlement, roles, school and activity scope', async () => {
  const { app, db, database } = await createFixture()
  try {
    const admin = request.agent(app), teacher = request.agent(app), other = request.agent(app)
    await admin.post('/api/login').send(credentials).expect(200)
    await teacher.post('/api/login').send({ ...credentials, userCode: 'teacher' }).expect(200)
    await other.post('/api/login').send({ ...credentials, schoolCode: 'school-b' }).expect(200)
    const missing = '/api/activities/by-code/missing/participants'
    await request(app).get(missing).expect(401)
    await admin.get(missing).expect(403)
    for (const code of ['school-a', 'school-b']) {
      const school = await db.get('SELECT id FROM schools WHERE school_code = ?', code)
      await setSchoolTemplateAccess(db, 'grant', school.id, 'tpl_activity', 'Activity')
    }
    const activity = (await admin.post('/api/import/activities').send({ titleEn: 'Event' }).expect(201)).body.data
    const base = `/api/activities/by-code/${activity.activityCode}/participants`
    const second = (await admin.post('/api/import/activities').send({ titleEn: 'Other event' }).expect(201)).body.data
    const secondBase = `/api/activities/by-code/${second.activityCode}/participants`
    await teacher.get(base).expect(403)
    await admin.put('/api/roles/by-code/teacher/templates/tpl_activity').expect(200)
    assert.equal((await teacher.get(base).expect(200)).body.total, 0)
    await teacher.post(base).send({ userCode: 'teacher' }).expect(403)
    await admin.get(missing).expect(404)
    await admin.post(missing).send({ userCode: 'teacher' }).expect(404)
    await admin.post(base).send({ userCode: 'missing' }).expect(404)
    for (const payload of [{}, { userCode: 'teacher', status: '1' }, { userCode: 'teacher', score: 1.5 }, { userCode: 'teacher', score: null }]) {
      await admin.post(base).send(payload).expect(400)
    }
    const participant = (await admin.post(base).send({ userCode: 'teacher', schoolCode: 'school-b', author: 'spoof', score: 80 }).expect(201)).body.data
    assert.equal(participant.author, 'admin')
    assert.equal(participant.schoolCode, 'school-a')
    assert.equal(participant.activityCode, activity.activityCode)
    assert.equal(participant.status, 0)
    await admin.post(base).send({ userCode: 'teacher' }).expect(409)
    const path = `${base}/${participant.id}`
    await teacher.patch(path).send({ score: 90 }).expect(403)
    await teacher.delete(path).expect(403)
    await other.get(base).expect(404)
    await other.post(base).send({ userCode: 'admin' }).expect(404)
    await other.patch(path).send({ score: 90 }).expect(404)
    await other.delete(path).expect(404)
    await admin.patch(`${secondBase}/${participant.id}`).send({ score: 90 }).expect(404)
    await admin.delete(`${secondBase}/${participant.id}`).expect(404)
    for (const payload of [{}, { author: 'spoof' }, { score: true }, { status: 0.5 }]) await admin.patch(path).send(payload).expect(400)
    const updated = (await admin.patch(path).send({ status: 2, userCode: 'admin', author: 'spoof' }).expect(200)).body.data
    assert.equal(updated.userCode, 'teacher')
    assert.equal(updated.author, 'admin')
    assert.equal(updated.updatedBy, 'admin')
    assert.equal(updated.score, 80)
    assert.equal(updated.status, 2)
    const list = (await teacher.get(`${base}?limit=1&offset=0&schoolCode=school-b`).expect(200)).body
    assert.equal(list.total, 1)
    assert.equal(list.data[0].id, participant.id)
    await admin.get(`${base}?limit=201`).expect(400)
    await admin.get(`${base}?offset=-1`).expect(400)
    await admin.patch(`${base}/bad`).send({ score: 1 }).expect(400)
    await admin.delete(`/api/activities/${activity.id}`).expect(409)
    await admin.delete('/api/roles/by-code/teacher/templates/tpl_activity').expect(200)
    await teacher.get(base).expect(403)
    const school = await db.get("SELECT id FROM schools WHERE school_code = 'school-a'")
    await setSchoolTemplateAccess(db, 'revoke', school.id, 'tpl_activity')
    await admin.get(base).expect(403)
    await admin.post(base).send({ userCode: 'admin' }).expect(403)
    await admin.patch(path).send({ score: 1 }).expect(403)
    await admin.delete(path).expect(403)
    await setSchoolTemplateAccess(db, 'grant', school.id, 'tpl_activity')
    await admin.delete(path).expect(200)
    await admin.delete(path).expect(404)
    await admin.delete(`/api/activities/${activity.id}`).expect(200)
    assert.deepEqual(await db.all('PRAGMA foreign_key_check'), [])
  } finally { await database.pool.end() }
})
