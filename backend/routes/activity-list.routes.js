import { asInteger, asNonEmptyString } from '../utils/validation.js'
import { requireTemplateAccess } from '../middlewares/template-access.js'

const fields = `id, activity_code AS activityCode, school_code AS schoolCode,
  user_code AS userCode, author, updated_by AS updatedBy, status, score,
  create_at AS createdAt, update_at AS updatedAt`
const integer = (value, field) => asInteger(value, field, Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)
const base = '/api/activities/by-code/:activityCode/participants'

export const registerActivityListRoutes = (app, { db, auth }) => {
  const access = requireTemplateAccess(db, 'tpl_activity')
  const read = [auth.requireAuth, access]
  const write = [auth.requireAuth, auth.requireAdmin, access]
  const scope = req => [req.user.schoolCode, asNonEmptyString(req.params.activityCode, 'activityCode', 1000)]
  const participantId = req => asInteger(Number(req.params.participantId), 'participantId', 1, Number.MAX_SAFE_INTEGER)
  const activityExists = (tx, school, code) => tx.get('SELECT id FROM activity WHERE school_code = ? AND activity_code = ?', school, code)
  const respond = (res, result) => result.message
    ? res.status(result.status).json({ success: false, message: result.message })
    : res.status(result.status ?? 200).json({ success: true, ...result.body })

  app.get(base, ...read, async (req, res) => {
    const [school, code] = scope(req)
    const limit = req.query.limit === undefined ? 50 : asInteger(Number(req.query.limit), 'limit', 1, 200)
    const offset = req.query.offset === undefined ? 0 : asInteger(Number(req.query.offset), 'offset', 0, Number.MAX_SAFE_INTEGER)
    const result = await db.transaction(async tx => {
      if (!await activityExists(tx, school, code)) return { status: 404, message: 'Activity not found' }
      const data = await tx.all(`SELECT ${fields} FROM activity_list
        WHERE school_code = ? AND activity_code = ? ORDER BY id DESC LIMIT ? OFFSET ?`, school, code, limit, offset)
      const { total } = await tx.get('SELECT COUNT(*) AS total FROM activity_list WHERE school_code = ? AND activity_code = ?', school, code)
      return { body: { data, total, limit, offset } }
    })
    respond(res, result)
  })

  app.post(base, ...write, async (req, res) => {
    const [school, code] = scope(req)
    const userCode = asNonEmptyString(req.body?.userCode, 'userCode', 100)
    const status = req.body.status === undefined ? 0 : integer(req.body.status, 'status')
    const score = req.body.score === undefined ? 0 : integer(req.body.score, 'score')
    const result = await db.transaction(async tx => {
      if (!await activityExists(tx, school, code)) return { status: 404, message: 'Activity not found' }
      if (!await tx.get('SELECT id FROM users WHERE school_code = ? AND user_code = ?', school, userCode)) return { status: 404, message: 'User not found' }
      if (await tx.get('SELECT id FROM activity_list WHERE school_code = ? AND activity_code = ? AND user_code = ?', school, code, userCode)) return { status: 409, message: 'User already participates in this activity' }
      const inserted = await tx.run(`INSERT INTO activity_list
        (school_code, activity_code, user_code, author, updated_by, status, score) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      school, code, userCode, req.user.userCode, req.user.userCode, status, score)
      return { status: 201, body: { data: await tx.get(`SELECT ${fields} FROM activity_list WHERE id = ?`, inserted.insertId) } }
    })
    respond(res, result)
  })

  app.patch(`${base}/:participantId`, ...write, async (req, res) => {
    const [school, code] = scope(req)
    const id = participantId(req)
    const columns = [], values = []
    for (const field of ['status', 'score']) {
      if (Object.hasOwn(req.body ?? {}, field)) { columns.push(`${field} = ?`); values.push(integer(req.body[field], field)) }
    }
    if (!columns.length) throw new TypeError('Provide status or score')
    const result = await db.transaction(async tx => {
      const updated = await tx.run(`UPDATE activity_list SET ${columns.join(', ')}, updated_by = ?, update_at = CURRENT_TIMESTAMP
        WHERE id = ? AND school_code = ? AND activity_code = ?`, ...values, req.user.userCode, id, school, code)
      if (!updated.affectedRows) return { status: 404, message: 'Participant not found' }
      return { body: { data: await tx.get(`SELECT ${fields} FROM activity_list WHERE id = ?`, id) } }
    })
    respond(res, result)
  })

  app.delete(`${base}/:participantId`, ...write, async (req, res) => {
    const [school, code] = scope(req)
    const id = participantId(req)
    const deleted = await db.run('DELETE FROM activity_list WHERE id = ? AND school_code = ? AND activity_code = ?', id, school, code)
    respond(res, deleted.affectedRows ? { body: { data: { id } } } : { status: 404, message: 'Participant not found' })
  })
}
