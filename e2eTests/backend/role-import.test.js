import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import { createFixture, credentials } from '../helpers/fixture.js'

test('batch roles upsert by school and code and report only failed rows', async () => {
  const { app, db, database } = await createFixture()
  try {
    const agent = request.agent(app)
    await agent.post('/api/login').send(credentials).expect(200)
    const existing = await db.get("SELECT id FROM roles WHERE school_code = 'school-a' AND role_code = 'teacher'")
    const result = await agent.post('/api/import/roles').send([
      { roleCode: 'teacher', roleName: 'Class Teacher', roleName_chi: '班主任' },
      { roleCode: 'coordinator', roleName: 'Coordinator', schoolCode: 'school-b' },
      { roleCode: 'admin', roleName: 'Spoofed' },
      { roleCode: 'invalid', roleName: '' },
      { roleCode: 'coordinator', roleName: 'Duplicate' },
    ]).expect(200)
    assert.equal(result.body.created, 1)
    assert.equal(result.body.updated, 1)
    assert.equal(result.body.failed, 3)
    assert.equal(result.body.success, false)
    assert.deepEqual(result.body.report.map(row => row.row), [3, 4, 5])
    assert.match(result.body.report[0].reason, /Protected/)
    const saved = await db.get('SELECT * FROM roles WHERE id = ?', existing.id)
    assert.equal(saved.role_name, 'Class Teacher')
    assert.equal(saved.role_name_chi, '班主任')
    assert.equal((await db.get("SELECT role_name FROM roles WHERE school_code = 'school-b' AND role_code = 'teacher'")).role_name, 'Teacher')
    assert.equal(await db.get("SELECT id FROM roles WHERE school_code = 'school-b' AND role_code = 'coordinator'"), null)
    const ok = await agent.post('/api/import/roles').send([{ roleCode: 'teacher', roleName: 'Teacher' }]).expect(200)
    assert.equal(ok.body.updated, 1)
    assert.equal(ok.body.failed, 0)
    assert.equal(Object.hasOwn(ok.body, 'report'), false)
    await db.run("CREATE TRIGGER reject_role BEFORE INSERT ON roles WHEN NEW.role_code = 'reject' BEGIN SELECT RAISE(ABORT, 'test rejection'); END")
    const partial = await agent.post('/api/import/roles').send([
      { roleCode: 'reject', roleName: 'Reject' }, { roleCode: 'new-role', roleName: 'New Role' },
    ]).expect(200)
    assert.equal(partial.body.created, 1)
    assert.equal(partial.body.failed, 1)
    assert.equal(await db.get("SELECT id FROM roles WHERE role_code = 'reject'"), null)
    await agent.post('/api/import/roles').send([]).expect(400)
  } finally { await database.pool.end() }
})
