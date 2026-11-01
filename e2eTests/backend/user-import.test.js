import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import ExcelJS from 'exceljs'
import { createFixture, credentials } from '../helpers/fixture.js'

test('user JSON and Excel batches preserve isolation and report failed rows', async () => {
  const { app, db, database } = await createFixture()
  try {
    const agent = request.agent(app)
    await agent.post('/api/login').send(credentials).expect(200)
    const user = { userCode: 'batch-user', chiName: 'Teacher', role: 'teacher', password: 'password123', schoolCode: 'school-b' }
    const result = await agent.post('/api/import/users').send([user, user, { ...user, userCode: 'blocked', role: 'admin' }, null]).expect(200)
    assert.equal(result.body.created, 1)
    assert.equal(result.body.failed, 3)
    assert.deepEqual(result.body.report.map(row => row.row), [2, 3, 4])
    assert.equal(await db.get("SELECT id FROM users WHERE school_code = 'school-b' AND user_code = 'batch-user'"), null)
    const book = new ExcelJS.Workbook()
    const sheet = book.addWorksheet('Users')
    sheet.addRow(['userCode', 'chiName', 'role', 'password', 'isActive'])
    sheet.addRow(['batch-user', 'Updated', 'teacher', 'password456', false])
    sheet.addRow(['excel-user', 'Excel', 'teacher', 'password123', true])
    sheet.addRow(['bad-role', 'Bad', 'missing-role', 'password123', true])
    const excel = await agent.post('/api/import/users').attach('file', Buffer.from(await book.xlsx.writeBuffer()), 'users.xlsx').expect(200)
    assert.equal(excel.body.updated, 1)
    assert.equal(excel.body.created, 1)
    assert.equal(excel.body.report[0].row, 4)
    assert.equal((await db.get("SELECT chi_name FROM users WHERE school_code = 'school-a' AND user_code = 'batch-user'")).chi_name, 'Updated')
    const json = await agent.post('/api/import/users').attach('file', Buffer.from(JSON.stringify([{ ...user, userCode: 'json-user' }])), 'users.json').expect(200)
    assert.equal(json.body.created, 1)
    await db.run("CREATE TRIGGER reject_user BEFORE INSERT ON users WHEN NEW.user_code = 'reject' BEGIN SELECT RAISE(ABORT, 'test rejection'); END")
    const partial = await agent.post('/api/import/users').send([{ ...user, userCode: 'reject' }, { ...user, userCode: 'after-reject' }]).expect(200)
    assert.equal(partial.body.failed, 1)
    assert.equal(partial.body.created, 1)
    await agent.post('/api/import/users').send([]).expect(400)
    await agent.post('/api/import/users').send(Array(201).fill(user)).expect(400)
    await agent.post('/api/import/users').attach('file', Buffer.from('bad'), 'users.xlsx').expect(400)
    await agent.post('/api/import/users').attach('file', Buffer.from('{}'), 'users.json').expect(400)
    await agent.post('/api/import/users').attach('file', Buffer.alloc(2 * 1024 * 1024 + 1), 'users.xlsx').expect(400)
    await request(app).post('/api/import/users').send([user]).expect(401)
  } finally { await database.pool.end() }
})
