import { hashPassword } from '../utils/password.js'
import { asBoolean, asNonEmptyString, isValidationError } from '../utils/validation.js'
import { normalizeRoleCode, PROTECTED_ROLE_CODES } from '../utils/roles.js'

export const registerImportRoutes = (app, { db, auth }) => {
  app.post('/api/import/roles', auth.requireAuth, auth.requireAdmin, async (request, response, next) => {
    try {
      const roleName = asNonEmptyString(request.body?.roleName, 'roleName', 100)
      const roleCode = normalizeRoleCode(roleName)
      if (!roleCode || roleCode.length > 100) throw new TypeError('roleCode is invalid')
      if (PROTECTED_ROLE_CODES.has(roleCode)) {
        return response.status(403).json({ success: false, message: 'The admin and super_admin roles are protected' })
      }

      const result = await db.run(
        `INSERT INTO roles (school_code, role_code, role_name, author)
         VALUES (?, ?, ?, ?)
         ON CONFLICT DO UPDATE SET role_name = excluded.role_name, author = excluded.author, update_at = CURRENT_TIMESTAMP`,
        request.user.schoolCode,
        roleCode,
        roleName,
        request.user.role,
      )
      const savedRole = await db.get(
        `SELECT id AS roleId, role_code AS roleCode, role_name AS roleName, author,
          create_at AS createdAt, update_at AS updatedAt
         FROM roles WHERE role_code = ? AND school_code = ?`,
        roleCode,
        request.user.schoolCode,
      )
      return response.json({
        success: true,
        data: savedRole ? { ...savedRole, isProtected: false } : {
          roleId: result.insertId,
          roleCode,
          roleName,
          author: request.user.role,
          isProtected: false,
        },
      })
    } catch (error) {
      if (isValidationError(error)) {
        return response.status(400).json({ success: false, message: error.message })
      }
      return next(error)
    }
  })

  app.post('/api/import/users', auth.requireAuth, auth.requireAdmin, async (request, response, next) => {
    try {
      const input = request.body ?? {}
      const userCode = asNonEmptyString(input.userCode ?? input.userId, 'userCode', 100)
      const chiName = asNonEmptyString(input.chiName, 'chiName', 100)
      const engName = input.engName == null || input.engName === ''
        ? null
        : asNonEmptyString(input.engName, 'engName', 100)
      const role = asNonEmptyString(input.role, 'role', 100)
      if (PROTECTED_ROLE_CODES.has(role) && !(request.auth?.principalType === 'developer' && ['admin', 'super_admin'].includes(role))) {
        return response.status(403).json({ success: false, message: 'Admin accounts must be created with the local bootstrap script' })
      }
      const existingRole = await db.get('SELECT role_code FROM roles WHERE role_code = ? AND school_code = ?', role, request.user.schoolCode)
      if (!existingRole) throw new TypeError('role does not exist')
      const existingUser = await db.get('SELECT role_code FROM users WHERE user_code = ? AND school_code = ?', userCode, request.user.schoolCode)
      if (existingUser && PROTECTED_ROLE_CODES.has(existingUser.role_code) && request.auth?.principalType !== 'developer') {
        return response.status(403).json({ success: false, message: 'Admin accounts must be managed with the local bootstrap script' })
      }
      const passwordHash = await hashPassword(asNonEmptyString(input.password, 'password', 200))
      const isActive = input.isActive === undefined ? true : asBoolean(input.isActive, 'isActive')

      const result = await db.run(
        `INSERT INTO users (school_code, user_code, chi_name, eng_name, role_code, is_active, password_hash)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT DO UPDATE SET chi_name = excluded.chi_name, eng_name = excluded.eng_name,
           role_code = excluded.role_code, is_active = excluded.is_active, password_hash = excluded.password_hash`,
        request.user.schoolCode,
        userCode,
        chiName,
        engName,
        role,
        isActive,
        passwordHash,
      )
      return response.json({
        success: true,
        data: { userCode, chiName, engName, role, isActive, changed: result.affectedRows > 0 },
      })
    } catch (error) {
      if (isValidationError(error)) {
        return response.status(400).json({ success: false, message: error.message })
      }
      return next(error)
    }
  })
}
