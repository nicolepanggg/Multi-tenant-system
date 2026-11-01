import { config } from '../config.js'
import { createDatabase, initializeDatabase } from '../db/database.js'
import { hashPassword } from '../utils/password.js'
import { SQLITE_DATABASE_SCHEMA } from '../db/schema.js'

const [userCode, password, chiName = '系統管理員', requestedRole = 'super_admin', schoolCode = 'default'] = process.argv.slice(2)
const role = requestedRole === 'superAdmin' ? 'super_admin' : requestedRole
if (!userCode || !password || !['admin', 'super_admin'].includes(role)) {
  console.error('Usage: node scripts/create-user.js <userCode> <password> [chiName] [role] [schoolCode]')
  process.exit(1)
}

const database = createDatabase(config)
try {
  await initializeDatabase(database)
  const schema = SQLITE_DATABASE_SCHEMA
  await database.db.transaction((db) => schema.seeds(db, schoolCode, schoolCode))
  const existingRole = await database.db.get('SELECT role_code FROM roles WHERE role_code = ? AND school_code = ?', role, schoolCode)
  if (!existingRole) throw new Error(`Role ${role} does not exist`)
  await database.db.run(
    `INSERT INTO users (school_code, user_code, chi_name, role_code, password_hash)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT DO UPDATE SET chi_name = excluded.chi_name, role_code = excluded.role_code, password_hash = excluded.password_hash, session_version = users.session_version + 1, is_active = TRUE`,
    schoolCode,
    userCode,
    chiName,
    role,
    await hashPassword(password),
  )
  console.log(`User ${userCode} is ready with role ${role}`)
} finally {
  await database.pool.end()
}
