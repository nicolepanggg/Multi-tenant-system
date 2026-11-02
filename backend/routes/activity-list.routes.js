import { asInteger, asNonEmptyString } from '../utils/validation.js'
import { requireTemplateAccess } from '../middlewares/template-access.js'

const fields = `id, activity_code AS activityCode, school_code AS schoolCode,
  user_code AS userCode, author, updated_by AS updatedBy, status, score, impression, media,
  submission_status AS submissionStatus, submission_at AS submissionAt,
  grade_submitted_by AS gradeSubmittedBy, grade_submitted_at AS gradeSubmittedAt,
  approval_round AS approvalRound, legacy_status AS legacyStatus,
  create_at AS createdAt, update_at AS updatedAt`
const base = '/api/activities/by-code/:activityCode/participants'
const member = `${base}/:participantId`
const admin = req => ['admin', 'super_admin'].includes(req.user.role)
const fail = (status, message) => ({ status, message })
const text = (value, field) => {
  if (typeof value !== 'string' || value.length > 10000) throw new TypeError(`${field} must be a string of at most 10000 characters`)
  return value.trim()
}
const codes = (value, field) => {
  if (!Array.isArray(value) || value.length > 200) throw new TypeError(`${field} must be an array of at most 200 codes`)
  const normalized = value.map(code => asNonEmptyString(code, field, 100))
  if (new Set(normalized).size !== normalized.length) throw new TypeError(`${field} contains duplicate codes`)
  return normalized
}
const only = (input, allowed) => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Provide a JSON object')
  for (const key of Object.keys(input)) if (!allowed.includes(key)) throw new TypeError(`Field ${key} cannot be changed here`)
}

export const registerActivityListRoutes = (app, { db, auth }) => {
  const gate = [auth.requireAuth, requireTemplateAccess(db, 'tpl_activity')]
  const scope = req => [req.user.schoolCode, asNonEmptyString(req.params.activityCode, 'activityCode', 1000)]
  const idFrom = req => asInteger(Number(req.params.participantId), 'participantId', 1, Number.MAX_SAFE_INTEGER)
  const respond = (res, result) => result.message
    ? res.status(result.status).json({ success: false, message: result.message })
    : res.status(result.status ?? 200).json({ success: true, ...result.body })
  const permission = async (tx, req, name) => admin(req) || !!await tx.get(
    'SELECT 1 FROM activity_role_permissions WHERE school_code = ? AND role_code = ? AND permission = ?',
    req.user.schoolCode, req.user.role, name)
  const staff = async (tx, req) => admin(req) || !!await tx.get(
    'SELECT 1 FROM activity_role_permissions WHERE school_code = ? AND role_code = ?', req.user.schoolCode, req.user.role)
  const event = (tx, req, row, action, comment = '') => tx.run(`INSERT INTO activity_list_events
    (school_code, activity_list_id, actor, action, comment) VALUES (?, ?, ?, ?, ?)`, row.schoolCode, row.id, req.user.userCode, action, comment)
  const contributor = async (tx, req, row) => row.userCode === req.user.userCode || !!await tx.get(
    'SELECT 1 FROM activity_list_contributors WHERE school_code = ? AND activity_list_id = ? AND user_code = ?', row.schoolCode, row.id, req.user.userCode)
  const canRead = async (tx, req, row) => row.status === 3 || await staff(tx, req) || await contributor(tx, req, row) || !!await tx.get(
    'SELECT 1 FROM activity_list_approvers WHERE school_code = ? AND activity_list_id = ? AND user_code = ?', row.schoolCode, row.id, req.user.userCode)
  const data = async (tx, row) => ({ ...await tx.get(`SELECT ${fields} FROM activity_list WHERE id = ? AND school_code = ?`, row.id, row.schoolCode),
    contributors: (await tx.all('SELECT user_code FROM activity_list_contributors WHERE school_code = ? AND activity_list_id = ? ORDER BY user_code', row.schoolCode, row.id)).map(r => r.user_code),
    approvers: (await tx.all('SELECT user_code FROM activity_list_approvers WHERE school_code = ? AND activity_list_id = ? ORDER BY user_code', row.schoolCode, row.id)).map(r => r.user_code),
    approvals: await tx.all(`SELECT approval_round AS approvalRound, approver_user_code AS approverUserCode, decision, comment, decided_at AS decidedAt
      FROM activity_list_approvals WHERE school_code = ? AND activity_list_id = ? ORDER BY approval_round, id`, row.schoolCode, row.id),
    events: await tx.all(`SELECT actor, action, comment, create_at AS createdAt FROM activity_list_events
      WHERE school_code = ? AND activity_list_id = ? ORDER BY id`, row.schoolCode, row.id),
  })
  const withRow = handler => async (req, res) => {
    const [school, code] = scope(req), id = idFrom(req)
    const result = await db.transaction(async tx => {
      const row = await tx.get(`SELECT ${fields} FROM activity_list WHERE id = ? AND school_code = ? AND activity_code = ?`, id, school, code)
      if (!row) return fail(404, 'Participant not found')
      return handler(tx, req, row)
    })
    respond(res, result)
  }
  const success = async (tx, row) => ({ body: { data: await data(tx, row) } })
  const touch = (tx, req, row) => tx.run('UPDATE activity_list SET updated_by = ?, update_at = CURRENT_TIMESTAMP WHERE id = ? AND school_code = ?', req.user.userCode, row.id, row.schoolCode)

  // Administrators explicitly grant workflow privileges; template access is still required.
  const settings = '/api/activity/roles/:roleCode/permissions'
  app.get(settings, ...gate, auth.requireAdmin, async (req, res) => {
    const role = asNonEmptyString(req.params.roleCode, 'roleCode', 100)
    const exists = await db.get('SELECT id FROM roles WHERE school_code = ? AND role_code = ?', req.user.schoolCode, role)
    if (!exists) return respond(res, fail(404, 'Role not found'))
    const rows = await db.all('SELECT permission FROM activity_role_permissions WHERE school_code = ? AND role_code = ? ORDER BY permission', req.user.schoolCode, role)
    res.json({ success: true, data: { roleCode: role, permissions: ['admin', 'super_admin'].includes(role) ? ['manage', 'grade', 'submit'] : rows.map(r => r.permission) } })
  })
  app.put(settings, ...gate, auth.requireAdmin, async (req, res) => {
    only(req.body, ['permissions'])
    const role = asNonEmptyString(req.params.roleCode, 'roleCode', 100)
    const names = codes(req.body.permissions, 'permissions')
    if (names.some(name => !['manage', 'grade', 'submit'].includes(name))) throw new TypeError('Unknown workflow permission')
    if (['admin', 'super_admin'].includes(role)) throw new TypeError('Administrator workflow permissions are automatic')
    const result = await db.transaction(async tx => {
      if (!await tx.get('SELECT id FROM roles WHERE school_code = ? AND role_code = ?', req.user.schoolCode, role)) return fail(404, 'Role not found')
      await tx.run('DELETE FROM activity_role_permissions WHERE school_code = ? AND role_code = ?', req.user.schoolCode, role)
      for (const name of names) await tx.run('INSERT INTO activity_role_permissions VALUES (?, ?, ?)', req.user.schoolCode, role, name)
      return { body: { data: { roleCode: role, permissions: names } } }
    })
    respond(res, result)
  })

  app.get(base, ...gate, async (req, res) => {
    const [school, code] = scope(req)
    const limit = req.query.limit === undefined ? 50 : asInteger(Number(req.query.limit), 'limit', 1, 200)
    const offset = req.query.offset === undefined ? 0 : asInteger(Number(req.query.offset), 'offset', 0, Number.MAX_SAFE_INTEGER)
    if (req.query.published !== undefined && req.query.published !== 'true') throw new TypeError('published must be true when provided')
    const result = await db.transaction(async tx => {
      if (!await tx.get('SELECT id FROM activity WHERE school_code = ? AND activity_code = ?', school, code)) return fail(404, 'Activity not found')
      const params = [school, code]
      let where = 'school_code = ? AND activity_code = ?'
      if (req.query.published === 'true') where += ' AND status = 3'
      else if (!await staff(tx, req)) {
        where += ` AND (status = 3 OR user_code = ? OR EXISTS (SELECT 1 FROM activity_list_contributors c
          WHERE c.school_code = activity_list.school_code AND c.activity_list_id = activity_list.id AND c.user_code = ?)
          OR EXISTS (SELECT 1 FROM activity_list_approvers a WHERE a.school_code = activity_list.school_code
          AND a.activity_list_id = activity_list.id AND a.user_code = ?))`
        params.push(req.user.userCode, req.user.userCode, req.user.userCode)
      }
      const rows = await tx.all(`SELECT ${fields} FROM activity_list WHERE ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, ...params, limit, offset)
      const { total } = await tx.get(`SELECT COUNT(*) AS total FROM activity_list WHERE ${where}`, ...params)
      return { body: { data: rows, total, limit, offset } }
    })
    respond(res, result)
  })
  app.get(member, ...gate, withRow(async (tx, req, row) => {
    if (!await canRead(tx, req, row)) return fail(403, 'Participant access required')
    return success(tx, row)
  }))

  app.post(base, ...gate, async (req, res) => {
    only(req.body, ['userCode'])
    const [school, code] = scope(req)
    const userCode = asNonEmptyString(req.body.userCode, 'userCode', 100)
    const result = await db.transaction(async tx => {
      if (!await permission(tx, req, 'manage')) return fail(403, 'Manage permission required')
      if (!await tx.get('SELECT id FROM activity WHERE school_code = ? AND activity_code = ?', school, code)) return fail(404, 'Activity not found')
      if (!await tx.get('SELECT id FROM users WHERE school_code = ? AND user_code = ?', school, userCode)) return fail(404, 'User not found')
      if (await tx.get('SELECT id FROM activity_list WHERE school_code = ? AND activity_code = ? AND user_code = ?', school, code, userCode)) return fail(409, 'User already participates in this activity')
      const inserted = await tx.run(`INSERT INTO activity_list (school_code, activity_code, user_code, author, updated_by)
        VALUES (?, ?, ?, ?, ?)`, school, code, userCode, req.user.userCode, req.user.userCode)
      const row = { id: inserted.insertId, schoolCode: school }
      await event(tx, req, row, 'create')
      return { status: 201, body: { data: await data(tx, row) } }
    })
    respond(res, result)
  })

  // Contributors can edit only their own/designated content while it is a draft.
  app.patch(member, ...gate, withRow(async (tx, req, row) => {
    only(req.body, ['impression', 'media', 'score'])
    if (!Object.keys(req.body).length) throw new TypeError('Provide impression, media or score')
    const content = Object.hasOwn(req.body, 'impression') || Object.hasOwn(req.body, 'media')
    const grading = Object.hasOwn(req.body, 'score')
    if (content && grading) throw new TypeError('Save content and score separately')
    if (content) {
      if (!await contributor(tx, req, row)) return fail(403, 'Contributor access required')
      if (row.submissionStatus !== 'draft' || row.status !== 0) return fail(409, 'Submitted content is locked; request a return')
    } else {
      if (!await permission(tx, req, 'grade') || row.userCode === req.user.userCode) return fail(403, 'Grade permission required; cannot grade yourself')
      if (row.submissionStatus !== 'submitted' || ![0, 1].includes(row.status)) return fail(409, 'Submit content before grading; submitted grades are locked')
    }
    const columns = [], values = []
    for (const field of ['impression', 'media']) if (Object.hasOwn(req.body, field)) { columns.push(`${field} = ?`); values.push(text(req.body[field], field)) }
    if (grading) { columns.push('score = ?', 'status = 1'); values.push(asInteger(req.body.score, 'score', Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)) }
    await tx.run(`UPDATE activity_list SET ${columns.join(', ')} WHERE id = ? AND school_code = ?`, ...values, row.id, row.schoolCode)
    await touch(tx, req, row)
    await event(tx, req, row, grading ? 'grade' : 'save-content')
    return success(tx, row)
  }))

  // Only administrators can choose approval requirements; managers may assign contributors.
  for (const kind of ['contributors', 'approvers']) {
    app.put(`${member}/${kind}`, ...gate, withRow(async (tx, req, row) => {
      if (kind === 'approvers' ? !admin(req) : !await permission(tx, req, 'manage')) return fail(403, 'Assignment permission required')
      only(req.body, ['userCodes'])
      const users = codes(req.body.userCodes, 'userCodes')
      if ([2, 3].includes(row.status) || (kind === 'contributors' && row.submissionStatus !== 'draft')) return fail(409, 'Assignments are locked')
      for (const code of users) {
        const user = await tx.get('SELECT role_code FROM users WHERE school_code = ? AND user_code = ? AND is_active = 1', row.schoolCode, code)
        if (!user) return fail(404, 'Active same-school user not found')
        if (kind === 'approvers') {
          if (code === row.userCode) return fail(400, 'Participant cannot approve their own record')
          const entitled = await tx.get(`SELECT 1 FROM role_templates WHERE school_code = ? AND role_code = ? AND template_code = 'tpl_activity'`, row.schoolCode, user.role_code)
          if (!['admin', 'super_admin'].includes(user.role_code) && !entitled) return fail(400, 'Approver must have tpl_activity access')
        }
      }
      // kind is selected from a fixed server-side list, never request input.
      await tx.run(`DELETE FROM activity_list_${kind} WHERE school_code = ? AND activity_list_id = ?`, row.schoolCode, row.id)
      for (const code of users) await tx.run(`INSERT INTO activity_list_${kind} VALUES (?, ?, ?)`, row.schoolCode, row.id, code)
      await touch(tx, req, row)
      await event(tx, req, row, `set-${kind}`, JSON.stringify(users))
      return success(tx, row)
    }))
  }

  app.post(`${member}/submit-content`, ...gate, withRow(async (tx, req, row) => {
    only(req.body ?? {}, [])
    if (!await contributor(tx, req, row)) return fail(403, 'Contributor access required')
    if (row.submissionStatus !== 'draft' || row.status !== 0) return fail(409, 'Content already submitted')
    if (!row.impression.trim() && !row.media.trim()) return fail(400, 'Provide impression or media before submitting')
    await tx.run("UPDATE activity_list SET submission_status = 'submitted', submission_at = CURRENT_TIMESTAMP WHERE id = ? AND school_code = ?", row.id, row.schoolCode)
    await touch(tx, req, row)
    await event(tx, req, row, 'submit-content')
    return success(tx, row)
  }))
  app.post(`${member}/return-content`, ...gate, withRow(async (tx, req, row) => {
    if (!await permission(tx, req, 'grade')) return fail(403, 'Grade permission required')
    only(req.body, ['comment'])
    const comment = asNonEmptyString(req.body.comment, 'comment', 10000)
    if (row.submissionStatus !== 'submitted' || ![0, 1].includes(row.status)) return fail(409, 'Return or withdraw grade review before returning content')
    await tx.run("UPDATE activity_list SET submission_status = 'draft', submission_at = NULL, status = 0, grade_submitted_by = NULL, grade_submitted_at = NULL WHERE id = ? AND school_code = ?", row.id, row.schoolCode)
    await touch(tx, req, row)
    await event(tx, req, row, 'return-content', comment)
    return success(tx, row)
  }))

  app.post(`${member}/submit-grade`, ...gate, withRow(async (tx, req, row) => {
    only(req.body ?? {}, [])
    if (!await permission(tx, req, 'submit') || row.userCode === req.user.userCode) return fail(403, 'Submit permission required; cannot submit your own grade')
    if (row.status !== 1 || row.submissionStatus !== 'submitted') return fail(409, 'Save a grade before submitting')
    const approvers = await tx.all('SELECT user_code FROM activity_list_approvers WHERE school_code = ? AND activity_list_id = ?', row.schoolCode, row.id)
    for (const { user_code: code } of approvers) {
      if (code === req.user.userCode) return fail(409, 'Submitter cannot be an approver')
      const eligible = await tx.get(`SELECT 1 FROM users u WHERE u.school_code = ? AND u.user_code = ? AND u.is_active = 1
        AND (u.role_code IN ('admin', 'super_admin') OR EXISTS (SELECT 1 FROM role_templates rt
          WHERE rt.school_code = u.school_code AND rt.role_code = u.role_code AND rt.template_code = 'tpl_activity'))`, row.schoolCode, code)
      if (!eligible) return fail(409, 'An approver is inactive or lacks template access')
    }
    const round = row.approvalRound + 1
    for (const { user_code: code } of approvers) await tx.run(`INSERT INTO activity_list_approvals
      (school_code, activity_list_id, approval_round, approver_user_code) VALUES (?, ?, ?, ?)`, row.schoolCode, row.id, round, code)
    await tx.run(`UPDATE activity_list SET status = ?, approval_round = ?, grade_submitted_by = ?, grade_submitted_at = CURRENT_TIMESTAMP
      WHERE id = ? AND school_code = ?`, approvers.length ? 2 : 3, round, req.user.userCode, row.id, row.schoolCode)
    await touch(tx, req, row)
    await event(tx, req, row, approvers.length ? 'submit-grade' : 'publish')
    return success(tx, row)
  }))
  app.post(`${member}/withdraw-grade`, ...gate, withRow(async (tx, req, row) => {
    only(req.body ?? {}, [])
    if (!await permission(tx, req, 'submit') || req.user.userCode !== row.gradeSubmittedBy) return fail(403, 'Only the grade submitter can withdraw')
    if (row.status !== 2) return fail(409, 'Only pending reviews can be withdrawn')
    await tx.run('UPDATE activity_list SET status = 1 WHERE id = ? AND school_code = ?', row.id, row.schoolCode)
    await touch(tx, req, row)
    await event(tx, req, row, 'withdraw-grade')
    return success(tx, row)
  }))
  for (const action of ['approve', 'reject']) {
    app.post(`${member}/${action}`, ...gate, withRow(async (tx, req, row) => {
      only(req.body ?? {}, ['comment'])
      const comment = action === 'reject' ? asNonEmptyString(req.body?.comment, 'comment', 10000) : text(req.body?.comment ?? '', 'comment')
      if (row.gradeSubmittedBy === req.user.userCode || row.userCode === req.user.userCode) return fail(403, 'Self approval is not allowed')
      const approval = await tx.get(`SELECT id, decision FROM activity_list_approvals
        WHERE school_code = ? AND activity_list_id = ? AND approval_round = ? AND approver_user_code = ?`, row.schoolCode, row.id, row.approvalRound, req.user.userCode)
      if (!approval) return fail(403, 'Assigned approver access required')
      if (row.status !== 2 || approval.decision !== 'pending') return fail(409, 'Review is no longer pending')
      await tx.run('UPDATE activity_list_approvals SET decision = ?, comment = ?, decided_at = CURRENT_TIMESTAMP WHERE id = ?', action === 'approve' ? 'approved' : 'rejected', comment, approval.id)
      const pending = await tx.get(`SELECT 1 FROM activity_list_approvals WHERE school_code = ? AND activity_list_id = ? AND approval_round = ? AND decision != 'approved'`, row.schoolCode, row.id, row.approvalRound)
      if (action === 'reject' || !pending) await tx.run('UPDATE activity_list SET status = ? WHERE id = ? AND school_code = ?', action === 'reject' ? 1 : 3, row.id, row.schoolCode)
      await touch(tx, req, row)
      await event(tx, req, row, action, comment)
      if (action === 'approve' && !pending) await event(tx, req, row, 'publish')
      return success(tx, row)
    }))
  }
  app.delete(member, ...gate, withRow(async (tx, req, row) => {
    if (!await permission(tx, req, 'manage')) return fail(403, 'Manage permission required')
    if (row.status !== 0 || row.submissionStatus !== 'draft') return fail(409, 'Only ungraded drafts can be deleted')
    await tx.run('DELETE FROM activity_list WHERE id = ? AND school_code = ?', row.id, row.schoolCode)
    return { body: { data: { id: row.id } } }
  }))
}
