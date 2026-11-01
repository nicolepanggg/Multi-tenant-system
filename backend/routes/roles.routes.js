import { asInteger, asNonEmptyString, isValidationError } from '../utils/validation.js'
import { PROTECTED_ROLE_CODES, readRoleNameChi } from '../utils/roles.js'

const getRole = (db, id, schoolCode) => db.get(
  `SELECT id AS roleId, role_code AS roleCode, role_name AS roleName, role_name_chi AS roleName_chi, author,
    create_at AS createdAt, update_at AS updatedAt
   FROM roles WHERE id = ? AND school_code = ?`,
  id,
  schoolCode,
)

export const registerRoleRoutes = (app, { db, auth }) => {
  app.get('/api/roles', auth.requireAuth, async (request, response, next) => {
    try {
      const roles = await db.all(
        `SELECT id AS roleId, role_code AS roleCode, role_name AS roleName, role_name_chi AS roleName_chi, author,
          create_at AS createdAt, update_at AS updatedAt
         FROM roles WHERE school_code = ? ORDER BY role_name`,
        request.user.schoolCode,
      )
      return response.json({
        success: true,
        data: roles.map((role) => ({ ...role, isProtected: PROTECTED_ROLE_CODES.has(role.roleCode) })),
      })
    } catch (error) {
      return next(error)
    }
  })

  app.patch('/api/update/roles', auth.requireAuth, auth.requireAdmin, async (request, response, next) => {
    try {
      const roleId = asInteger(request.body?.id, 'id', 1, Number.MAX_SAFE_INTEGER)
      const roleName = asNonEmptyString(request.body?.roleName, 'roleName', 100)
      const existing = await getRole(db, roleId, request.user.schoolCode)
      if (!existing) return response.status(404).json({ success: false, message: 'Role not found' })
      if (PROTECTED_ROLE_CODES.has(existing.roleCode)) {
        return response.status(403).json({ success: false, message: 'Protected roles cannot be updated' })
      }

      const roleNameChi = readRoleNameChi(request.body)
      const hasChiName = Object.hasOwn(request.body, 'roleName_chi')
      await db.run('UPDATE roles SET role_name = ?, role_name_chi = CASE WHEN ? THEN ? ELSE role_name_chi END, update_at = CURRENT_TIMESTAMP WHERE id = ? AND school_code = ?', roleName, hasChiName, roleNameChi, roleId, request.user.schoolCode)
      const updated = await getRole(db, roleId, request.user.schoolCode)
      return response.json({ success: true, data: { ...(updated ?? existing), roleName, isProtected: false } })
    } catch (error) {
      if (isValidationError(error)) {
        return response.status(400).json({ success: false, message: error.message })
      }
      return next(error)
    }
  })

  app.delete('/api/update/roles/:id', auth.requireAuth, auth.requireAdmin, async (request, response, next) => {
    try {
      const roleId = asInteger(Number(request.params.id), 'id', 1, Number.MAX_SAFE_INTEGER)
      const existing = await getRole(db, roleId, request.user.schoolCode)
      if (!existing) return response.status(404).json({ success: false, message: 'Role not found' })
      if (PROTECTED_ROLE_CODES.has(existing.roleCode)) {
        return response.status(403).json({ success: false, message: 'Protected roles cannot be deleted' })
      }
      await db.run('DELETE FROM roles WHERE id = ? AND school_code = ?', roleId, request.user.schoolCode)
      return response.json({ success: true, data: { roleId } })
    } catch (error) {
      if (isValidationError(error)) {
        return response.status(400).json({ success: false, message: error.message })
      }
      if (error?.errcode === 787) {
        return response.status(409).json({ success: false, message: 'Role is assigned to one or more users' })
      }
      return next(error)
    }
  })
}
