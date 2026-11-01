import { asInteger, asNonEmptyString } from '../utils/validation.js'
import { requireTemplateAccess } from '../middlewares/template-access.js'

const fields = `id, school_code AS schoolCode, user_code AS userCode, author,
  updated_by AS updatedBy, source_type AS sourceType, title, description, details,
  create_at AS createdAt, update_at AS updatedAt`
const serialize = row => ({ ...row, details: JSON.parse(row.details) })
const idFrom = req => asInteger(Number(req.params.id), 'id', 1, Number.MAX_SAFE_INTEGER)
const readDetails = value => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('details must be a JSON object')
  return JSON.stringify(value)
}
const readDescription = value => {
  if (typeof value !== 'string' || value.length > 10000) throw new TypeError('description must be a string of at most 10000 characters')
  return value.trim()
}
const pagination = req => ({
  limit: req.query.limit === undefined ? 50 : asInteger(Number(req.query.limit), 'limit', 1, 200),
  offset: req.query.offset === undefined ? 0 : asInteger(Number(req.query.offset), 'offset', 0, Number.MAX_SAFE_INTEGER),
})

export const registerActivityRoutes = (app, { db, auth }) => {
  const access = requireTemplateAccess(db, 'tpl_activity')
  const list = developer => async (req, res) => {
    const { limit, offset } = pagination(req)
    const schoolCode = developer
      ? req.query.schoolCode === undefined ? null : asNonEmptyString(req.query.schoolCode, 'schoolCode', 100)
      : req.user.schoolCode
    const where = schoolCode === null ? '' : 'WHERE school_code = ?'
    const params = schoolCode === null ? [] : [schoolCode]
    const result = await db.transaction(async tx => ({
      rows: await tx.all(`SELECT ${fields} FROM activity ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, ...params, limit, offset),
      total: (await tx.get(`SELECT COUNT(*) AS total FROM activity ${where}`, ...params)).total,
    }))
    res.json({ success: true, data: result.rows.map(serialize), total: result.total, limit, offset })
  }
  const detail = developer => async (req, res) => {
    const id = idFrom(req)
    const row = developer ? await db.get(`SELECT ${fields} FROM activity WHERE id = ?`, id)
      : await db.get(`SELECT ${fields} FROM activity WHERE id = ? AND school_code = ?`, id, req.user.schoolCode)
    if (!row) return res.status(404).json({ success: false, message: 'Activity not found' })
    res.json({ success: true, data: serialize(row) })
  }
  app.get('/api/activities', auth.requireAuth, access, list(false))
  app.get('/api/activities/:id', auth.requireAuth, access, detail(false))
  app.get('/api/developer/activities', auth.requireAuth, auth.requireDeveloper, list(true))
  app.get('/api/developer/activities/:id', auth.requireAuth, auth.requireDeveloper, detail(true))

  app.post('/api/import/activities', auth.requireAuth, auth.requireAdmin, access, async (req, res) => {
    const title = asNonEmptyString(req.body?.title, 'title', 255)
    const sourceType = req.body.sourceType === undefined ? 'manual' : asNonEmptyString(req.body.sourceType, 'sourceType', 100)
    const description = req.body.description === undefined ? '' : readDescription(req.body.description)
    const details = req.body.details === undefined ? '{}' : readDetails(req.body.details)
    const data = await db.transaction(async tx => {
      const result = await tx.run(`INSERT INTO activity (school_code, user_code, author, updated_by, source_type, title, description, details)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, req.user.schoolCode, req.user.userCode, req.user.userCode, req.user.userCode, sourceType, title, description, details)
      return tx.get(`SELECT ${fields} FROM activity WHERE id = ?`, result.insertId)
    })
    res.status(201).json({ success: true, data: serialize(data) })
  })
  app.patch('/api/activities/:id', auth.requireAuth, auth.requireAdmin, access, async (req, res) => {
    const id = idFrom(req)
    const input = req.body ?? {}
    const values = []
    const columns = []
    for (const [key, column, validate] of [
      ['title', 'title', value => asNonEmptyString(value, 'title', 255)],
      ['sourceType', 'source_type', value => asNonEmptyString(value, 'sourceType', 100)],
      ['description', 'description', readDescription], ['details', 'details', readDetails],
    ]) {
      if (Object.hasOwn(input, key)) { columns.push(`${column} = ?`); values.push(validate(input[key])) }
    }
    if (!columns.length) throw new TypeError('Provide title, sourceType, description or details')
    const data = await db.transaction(async tx => {
      const result = await tx.run(`UPDATE activity SET ${columns.join(', ')}, updated_by = ?, update_at = CURRENT_TIMESTAMP
        WHERE id = ? AND school_code = ?`, ...values, req.user.userCode, id, req.user.schoolCode)
      return result.affectedRows ? tx.get(`SELECT ${fields} FROM activity WHERE id = ?`, id) : null
    })
    if (!data) return res.status(404).json({ success: false, message: 'Activity not found' })
    res.json({ success: true, data: serialize(data) })
  })
  app.delete('/api/activities/:id', auth.requireAuth, auth.requireAdmin, access, async (req, res) => {
    const id = idFrom(req)
    const result = await db.run('DELETE FROM activity WHERE id = ? AND school_code = ?', id, req.user.schoolCode)
    if (!result.affectedRows) return res.status(404).json({ success: false, message: 'Activity not found' })
    res.json({ success: true, data: { id } })
  })
}
