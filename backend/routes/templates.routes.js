import { asInteger, asNonEmptyString } from '../utils/validation.js'

// Reuse this query for future template content APIs; a role grant alone is insufficient.
const accessibleTemplates = `SELECT t.template_code AS templateCode, t.template_name AS templateName
  FROM templates AS t
  JOIN school_templates AS st ON st.template_code = t.template_code
  JOIN schools AS s ON s.school_code = st.school_code
  JOIN roles AS r ON r.school_code = s.school_code
  LEFT JOIN role_templates AS rt ON rt.school_code = r.school_code AND rt.role_code = r.role_code AND rt.template_code = t.template_code
  WHERE s.school_code = ? AND r.role_code = ? AND s.status = 1
    AND (r.role_code IN ('admin', 'super_admin') OR rt.role_code IS NOT NULL)`

export const registerTemplateRoutes = (app, { db, auth }) => {
  // The school administrator's available options, limited by developer grants.
  app.get('/api/school/templates', auth.requireAuth, auth.requireAdmin, async (request, response) => {
    const rows = await db.all(`SELECT t.template_code AS templateCode, t.template_name AS templateName,
      r.role_code AS roleCode
      FROM templates AS t JOIN school_templates AS st ON st.template_code = t.template_code
      JOIN schools AS s ON s.school_code = st.school_code
      LEFT JOIN role_templates AS rt ON rt.template_code = t.template_code AND rt.school_code = s.school_code
      LEFT JOIN roles AS r ON r.role_code = rt.role_code AND r.school_code = rt.school_code
      WHERE s.school_code = ? AND s.status = 1 ORDER BY t.template_code, r.role_code`, request.user.schoolCode)
    const templates = new Map()
    for (const { templateCode, templateName, roleCode } of rows) {
      if (!templates.has(templateCode)) templates.set(templateCode, { templateCode, templateName, roleCodes: ['admin', 'super_admin'] })
      if (roleCode !== null && !templates.get(templateCode).roleCodes.includes(roleCode)) templates.get(templateCode).roleCodes.push(roleCode)
    }
    response.json({ success: true, data: [...templates.values()].map(template => ({ ...template, roleCodes: template.roleCodes.sort() })) })
  })

  app.get('/api/templates', auth.requireAuth, async (request, response) => {
    const data = await db.all(`${accessibleTemplates} ORDER BY t.template_code`, request.user.schoolCode, request.user.role)
    response.json({ success: true, data })
  })

  app.get('/api/templates/:code', auth.requireAuth, async (request, response) => {
    const code = asNonEmptyString(request.params.code, 'templateCode', 100)
    const data = await db.get(`${accessibleTemplates} AND t.template_code = ?`, request.user.schoolCode, request.user.role, code)
    if (!data) return response.status(403).json({ success: false, message: 'Template access is not granted' })
    response.json({ success: true, data })
  })

  // Replace a role's grants in one operation; [] removes all grants.
  const replaceRoleTemplates = async (request, response) => {
    const byCode = request.params.roleCode !== undefined
    const identifier = byCode
      ? asNonEmptyString(request.params.roleCode, 'roleCode', 100)
      : asInteger(Number(request.params.id), 'roleId', 1, Number.MAX_SAFE_INTEGER)
    const input = request.body?.templateCodes
    if (!Array.isArray(input) || input.length > 200) throw new TypeError('templateCodes must be an array of at most 200 codes')
    const codes = [...new Set(input.map((code) => asNonEmptyString(code, 'templateCode', 100)))]
    const result = await db.transaction(async (transaction) => {
      const role = await transaction.get(`SELECT id, role_code FROM roles WHERE ${byCode ? 'role_code' : 'id'} = ? AND school_code = ?`, identifier, request.user.schoolCode)
      if (!role) return { status: 404, message: 'Role not found' }
      const roleId = role.id
      for (const code of codes) {
        const granted = await transaction.get(`SELECT st.school_code FROM school_templates AS st
          JOIN schools AS s ON s.school_code = st.school_code
          WHERE s.school_code = ? AND s.status = 1 AND st.template_code = ?`, request.user.schoolCode, code)
        if (!granted) return { status: 403, message: 'Template is not enabled for this school' }
      }
      await transaction.run('DELETE FROM role_templates WHERE school_code = ? AND role_code = ?', request.user.schoolCode, role.role_code)
      for (const code of codes) {
        await transaction.run('INSERT INTO role_templates (school_code, role_code, template_code) VALUES (?, ?, ?)', request.user.schoolCode, role.role_code, code)
      }
      return { status: 200, roleId, roleCode: role.role_code }
    })
    if (result.status !== 200) return response.status(result.status).json({ success: false, message: result.message })
    response.json({ success: true, data: { roleId: result.roleId, roleCode: result.roleCode, templateCodes: codes } })
  }
  app.put('/api/roles/by-code/:roleCode/templates', auth.requireAuth, auth.requireAdmin, replaceRoleTemplates)
  app.put('/api/roles/:id/templates', auth.requireAuth, auth.requireAdmin, replaceRoleTemplates)

  // A single grant changes independently of the role's other entitlements.
  for (const method of ['put', 'delete']) {
    app[method]('/api/roles/by-code/:roleCode/templates/:templateCode', auth.requireAuth, auth.requireAdmin, async (request, response) => {
      const schoolCode = request.user.schoolCode
      const roleCode = asNonEmptyString(request.params.roleCode, 'roleCode', 100)
      const templateCode = asNonEmptyString(request.params.templateCode, 'templateCode', 100)
      const result = await db.transaction(async tx => {
        const role = await tx.get('SELECT id FROM roles WHERE school_code = ? AND role_code = ?', schoolCode, roleCode)
        if (!role) return { status: 404, message: 'Role not found' }
        if (method === 'put') {
          const enabled = await tx.get(`SELECT st.school_code FROM school_templates st
            JOIN schools s ON s.school_code = st.school_code
            WHERE st.school_code = ? AND st.template_code = ? AND s.status = 1`, schoolCode, templateCode)
          if (!enabled) return { status: 403, message: 'Template is not enabled for this school' }
          await tx.run(`INSERT INTO role_templates (school_code, role_code, template_code) VALUES (?, ?, ?)
            ON CONFLICT(school_code, role_code, template_code) DO NOTHING`, schoolCode, roleCode, templateCode)
        } else {
          await tx.run('DELETE FROM role_templates WHERE school_code = ? AND role_code = ? AND template_code = ?', schoolCode, roleCode, templateCode)
        }
        return { status: 200, roleId: role.id }
      })
      if (result.status !== 200) return response.status(result.status).json({ success: false, message: result.message })
      response.json({ success: true, data: { roleId: result.roleId, roleCode, templateCode,
        action: method === 'put' ? 'granted' : 'revoked' } })
    })
  }
}
