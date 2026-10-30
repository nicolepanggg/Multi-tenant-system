import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { createDatabase, initializeDatabase } from '../../backend/db/database.js'
import { createApp } from '../../backend/app.js'
import { hashPassword } from '../../backend/utils/password.js'

test('SQLite persists data and supports cookie login, upserts and role constraints', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'sheklei-sqlite-'))
  const options = { dbType: 'sqlite', sqlitePath: join(directory, 'data', 'test.sqlite') }
  let database = createDatabase(options)
  try {
    await initializeDatabase(database)
    await initializeDatabase(database)
    const { db } = database
    assert.equal((await db.all('SELECT * FROM roles')).length, 2)
    await db.run(`INSERT INTO users (school_code, user_code, chi_name, role_code, password_hash)
      VALUES ('default', ?, ?, ?, ?) ON CONFLICT DO UPDATE SET password_hash = excluded.password_hash`,
    'admin', '管理員', 'super_admin', await hashPassword('test-password'))
    const agent = request.agent(createApp({ db }))
    await agent.post('/api/login').send({ schoolCode: 'default', userCode: 'admin', password: 'test-password' }).expect(200)
    await agent.get('/api/auth/me').expect(200)
    await agent.post('/api/import/roles').send({ roleName: 'Teacher' }).expect(200)
    await agent.post('/api/import/roles').send({ roleName: 'Teacher' }).expect(200)
    const user = { userCode: 'teacher1', chiName: '老師', role: 'teacher', password: 'password1' }
    await agent.post('/api/import/users').send(user).expect(200)
    await agent.post('/api/import/users').send({ ...user, chiName: '新名稱', isActive: false }).expect(200)
    const saved = await db.get('SELECT * FROM users WHERE user_code = ?', 'teacher1')
    assert.equal(saved.chi_name, '新名稱')
    assert.equal(saved.is_active, 0)
    const role = await db.get('SELECT id FROM roles WHERE role_code = ?', 'teacher')
    await agent.patch('/api/update/roles').send({ id: role.id, roleName: 'Teachers' }).expect(200)
    await agent.delete(`/api/update/roles/${role.id}`).expect(409)
    await db.run('DELETE FROM users WHERE user_code = ?', 'teacher1')
    await agent.delete(`/api/update/roles/${role.id}`).expect(200)
    await agent.post('/api/logout').expect(200)
    await agent.get('/api/auth/me').expect(401)
    await database.pool.end()
    database = createDatabase(options)
    await initializeDatabase(database)
    assert.equal((await database.db.get('SELECT chi_name FROM users WHERE user_code = ?', 'admin')).chi_name, '管理員')
  } finally {
    await database.pool.end()
    await rm(directory, { recursive: true, force: true })
  }
})

test('SQLite rolls back failed transactions and serializes concurrent operations', async () => {
  const database = createDatabase({ dbType: 'sqlite', sqlitePath: ':memory:' })
  try {
    await initializeDatabase(database)
    const transaction = database.db.transaction(async (db) => {
      await db.run("INSERT INTO roles (school_code, role_code, role_name, author) VALUES ('default', ?, ?, ?)", 'temp', 'Temp', 'test')
      await new Promise((resolve) => setTimeout(resolve, 10))
      throw new Error('rollback')
    })
    const read = database.db.get('SELECT * FROM roles WHERE role_code = ?', 'temp')
    await assert.rejects(transaction, /rollback/)
    assert.equal(await read, null)
  } finally {
    await database.pool.end()
  }
})
