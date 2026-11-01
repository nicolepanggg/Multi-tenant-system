import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import { createFixture, credentials } from '../helpers/fixture.js'
import { hashPassword } from '../../backend/utils/password.js'

test('developer manages schools and templates while school accounts remain isolated', async () => {
  const { db, database, app } = await createFixture()
  try {
    await db.run('INSERT INTO developer_accounts (user_code, chi_name, password_hash) VALUES (?, ?, ?)', 'developer-admin', 'Developer', await hashPassword(credentials.password))
    const dev = request.agent(app)
    const beforeInvalidJson = await db.all('SELECT * FROM schools ORDER BY id')
    const invalidJson = await request(app).post('/api/developer/import/schools')
      .set('Content-Type', 'application/json')
      .send('[{"school_code":"octopus-school","school_name_chi":"School","school_name_eng":"Octopus School",}]')
      .expect(400)
    assert.match(invalidJson.body.message, /Invalid JSON/)
    assert.ok(invalidJson.body.requestId)
    assert.deepEqual(await db.all('SELECT * FROM schools ORDER BY id'), beforeInvalidJson)
    const school = request.agent(app)
    await request(app).get('/api/developer/schools').expect(401)
    await school.post('/api/login').send(credentials).expect(200)
    await school.get('/api/developer/schools').expect(403)
    await school.post('/api/developer/import/templates').send({ templateCode: 'x', templateName: 'X' }).expect(403)
    for (const roleName of ['developer-admin']) {
      await school.post('/api/import/roles').send({ roleName }).expect(200)
      await school.post('/api/import/users').send({ userCode: 'evil', chiName: 'Evil', role: roleName, password: credentials.password }).expect(403)
    }
    await dev.post('/api/developer/login').send({ userCode: 'developer-admin', password: 'wrong' }).expect(401)
    await dev.post('/api/developer/login').send({ userCode: 'developer-admin', password: credentials.password }).expect(200)
    assert.equal((await dev.get('/api/developer/schools').expect(200)).body.data.length, 3)
    await dev.post('/api/developer/import/schools').send({ schoolCode: 'school-c', schoolName: 'School C' }).expect(200)
    await dev.post('/api/developer/import/schools').send({ schoolCode: 'school-c', schoolNameChi: 'School C Chinese', schoolNameEng: 'School C English' }).expect(200)
    let savedSchool = await db.get("SELECT * FROM schools WHERE school_code = 'school-c'")
    assert.equal(savedSchool.school_name_chi, 'School C Chinese')
    assert.equal(savedSchool.school_name_eng, 'School C English')
    await dev.post('/api/developer/import/schools').send({ schoolCode: 'school-c', schoolNameChi: 'Renamed' }).expect(200)
    assert.equal((await db.get("SELECT * FROM schools WHERE school_code = 'school-c'")).school_name_eng, 'School C English')
    assert.equal((await dev.post('/api/developer/import/schools').send({ schoolCode: 'school-c', schoolNameChi: 'Renamed', schoolNameEng: 123 }).expect(200)).body.failed, 1)
    for (const empty of [null, '']) {
      await dev.post('/api/developer/import/schools').send({ schoolCode: 'school-c', schoolNameChi: 'Renamed', schoolNameEng: empty }).expect(200)
      savedSchool = await db.get("SELECT * FROM schools WHERE school_code = 'school-c'")
      assert.equal(savedSchool.school_name_eng, null)
    }
    const existingSchool = await db.get("SELECT * FROM schools WHERE school_code = 'school-c'")
    const successfulBatch = await dev.post('/api/developer/import/schools').send([
      { school_code: 'school-c', school_name_chi: 'Updated C', school_name_eng: 'English C' },
      { school_code: 'school-d', school_name_chi: 'New D', school_name_eng: 'English D' },
    ]).expect(200)
    assert.equal(successfulBatch.body.created, 1)
    assert.equal(successfulBatch.body.updated, 1)
    assert.equal(successfulBatch.body.failed, 0)
    assert.equal(successfulBatch.body.success, true)
    assert.equal(Object.hasOwn(successfulBatch.body, 'report'), false)
    const updatedSchool = await db.get("SELECT * FROM schools WHERE school_code = 'school-c'")
    assert.equal(updatedSchool.id, existingSchool.id)
    assert.equal(updatedSchool.school_name_chi, 'Updated C')
    assert.equal(updatedSchool.school_name_eng, 'English C')
    assert.equal((await db.get("SELECT * FROM schools WHERE school_code = 'school-d'")).school_name_eng, 'English D')
    assert.equal((await db.all("SELECT * FROM roles WHERE school_code = 'school-d'")).length, 2)
    await dev.post('/api/developer/import/schools').send([]).expect(400)
    const mixed = await dev.post('/api/developer/import/schools').send([
      null,
      { school_code: 'school-e', school_name_chi: 'New E' },
      { school_code: 'bad' },
      { school_code: 'school-e', school_name_chi: 'Duplicate' },
    ]).expect(200)
    assert.equal(mixed.body.created, 1)
    assert.equal(mixed.body.updated, 0)
    assert.equal(mixed.body.failed, 3)
    assert.equal(mixed.body.success, false)
    assert.deepEqual(mixed.body.report.map(row => row.row), [1, 3, 4])
    assert.match(mixed.body.report[1].reason, /school_name_chi/)
    assert.match(mixed.body.report[2].reason, /Duplicate/)
    assert.ok(await db.get("SELECT id FROM schools WHERE school_code = 'school-e'"))
    // Fail after the school is inserted, verifying rollback includes its seeded roles.
    await db.run("CREATE TRIGGER reject_school BEFORE INSERT ON roles WHEN NEW.school_code = 'reject-me' BEGIN SELECT RAISE(ABORT, 'test rejection'); END")
    const partial = await dev.post('/api/developer/import/schools').send([
      { school_code: 'school-c', school_name_chi: 'Saved C' },
      { school_code: 'reject-me', school_name_chi: 'Rejected' },
      { school_code: 'school-f', school_name_chi: 'New F' },
    ]).expect(200)
    assert.equal(partial.body.created, 1)
    assert.equal(partial.body.updated, 1)
    assert.equal(partial.body.failed, 1)
    assert.equal(partial.body.report.length, 1)
    assert.equal(partial.body.report[0].row, 2)
    assert.ok(partial.body.report[0].reason)
    assert.equal(await db.get("SELECT id FROM schools WHERE school_code = 'reject-me'"), null)
    assert.equal((await db.get("SELECT * FROM schools WHERE school_code = 'school-c'")).school_name_chi, 'Saved C')
    assert.ok(await db.get("SELECT id FROM schools WHERE school_code = 'school-f'"))
    await db.run('DROP TRIGGER reject_school')
    for (const code of ['school-a', 'school-b']) {
      const users = await dev.get(`/api/developer/schools/${code}/users`).expect(200)
      assert.ok(users.body.data.every(user => user.schoolCode === code))
      assert.ok(users.body.data.every(user => !('password_hash' in user)))
    }
    await dev.post('/api/developer/schools/school-c/import/users').send({ userCode: 'admin', chiName: 'Admin C', role: 'admin', password: credentials.password }).expect(200)
    await dev.post('/api/developer/import/templates').send({ templateCode: 'tpl_test', templateName: 'Test' }).expect(200)
    await dev.put('/api/developer/schools/school-a/templates/tpl_test').expect(200)
    const grants = await dev.get('/api/developer/school-templates').expect(200)
    assert.deepEqual(grants.body.data, [{ school_code: 'school-a', template_code: 'tpl_test' }])
    const role = await db.get("SELECT id FROM roles WHERE school_code = 'school-a' AND role_code = 'teacher'")
    await dev.put(`/api/developer/schools/school-a/roles/${role.id}/templates`).send({ templateCodes: ['tpl_test'] }).expect(200)
    await dev.put(`/api/developer/schools/school-b/roles/${role.id}/templates`).send({ templateCodes: [] }).expect(404)
    const isolated = await school.get('/api/users?schoolCode=school-b').expect(200)
    assert.ok(isolated.body.data.every(user => user.schoolCode === 'school-a'))
    await dev.delete('/api/developer/schools/school-a/templates/tpl_test').expect(200)
    assert.equal((await db.all('SELECT rt.* FROM role_templates rt JOIN roles r ON r.school_code = rt.school_code AND r.role_code = rt.role_code WHERE r.id = ?', role.id)).length, 0)
    await dev.put('/api/developer/schools/school-a/templates/tpl_test').expect(200)
    assert.equal((await db.all('SELECT rt.* FROM role_templates rt JOIN roles r ON r.school_code = rt.school_code AND r.role_code = rt.role_code WHERE r.id = ?', role.id)).length, 0)
    await dev.delete('/api/developer/templates/tpl_test').expect(200)
    assert.equal((await db.all('SELECT * FROM school_templates')).length, 0)
    await db.run('UPDATE developer_accounts SET is_active = 0')
    await dev.get('/api/developer/schools').expect(401)
    await dev.post('/api/developer/login').send({ userCode: 'developer-admin', password: credentials.password }).expect(401)
  } finally { await database.pool.end() }
})
