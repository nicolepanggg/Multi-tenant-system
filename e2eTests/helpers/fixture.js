import { createDatabase, initializeDatabase } from '../../backend/db/database.js'
import { SQLITE_DATABASE_SCHEMA } from '../../backend/db/schema.js'
import { hashPassword } from '../../backend/utils/password.js'
import { createApp } from '../../backend/app.js'
import { config } from '../../backend/config.js'

export const credentials = { schoolCode: 'school-a', userCode: 'admin', password: 'e2e-password' }

export const createFixture = async () => {
  const database = createDatabase({ sqlitePath: ':memory:' })
  try {
    await initializeDatabase(database)
    const passwordHash = await hashPassword(credentials.password)
    for (const school of ['school-a', 'school-b']) {
      await database.db.transaction((db) => SQLITE_DATABASE_SCHEMA.seeds(db, school, school))
      await database.db.run(`INSERT INTO roles (school_code, role_code, role_name, author)
        VALUES (?, 'teacher', 'Teacher', 'system')`, school)
      for (const [code, role, active] of [['admin', 'admin', 1], ['teacher', 'teacher', 1], ['disabled', 'teacher', 0]]) {
        await database.db.run(`INSERT INTO users (school_code, user_code, role_code, chi_name, password_hash, is_active)
          VALUES (?, ?, ?, ?, ?, ?)`, school, code, role, `${school}-${code}`, passwordHash, active)
      }
    }
    const appConfig = { ...config, frontendOrigins: ['http://localhost:4185'] }
    return { database, db: database.db, app: createApp({ db: database.db, appConfig }) }
  } catch (error) {
    await database.pool.end()
    throw error
  }
}
