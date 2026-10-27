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
        `INSERT INTO roles (role_code, role_name, author)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE role_name = VALUES(role_name), author = VALUES(author), update_at = CURRENT_TIMESTAMP`,
        roleCode,
        roleName,
        request.user.role,
      )
      const savedRole = await db.get(
        `SELECT id AS roleId, role_code AS roleCode, role_name AS roleName, author,
          create_at AS createdAt, update_at AS updatedAt
         FROM roles WHERE role_code = ?`,
        roleCode,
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
      if (PROTECTED_ROLE_CODES.has(role)) {
        return response.status(403).json({ success: false, message: 'Admin accounts must be created with the local bootstrap script' })
      }
      const existingRole = await db.get('SELECT role_code FROM roles WHERE role_code = ?', role)
      if (!existingRole) throw new TypeError('role does not exist')
      const passwordHash = await hashPassword(asNonEmptyString(input.password, 'password', 200))
      const isActive = input.isActive === undefined ? true : asBoolean(input.isActive, 'isActive')

      const result = await db.run(
        `INSERT INTO users (user_code, chi_name, eng_name, role_code, is_active, password_hash)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE chi_name = VALUES(chi_name), eng_name = VALUES(eng_name),
           role_code = VALUES(role_code), is_active = VALUES(is_active), password_hash = VALUES(password_hash)`,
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
