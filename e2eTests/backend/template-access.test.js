import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import { createFixture, credentials } from '../helpers/fixture.js'
import { setSchoolTemplateAccess } from '../../backend/scripts/template-access.js'

test('developer grants use school IDs and validate schools and template references', async () => {
  const { db, database } = await createFixture()
  try {
    const school = await db.get("SELECT id FROM schools WHERE school_code = 'school-a'")
    await setSchoolTemplateAccess(db, 'grant', school.id, 'tpl_activity', 'Activity')
    await setSchoolTemplateAccess(db, 'grant', school.id, 'tpl_activity')
    assert.equal((await db.all('SELECT * FROM school_templates')).length, 1)
    await assert.rejects(setSchoolTemplateAccess(db, 'grant', 999999, 'tpl_activity'), /School not found/)
    await assert.rejects(setSchoolTemplateAccess(db, 'grant', school.id, 'missing'), /Template not found/)
    await assert.rejects(db.run('INSERT INTO school_templates (school_id, template_code) VALUES (?, ?)', school.id, 'missing'), /FOREIGN KEY/)
    await setSchoolTemplateAccess(db, 'revoke', school.id, 'tpl_activity')
    assert.equal((await db.all('SELECT * FROM school_templates')).length, 0)
  } finally { await database.pool.end() }
})

test('template access requires both grants and administrators can assign only their school entitlements', async () => {
  const { db, database, app } = await createFixture()
  try {
    const admin = request.agent(app)
    const teacher = request.agent(app)
    const otherSchool = request.agent(app)
    await admin.post('/api/login').send(credentials).expect(200)
    await teacher.post('/api/login').send({ ...credentials, userCode: 'teacher' }).expect(200)
    await otherSchool.post('/api/login').send({ ...credentials, schoolCode: 'school-b' }).expect(200)
    const school = await db.get("SELECT id FROM schools WHERE school_code = 'school-a'")
    const teacherRole = await db.get("SELECT id FROM roles WHERE school_code = 'school-a' AND role_code = 'teacher'")
    const foreignRole = await db.get("SELECT id FROM roles WHERE school_code = 'school-b' AND role_code = 'teacher'")
    const adminRole = await db.get("SELECT id FROM roles WHERE school_code = 'school-a' AND role_code = 'admin'")
    const url = `/api/roles/${teacherRole.id}/templates`
    for (const path of ['/api/templates', '/api/templates/tpl_activity', '/api/school/templates']) {
      await request(app).get(path).expect(401)
    }
    await request(app).put(url).send({ templateCodes: [] }).expect(401)
    await teacher.put(url).send({ templateCodes: [] }).expect(403)
    await teacher.get('/api/school/templates').expect(403)
    await admin.put(`/api/roles/${foreignRole.id}/templates`).send({ templateCodes: [] }).expect(404)
    await admin.put(url).send({ templateCodes: 'bad' }).expect(400)
    await admin.put(url).send({ templateCodes: [''] }).expect(400)

    await setSchoolTemplateAccess(db, 'grant', school.id, 'tpl_activity', 'Activity')
    const schoolOptions = await admin.get('/api/school/templates').expect(200)
    assert.equal(schoolOptions.body.data[0].templateCode, 'tpl_activity')
    // A school grant alone does not grant access, including for administrators.
    await teacher.get('/api/templates/tpl_activity').expect(403)
    await admin.get('/api/templates/tpl_activity').expect(403)
    await admin.put(url).send({ templateCodes: ['tpl_activity', 'tpl_activity'] }).expect(200)
    await admin.put(`/api/roles/${adminRole.id}/templates`).send({ templateCodes: ['tpl_activity'] }).expect(200)
    await admin.get('/api/templates/tpl_activity').expect(200)
    const visible = await teacher.get('/api/templates').expect(200)
    assert.deepEqual(visible.body.data.map((row) => row.templateCode), ['tpl_activity'])
    await teacher.get('/api/templates/tpl_activity').expect(200)
    await teacher.get('/api/templates/missing').expect(403)

    await admin.put(url).send({ templateCodes: ['tpl_activity', 'not-enabled'] }).expect(403)
    await teacher.get('/api/templates/tpl_activity').expect(200)
    const bOptions = await otherSchool.get('/api/school/templates').expect(200)
    assert.deepEqual(bOptions.body.data, [])
    await otherSchool.put(`/api/roles/${foreignRole.id}/templates`).send({ templateCodes: ['tpl_activity'], schoolId: school.id }).expect(403)
    // Even an old or manually inserted role grant cannot bypass the developer grant.
    await db.run('INSERT INTO role_templates (role_id, template_code) VALUES (?, ?)', foreignRole.id, 'tpl_activity')
    await otherSchool.get('/api/templates/tpl_activity').expect(403)

    await admin.put(url).send({ templateCodes: [] }).expect(200)
    await teacher.get('/api/templates/tpl_activity').expect(403)
    await admin.put(url).send({ templateCodes: ['tpl_activity'] }).expect(200)
    await db.run('DELETE FROM school_templates WHERE school_id = ?', school.id)
    await teacher.get('/api/templates/tpl_activity').expect(403)
    assert.deepEqual((await teacher.get('/api/templates').expect(200)).body.data, [])
    await setSchoolTemplateAccess(db, 'grant', school.id, 'tpl_activity')
    await setSchoolTemplateAccess(db, 'revoke', school.id, 'tpl_activity')
    assert.equal((await db.all('SELECT * FROM role_templates WHERE role_id = ?', teacherRole.id)).length, 0)
    await setSchoolTemplateAccess(db, 'grant', school.id, 'tpl_activity')
    await teacher.get('/api/templates/tpl_activity').expect(403)
  } finally { await database.pool.end() }
})
