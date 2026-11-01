import { asNonEmptyString } from '../utils/validation.js'
import { hashPassword } from '../utils/password.js'
import { PROTECTED_ROLE_CODES } from '../utils/roles.js'

export const registerUsersRoutes = (app, { db, auth }) => {
  app.patch('/api/users/:userCode/password', auth.requireAuth, auth.requireAdmin, async (request, response) => {
    const userCode = asNonEmptyString(request.params.userCode, 'userCode', 100)
    const password = asNonEmptyString(request.body?.password, 'password', 200)
    const passwordHash = await hashPassword(password)
    const result = await db.transaction(async tx => {
      const user = await tx.get('SELECT id, role_code FROM users WHERE school_code = ? AND user_code = ?', request.user.schoolCode, userCode)
      if (!user) return { status: 404, message: 'User not found' }
      if (PROTECTED_ROLE_CODES.has(user.role_code)) return { status: 403, message: 'Protected accounts must be managed through platform administration' }
      await tx.run(`UPDATE users SET password_hash = ?, session_version = session_version + 1,
        update_at = CURRENT_TIMESTAMP WHERE id = ? AND school_code = ?`, passwordHash, user.id, request.user.schoolCode)
      return { status: 200 }
    })
    if (result.status !== 200) return response.status(result.status).json({ success: false, message: result.message })
    response.json({ success: true, data: { userCode, message: 'Password reset; existing sessions revoked' } })
  })
  app.get('/api/users', auth.requireAuth, auth.requireAdmin, async (request, response, next) => {
    try {
      const users = await db.all(
        'SELECT id AS userId, school_code AS schoolCode, user_code AS userCode, chi_name AS chiName, eng_name AS engName, role_code AS role, is_active AS isActive, create_at AS createdAt FROM users WHERE school_code = ? ORDER BY id',
        request.user.schoolCode,
      )
      response.json({ success: true, data: users })
    } catch (error) {
      next(error)
    }
  })

}


