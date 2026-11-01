import { config } from '../config.js'
import { createDatabase, initializeDatabase } from '../db/database.js'
import { hashPassword } from '../utils/password.js'
import { asNonEmptyString } from '../utils/validation.js'

const [code, password, name = 'Developer'] = process.argv.slice(2)
const userCode = asNonEmptyString(code, 'userCode', 100)
const secret = asNonEmptyString(password, 'password', 200)
const chiName = asNonEmptyString(name, 'chiName', 100)
const database = createDatabase(config)
try {
  await initializeDatabase(database)
  await database.db.run(`INSERT INTO developer_accounts (user_code, chi_name, password_hash)
    VALUES (?, ?, ?) ON CONFLICT(user_code) DO UPDATE SET
    chi_name = excluded.chi_name, password_hash = excluded.password_hash, is_active = 1`,
  userCode, chiName, await hashPassword(secret))
  console.log(`Developer ${userCode} is ready`)
} finally { await database.pool.end() }
