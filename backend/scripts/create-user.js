import { config } from '../config.js'
import { createDatabase, initializeDatabase } from '../db/database.js'
import { hashPassword } from '../utils/password.js'

const [userCode, password, chiName = '系統管理員', requestedRole = 'super_admin'] = process.argv.slice(2)
const role = requestedRole === 'superAdmin' ? 'super_admin' : requestedRole
if (!userCode || !password || !['admin', 'super_admin'].includes(role)) {
  console.error('Usage: node scripts/create-user.js <userCode> <password> [chiName] [role]')
  process.exit(1)
}

const database = createDatabase(config.mysql)
try {
  await initializeDatabase(database)
  const existingRole = await database.db.get('SELECT role_code FROM roles WHERE role_code = ?', role)
  if (!existingRole) throw new Error(`Role ${role} does not exist`)
  await database.db.run(
    `INSERT INTO users (user_code, chi_name, role_code, password_hash)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE chi_name = VALUES(chi_name), role_code = VALUES(role_code), password_hash = VALUES(password_hash), is_active = TRUE`,
    userCode,
    chiName,
    role,
    await hashPassword(password),
  )
  console.log(`User ${userCode} is ready with role ${role}`)
} finally {
  await database.pool.end()
}
