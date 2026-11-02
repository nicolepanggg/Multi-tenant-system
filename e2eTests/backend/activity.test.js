import { initializeDatabase } from '../../backend/db/database.js'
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
    const created = await admin.post('/api/import/activities').send({ titleEn: 'Activity A', titleZh: '\u6d3b\u52d5', academicYear: '2026/27', period: '1', description: 'Test', details: { venue: 'Hall' }, author: 'spoofed', userCode: 'spoofed', schoolCode: 'school-b' }).expect(201)
    const id = created.body.data.id
    assert.equal(created.body.data.schoolCode, 'school-a')
    assert.equal(created.body.data.author, 'admin')
    assert.equal(created.body.data.userCode, undefined)
    assert.match(created.body.data.activityCode, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    assert.equal(created.body.data.sourceType, 'manual')
    assert.deepEqual(created.body.data.details, { venue: 'Hall' })
    const code = created.body.data.activityCode
    const addParticipant = (activityCode, schoolCode = 'school-a') => db.run(`INSERT INTO activity_list
      (activity_code, school_code, user_code, author, updated_by) VALUES (?, ?, 'admin', 'admin', 'admin')`, activityCode, schoolCode)
    await assert.rejects(addParticipant('missing'), /FOREIGN KEY/)
    await assert.rejects(addParticipant(code, 'school-b'), /FOREIGN KEY/)
    await addParticipant(code)
    await assert.rejects(addParticipant(code), /UNIQUE/)
    await admin.delete(`/api/activities/${id}`).expect(409)
    await db.run('DELETE FROM activity_list WHERE activity_code = ?', code)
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
    assert.equal(updated.body.data.activityCode, code)
    assert.equal(updated.body.data.titleZh, '\u6d3b\u52d5')
    assert.equal(updated.body.data.descriptionEn, 'Test')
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

test('legacy activity migration preserves records and is repeatable', async () => {
  const { db, database } = await createFixture()
  try {
    await db.run('DROP TABLE activity_list')
    await db.run('DROP TABLE activity')
    await db.run(`CREATE TABLE activity (
      id INTEGER PRIMARY KEY, school_code TEXT, user_code TEXT, author TEXT,
      updated_by TEXT, source_type TEXT, title TEXT, description TEXT, details TEXT,
      create_at TEXT, update_at TEXT)`)
    await db.run(`INSERT INTO activity VALUES
      (7, 'school-a', 'admin', 'admin', 'admin', 'manual', 'Legacy', 'Old description', '{}',
        '2026-01-01 00:00:00', '2026-01-02 00:00:00')`)
    await initializeDatabase({ db })
    await initializeDatabase({ db })
    const row = await db.get('SELECT * FROM activity WHERE id = 7')
    assert.equal(row.title_en, 'Legacy')
    assert.equal(row.description_en, 'Old description')
    assert.equal(row.title_zh, '')
    assert.equal(row.user_code, undefined)
    assert.equal(row.create_at, '2026-01-01 00:00:00')
    assert.ok(row.activity_code.startsWith('school-a_Legacy_'))
    assert.deepEqual(await db.all('SELECT * FROM activity_list'), [])
    assert.deepEqual(await db.all('PRAGMA foreign_key_check'), [])
  } finally { await database.pool.end() }
})

test('participant integer-link migration preserves links and audit data', async () => {
  const { db, database } = await createFixture()
  try {
    await db.run('DROP TABLE activity_list')
    await db.run('CREATE UNIQUE INDEX legacy_activity_id ON activity(school_code, id)')
    await db.run(`INSERT INTO activity (id, school_code, activity_code, author, updated_by, title_en)
      VALUES (42, 'school-a', 'existing-code', 'admin', 'admin', 'Activity')`)
    await db.run(`CREATE TABLE activity_list (
      id INTEGER PRIMARY KEY, activity_id INTEGER NOT NULL, school_code TEXT NOT NULL,
      user_code TEXT NOT NULL, author TEXT NOT NULL, updated_by TEXT NOT NULL,
      status INTEGER NOT NULL, score INTEGER NOT NULL, create_at TEXT NOT NULL, update_at TEXT NOT NULL,
      FOREIGN KEY (school_code, activity_id) REFERENCES activity(school_code, id))`)
    await db.run(`INSERT INTO activity_list VALUES
      (9, 42, 'school-a', 'teacher', 'admin', 'admin', 2, 80, 'created', 'updated')`)
    await initializeDatabase({ db })
    await initializeDatabase({ db })
    const row = await db.get('SELECT * FROM activity_list WHERE id = 9')
    assert.deepEqual({ ...row }, {
      id: 9, activity_code: 'existing-code', school_code: 'school-a', user_code: 'teacher', author: 'admin',
      updated_by: 'admin', status: 0, legacy_status: 2, score: 80, impression: '', media: '',
      submission_status: 'draft', submission_at: null, grade_submitted_by: null, grade_submitted_at: null, approval_round: 0, create_at: 'created', update_at: 'updated',
    })
    assert.equal((await db.get('SELECT activity_code FROM activity WHERE id = 42')).activity_code, 'existing-code')
    assert.deepEqual(await db.all('PRAGMA foreign_key_check'), [])
    await assert.rejects(db.run('DELETE FROM activity WHERE id = 42'), /FOREIGN KEY/)
  } finally { await database.pool.end() }
})
