import { initializeDatabase } from '../../backend/db/database.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import { createFixture, credentials } from '../helpers/fixture.js'
import { setSchoolTemplateAccess } from '../../backend/scripts/template-access.js'

const setup = async () => {
  const f = await createFixture()
  await f.db.run("INSERT INTO roles (school_code, role_code, role_name, author) VALUES ('school-a', 'student', 'Student', 'system')")
  for (const [code, role] of [['student', 'student'], ['student2', 'student'], ['delegate', 'student'], ['reviewer', 'teacher'], ['reviewer2', 'teacher']]) {
    await f.db.run(`INSERT INTO users (school_code, user_code, role_code, chi_name, password_hash)
      SELECT 'school-a', ?, ?, ?, password_hash FROM users WHERE school_code = 'school-a' AND user_code = 'admin'`, code, role, code)
  }
  const clients = {}
  for (const code of ['admin', 'teacher', 'student', 'student2', 'delegate', 'reviewer', 'reviewer2']) {
    clients[code] = request.agent(f.app)
    await clients[code].post('/api/login').send({ ...credentials, userCode: code }).expect(200)
  }
  clients.other = request.agent(f.app)
  await clients.other.post('/api/login').send({ ...credentials, schoolCode: 'school-b' }).expect(200)
  for (const schoolCode of ['school-a', 'school-b']) {
    const school = await f.db.get('SELECT id FROM schools WHERE school_code = ?', schoolCode)
    await setSchoolTemplateAccess(f.db, 'grant', school.id, 'tpl_activity', 'Activity')
  }
  for (const role of ['teacher', 'student']) await clients.admin.put(`/api/roles/by-code/${role}/templates/tpl_activity`).expect(200)
  const activity = (await clients.admin.post('/api/import/activities').send({ titleEn: 'Event' }).expect(201)).body.data
  const base = `/api/activities/by-code/${activity.activityCode}/participants`
  const settings = '/api/activity/roles/teacher/permissions'
  return { ...f, ...clients, base, activity, settings }
}

test('student content, teacher grading and unanimous approval enforce workflow and scope', async () => {
  const f = await setup()
  const { admin, teacher, student, student2, delegate, reviewer, reviewer2, other, db, base, settings } = f
  try {
    await request(f.app).get(base).expect(401)
    await teacher.post(base).send({ userCode: 'student' }).expect(403)
    await teacher.put(settings).send({ permissions: ['manage'] }).expect(403)
    await admin.put(settings).send({ permissions: ['unknown'] }).expect(400)
    await admin.put(settings).send({ permissions: ['manage', 'grade', 'submit'] }).expect(200)
    assert.deepEqual((await admin.get(settings).expect(200)).body.data.permissions, ['grade', 'manage', 'submit'])
    await student.post(base).send({ userCode: 'student' }).expect(403)
    await teacher.post(base).send({ userCode: 'missing' }).expect(404)
    await teacher.post(base).send({ userCode: 'student', status: 3 }).expect(400)
    const row = (await teacher.post(base).send({ userCode: 'student' }).expect(201)).body.data
    const path = `${base}/${row.id}`
    assert.equal(row.status, 0)
    assert.equal(row.submissionStatus, 'draft')
    await teacher.post(base).send({ userCode: 'student' }).expect(409)
    assert.equal((await student2.get(base).expect(200)).body.total, 0)
    await student2.get(path).expect(403)
    await student2.patch(path).send({ impression: 'spoof' }).expect(403)
    await teacher.patch(path).send({ impression: 'spoof' }).expect(403)
    await student.patch(path).send({ score: 90 }).expect(403)
    await teacher.patch(path).send({ score: 90 }).expect(409)
    await student.post(`${path}/submit-content`).expect(400)
    for (const payload of [{ status: 3 }, { impression: null }, { media: [] }, { impression: 'x'.repeat(10001) }]) await student.patch(path).send(payload).expect(400)
    await teacher.put(`${path}/contributors`).send({ userCodes: ['delegate'] }).expect(404)
    await admin.put(`${path}/contributors`).send({ userCodes: ['delegate'] }).expect(404)
    // Historical delegation rows must not grant any visibility or editing rights.
    await db.run('CREATE TABLE activity_list_contributors (school_code TEXT, activity_list_id INTEGER, user_code TEXT)')
    await db.run("INSERT INTO activity_list_contributors VALUES ('school-a', ?, 'delegate')", row.id)
    assert.equal((await delegate.get(base).expect(200)).body.total, 0)
    await delegate.get(path).expect(403)
    await delegate.patch(path).send({ media: '/uploads/photo.jpg' }).expect(403)
    await delegate.post(`${path}/submit-content`).expect(403)
    await admin.patch(path).send({ impression: 'Admin edit' }).expect(403)
    await admin.post(`${path}/submit-content`).expect(403)
    await teacher.post(`${path}/submit-content`).expect(403)
    await student.patch(path).send({ media: '  /uploads/photo.jpg  ' }).expect(200)
    await student.patch(path).send({ impression: 'Learned a lot' }).expect(200)
    await student.post(`${path}/submit-content`).expect(200)
    await student.patch(path).send({ media: 'changed' }).expect(409)
    await teacher.post(`${path}/return-content`).send({ comment: 'Add details' }).expect(200)
    await student.patch(path).send({ impression: 'More details' }).expect(200)
    await student.post(`${path}/submit-content`).expect(200)
    await teacher.patch(path).send({ score: 1.5 }).expect(400)
    const grade = (await teacher.patch(path).send({ score: 80 }).expect(200)).body.data
    assert.equal(grade.status, 1)
    await teacher.put(`${path}/approvers`).send({ userCodes: ['reviewer'] }).expect(403)
    await admin.put(`${path}/approvers`).send({ userCodes: ['student'] }).expect(400)
    await admin.put(`${path}/approvers`).send({ userCodes: ['missing'] }).expect(404)
    await admin.put(`${path}/approvers`).send({ userCodes: ['teacher'] }).expect(200)
    await teacher.post(`${path}/submit-grade`).expect(409)
    await admin.put(`${path}/approvers`).send({ userCodes: ['reviewer', 'reviewer2'] }).expect(200)
    const pending = (await teacher.post(`${path}/submit-grade`).expect(200)).body.data
    assert.equal(pending.status, 2)
    assert.equal(pending.approvals.length, 2)
    await teacher.patch(path).send({ score: 100 }).expect(409)
    await student.patch(path).send({ impression: 'changed' }).expect(409)
    await admin.put(`${path}/approvers`).send({ userCodes: [] }).expect(409)
    await admin.post(`${path}/approve`).expect(403)
    await teacher.post(`${path}/approve`).expect(403)
    await reviewer.post(`${path}/reject`).send({ comment: '' }).expect(400)
    await reviewer.post(`${path}/reject`).send({ comment: 'Check score' }).expect(200)
    await reviewer2.post(`${path}/approve`).expect(409)
    await teacher.patch(path).send({ score: 85 }).expect(200)
    await teacher.post(`${path}/submit-grade`).expect(200)
    // Both final approvals are serialized; neither can publish prematurely or overwrite the other.
    const approved = await Promise.all([reviewer.post(`${path}/approve`), reviewer2.post(`${path}/approve`)])
    assert.ok(approved.every(result => result.status === 200))
    const published = (await student.get(path).expect(200)).body.data
    assert.equal(published.status, 3)
    assert.equal(published.approvalRound, 2)
    assert.equal(published.approvals.filter(a => a.approvalRound === 2 && a.decision === 'approved').length, 2)
    assert.ok(published.events.some(e => e.action === 'reject' && e.comment === 'Check score'))
    assert.equal((await student2.get(`${base}?published=true`).expect(200)).body.total, 1)
    await reviewer.post(`${path}/approve`).expect(409)
    await teacher.delete(path).expect(409)
    await other.get(base).expect(404)
    await other.patch(path).send({ score: 1 }).expect(404)
    await other.post(`${path}/approve`).expect(404)
    const second = (await admin.post('/api/import/activities').send({ titleEn: 'Other event' }).expect(201)).body.data
    await teacher.get(`/api/activities/by-code/${second.activityCode}/participants/${row.id}`).expect(404)
    await admin.delete(`/api/activities/${f.activity.id}`).expect(409)
    await admin.delete('/api/roles/by-code/teacher/templates/tpl_activity').expect(200)
    await teacher.get(base).expect(403)
    await reviewer.post(`${path}/approve`).expect(403)
    const school = await db.get("SELECT id FROM schools WHERE school_code = 'school-a'")
    await setSchoolTemplateAccess(db, 'revoke', school.id, 'tpl_activity')
    await admin.get(base).expect(403)
    await student.post(`${path}/submit-content`).expect(403)
    assert.deepEqual(await db.all('PRAGMA foreign_key_check'), [])
  } finally { await f.database.pool.end() }
})

test('no-review publishing, withdrawal, role revocation and migration', async () => {
  const f = await setup()
  const { admin, teacher, student, base, settings, db } = f
  try {
    await admin.put(settings).send({ permissions: ['manage', 'grade', 'submit'] }).expect(200)
    const row = (await teacher.post(base).send({ userCode: 'student' }).expect(201)).body.data
    const path = `${base}/${row.id}`
    await student.patch(path).send({ media: '/uploads/video.mp4' }).expect(200)
    await student.post(`${path}/submit-content`).expect(200)
    await teacher.patch(path).send({ score: 0 }).expect(200)
    await admin.put(`${path}/approvers`).send({ userCodes: ['reviewer'] }).expect(200)
    await teacher.post(`${path}/submit-grade`).expect(200)
    await admin.post(`${path}/withdraw-grade`).expect(403)
    await teacher.post(`${path}/withdraw-grade`).expect(200)
    await admin.put(settings).send({ permissions: ['manage', 'grade'] }).expect(200)
    await teacher.post(`${path}/submit-grade`).expect(403)
    await admin.put(settings).send({ permissions: ['manage', 'grade', 'submit'] }).expect(200)
    await admin.put(`${path}/approvers`).send({ userCodes: [] }).expect(200)
    const published = (await teacher.post(`${path}/submit-grade`).expect(200)).body.data
    assert.equal(published.status, 3)
    assert.equal(published.score, 0)
    await teacher.post(`${path}/return-content`).send({ comment: 'Change' }).expect(409)
    await student.patch(path).send({ media: '' }).expect(409)
    // Simulate a pre-workflow UUID database: preserve media, score and legacy status.
    for (const table of ['activity_list_events', 'activity_list_approvals', 'activity_list_approvers']) await db.run(`DELETE FROM ${table}`)
    for (const column of ['submission_status', 'submission_at', 'grade_submitted_by', 'grade_submitted_at', 'approval_round', 'legacy_status']) await db.run(`ALTER TABLE activity_list DROP COLUMN ${column}`)
    await initializeDatabase({ db })
    await initializeDatabase({ db })
    const migrated = await db.get('SELECT * FROM activity_list WHERE id = ?', row.id)
    assert.equal(migrated.legacy_status, 3)
    assert.equal(migrated.status, 0)
    assert.equal(migrated.submission_status, 'draft')
    assert.equal(migrated.score, 0)
    assert.equal(migrated.media, '/uploads/video.mp4')
    await teacher.delete(path).expect(200)
    await teacher.delete(path).expect(404)
    assert.deepEqual(await db.all('PRAGMA foreign_key_check'), [])
  } finally { await f.database.pool.end() }
})
