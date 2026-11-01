import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import { createFixture, credentials } from '../helpers/fixture.js'
import { setSchoolTemplateAccess } from '../../backend/scripts/template-access.js'

for (const automaticRole of ['admin', 'super_admin']) {
test(`${automaticRole} automatically uses only its school enabled templates`, async () => {
  const { db, database, app } = await createFixture()
  try {
    await db.run("UPDATE users SET role_code = ? WHERE user_code = 'admin'", automaticRole)
    const admin = request.agent(app)
    const other = request.agent(app)
    await admin.post('/api/login').send(credentials).expect(200)
    await other.post('/api/login').send({ ...credentials, schoolCode: 'school-b' }).expect(200)
    const school = await db.get("SELECT id FROM schools WHERE school_code = 'school-a'")
    await setSchoolTemplateAccess(db, 'grant', school.id, 'auto', 'Automatic')
    assert.deepEqual((await admin.get('/api/templates').expect(200)).body.data.map(row => row.templateCode), ['auto'])
    await admin.get('/api/templates/auto').expect(200)
    await other.get('/api/templates/auto').expect(403)
    assert.deepEqual((await other.get('/api/templates').expect(200)).body.data, [])
    await admin.put(`/api/roles/by-code/${automaticRole}/templates`).send({ templateCodes: [] }).expect(200)
    await admin.get('/api/templates/auto').expect(200)
    await setSchoolTemplateAccess(db, 'revoke', school.id, 'auto')
    await admin.get('/api/templates/auto').expect(403)
    await setSchoolTemplateAccess(db, 'grant', school.id, 'auto')
    await admin.get('/api/templates/auto').expect(200)
  } finally { await database.pool.end() }
})

}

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
    assert.deepEqual(schoolOptions.body.data[0].roleCodes, ['admin', 'super_admin'])
    const codeUrl = '/api/roles/by-code/teacher/templates'
    await request(app).put(codeUrl).send({ templateCodes: [] }).expect(401)
    await teacher.put(codeUrl).send({ templateCodes: [] }).expect(403)
    await admin.put('/api/roles/by-code/missing/templates').send({ templateCodes: [] }).expect(404)
    const codeGrant = await admin.put(codeUrl).send({ templateCodes: ['tpl_activity'] }).expect(200)
    assert.equal(codeGrant.body.data.roleCode, 'teacher')
    assert.equal(codeGrant.body.data.roleId, teacherRole.id)
    assert.deepEqual((await admin.get('/api/school/templates').expect(200)).body.data[0].roleCodes, ['admin', 'super_admin', 'teacher'])
    assert.equal((await db.all('SELECT * FROM role_templates WHERE role_id = ?', foreignRole.id)).length, 0)
    await otherSchool.put(codeUrl).send({ templateCodes: ['tpl_activity'] }).expect(403)
    await admin.put(codeUrl).send({ templateCodes: ['not-enabled'] }).expect(403)
    await teacher.get('/api/templates/tpl_activity').expect(200)
    await admin.put(codeUrl).send({ templateCodes: [] }).expect(200)
    assert.deepEqual((await admin.get('/api/school/templates').expect(200)).body.data[0].roleCodes, ['admin', 'super_admin'])
    assert.equal(schoolOptions.body.data[0].templateCode, 'tpl_activity')
    // Teachers need explicit role grants; administrators have automatic access.
    await teacher.get('/api/templates/tpl_activity').expect(403)
    await admin.get('/api/templates/tpl_activity').expect(200)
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
    await db.run("INSERT INTO roles (school_code, role_code, role_name, author) VALUES ('school-b', 'foreign-only', 'Foreign', 'test')")
    const foreignOnly = await db.get("SELECT id FROM roles WHERE school_code = 'school-b' AND role_code = 'foreign-only'")
    await db.run('INSERT INTO role_templates (role_id, template_code) VALUES (?, ?)', foreignOnly.id, 'tpl_activity')
    assert.deepEqual((await admin.get('/api/school/templates').expect(200)).body.data[0].roleCodes, ['admin', 'super_admin', 'teacher'])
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
