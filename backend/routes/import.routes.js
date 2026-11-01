import { hashPassword } from '../utils/password.js'
import { asBoolean, asNonEmptyString, isValidationError } from '../utils/validation.js'
import { normalizeRoleCode, PROTECTED_ROLE_CODES, readRoleNameChi } from '../utils/roles.js'

export const registerImportRoutes = (app, { db, auth }) => {
  app.post('/api/import/roles', auth.requireAuth, auth.requireAdmin, async (request, response) => {
    const batch = Array.isArray(request.body)
    const input = batch ? request.body : [request.body]
    if (!input.length || input.length > 200) throw new TypeError('Provide 1 to 200 roles')
    const seen = new Set()
    const report = []
    let created = 0
    let updated = 0
    let singleData
    for (const [index, item] of input.entries()) {
      let roleCode = null
      try {
        if (!item || typeof item !== 'object' || Array.isArray(item)) throw new TypeError('Each role must be an object')
        const roleName = asNonEmptyString(item.roleName, 'roleName', 100)
        roleCode = Object.hasOwn(item, 'roleCode')
          ? asNonEmptyString(item.roleCode, 'roleCode', 100) : normalizeRoleCode(roleName)
        if (!roleCode || roleCode.length > 100) throw new TypeError('roleCode is invalid')
        if (PROTECTED_ROLE_CODES.has(roleCode)) throw new TypeError('Protected role codes cannot be imported')
        if (seen.has(roleCode)) throw new TypeError(`Duplicate roleCode: ${roleCode}`)
        seen.add(roleCode)
        const roleNameChi = readRoleNameChi(item)
        const hasChiName = Object.hasOwn(item, 'roleName_chi')
        const saved = await db.transaction(async tx => {
          const existing = await tx.get('SELECT id FROM roles WHERE role_code = ? AND school_code = ?', roleCode, request.user.schoolCode)
          const result = await tx.run(
            `INSERT INTO roles (school_code, role_code, role_name, author, role_name_chi)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(school_code, role_code) DO UPDATE SET role_name = excluded.role_name, author = excluded.author,
               role_name_chi = CASE WHEN ? THEN excluded.role_name_chi ELSE roles.role_name_chi END, update_at = CURRENT_TIMESTAMP`,
            request.user.schoolCode, roleCode, roleName, request.user.role, roleNameChi, hasChiName)
          const data = await tx.get(`SELECT id AS roleId, role_code AS roleCode, role_name AS roleName,
            role_name_chi AS roleName_chi, author, create_at AS createdAt, update_at AS updatedAt
            FROM roles WHERE role_code = ? AND school_code = ?`, roleCode, request.user.schoolCode)
          return { existing: !!existing, data: { ...(data ?? { roleId: result.insertId, roleCode, roleName, roleName_chi: roleNameChi, author: request.user.role }), isProtected: false } }
        })
        if (saved.existing) updated++
        else created++
        if (!batch) singleData = saved.data
      } catch (error) {
        if (!(error instanceof TypeError)) console.error(`[${request.requestId}] role import row ${index + 1}:`, error.message)
        const reason = error instanceof TypeError ? error.message : 'Database write failed; no changes saved for this row. See server log with requestId'
        report.push({ row: index + 1, roleCode, success: false, reason })
      }
    }
    response.json({ success: report.length === 0, total: input.length, created, updated, failed: report.length,
      ...(report.length ? { report } : {}), ...(!batch && singleData ? { data: singleData } : {}), requestId: request.requestId })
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
           role_code = excluded.role_code, is_active = excluded.is_active, password_hash = excluded.password_hash, session_version = users.session_version + 1`,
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
