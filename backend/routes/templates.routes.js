import { asInteger, asNonEmptyString } from '../utils/validation.js'

// Reuse this query for future template content APIs; a role grant alone is insufficient.
const accessibleTemplates = `SELECT t.template_code AS templateCode, t.template_name AS templateName
  FROM templates AS t
  JOIN school_templates AS st ON st.template_code = t.template_code
  JOIN schools AS s ON s.id = st.school_id
  JOIN roles AS r ON r.school_code = s.school_code
  JOIN role_templates AS rt ON rt.role_id = r.id AND rt.template_code = t.template_code
  WHERE s.school_code = ? AND r.role_code = ? AND s.status = 1`

export const registerTemplateRoutes = (app, { db, auth }) => {
  // The school administrator's available options, limited by developer grants.
  app.get('/api/school/templates', auth.requireAuth, auth.requireAdmin, async (request, response) => {
    const data = await db.all(`SELECT t.template_code AS templateCode, t.template_name AS templateName
      FROM templates AS t JOIN school_templates AS st ON st.template_code = t.template_code
      JOIN schools AS s ON s.id = st.school_id
      WHERE s.school_code = ? AND s.status = 1 ORDER BY t.template_code`, request.user.schoolCode)
    response.json({ success: true, data })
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
  app.put('/api/roles/:id/templates', auth.requireAuth, auth.requireAdmin, async (request, response) => {
    const roleId = asInteger(Number(request.params.id), 'roleId', 1, Number.MAX_SAFE_INTEGER)
    const input = request.body?.templateCodes
    if (!Array.isArray(input) || input.length > 200) throw new TypeError('templateCodes must be an array of at most 200 codes')
    const codes = [...new Set(input.map((code) => asNonEmptyString(code, 'templateCode', 100)))]
    const result = await db.transaction(async (transaction) => {
      const role = await transaction.get('SELECT id FROM roles WHERE id = ? AND school_code = ?', roleId, request.user.schoolCode)
      if (!role) return { status: 404, message: 'Role not found' }
      for (const code of codes) {
        const granted = await transaction.get(`SELECT st.school_id FROM school_templates AS st
          JOIN schools AS s ON s.id = st.school_id
          WHERE s.school_code = ? AND s.status = 1 AND st.template_code = ?`, request.user.schoolCode, code)
        if (!granted) return { status: 403, message: 'Template is not enabled for this school' }
      }
      await transaction.run('DELETE FROM role_templates WHERE role_id = ?', roleId)
      for (const code of codes) {
        await transaction.run('INSERT INTO role_templates (role_id, template_code) VALUES (?, ?)', roleId, code)
      }
      return { status: 200 }
    })
    if (result.status !== 200) return response.status(result.status).json({ success: false, message: result.message })
    response.json({ success: true, data: { roleId, templateCodes: codes } })
  })
}
