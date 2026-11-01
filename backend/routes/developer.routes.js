import express from 'express'
import rateLimit from 'express-rate-limit'
import jwt from 'jsonwebtoken'
import { authCookieOptions } from '../config.js'
import { verifyPassword } from '../utils/password.js'
import { asNonEmptyString, asInteger } from '../utils/validation.js'
import { SQLITE_DATABASE_SCHEMA } from '../db/schema.js'
import { setSchoolTemplateAccess } from '../scripts/template-access.js'
import { registerUsersRoutes } from './users.routes.js'
import { registerImportRoutes } from './import.routes.js'
import { registerRoleRoutes } from './roles.routes.js'
import { registerTemplateRoutes } from './templates.routes.js'

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false })
export const registerDeveloperRoutes = (app, { db, auth, appConfig }) => {
  app.post('/api/developer/login', loginLimiter, async (req, res) => {
    const code = asNonEmptyString(req.body?.userCode, 'userCode', 100)
    const password = asNonEmptyString(req.body?.password, 'password', 200)
    const account = await db.get('SELECT * FROM developer_accounts WHERE user_code = ?', code)
    if (!account?.is_active || !(await verifyPassword(password, account.password_hash))) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' })
    }
    const user = { userId: account.id, userCode: code, chiName: account.chi_name, role: 'developer-admin', schoolCode: '__platform__', principalType: 'developer' }
    const token = jwt.sign(user, appConfig.jwtSecret, { algorithm: 'HS256', expiresIn: appConfig.jwtExpiresIn, issuer: 'sheklei-api', audience: 'sheklei-web', subject: String(account.id) })
    res.cookie(appConfig.authCookieName, token, authCookieOptions)
    res.json({ success: true, user })
  })
  const router = express.Router()
  app.use('/api/developer', auth.requireAuth, auth.requireDeveloper, router)
  router.get('/schools', async (_req, res) => res.json({ success: true, data: await db.all('SELECT * FROM schools ORDER BY id') }))
  router.post('/import/schools', async (req, res) => {
    const input = Array.isArray(req.body) ? req.body : [req.body]
    if (!input.length || input.length > 200) throw new TypeError('Provide 1 to 200 schools')
    const seen = new Set()
    const report = []
    for (const [index, item] of input.entries()) {
      let code = null
      try {
        if (!item || typeof item !== 'object' || Array.isArray(item)) throw new TypeError('Each school must be an object')
        code = asNonEmptyString(item.school_code ?? item.schoolCode, 'school_code', 100)
        if (seen.has(code)) throw new TypeError(`Duplicate school_code: ${code}`)
        seen.add(code)
        const name = asNonEmptyString(item.school_name_chi ?? item.schoolNameChi ?? item.schoolName, 'school_name_chi', 255)
        const englishKey = Object.hasOwn(item, 'school_name_eng') ? 'school_name_eng' : 'schoolNameEng'
        const hasEnglishName = Object.hasOwn(item, englishKey)
        const englishName = !hasEnglishName || item[englishKey] === null || item[englishKey] === ''
          ? null : asNonEmptyString(item[englishKey], 'school_name_eng', 255)
        const action = await db.transaction(async (tx) => {
          const existing = await tx.get('SELECT id FROM schools WHERE school_code = ?', code)
          await SQLITE_DATABASE_SCHEMA.seeds(tx, code, name)
          await tx.run('UPDATE schools SET school_name_chi = ?, update_at = CURRENT_TIMESTAMP WHERE school_code = ?', name, code)
          if (hasEnglishName) await tx.run('UPDATE schools SET school_name_eng = ? WHERE school_code = ?', englishName, code)
          return existing ? 'updated' : 'created'
        })
        report.push({ row: index + 1, school_code: code, success: true, action })
      } catch (error) {
        if (!(error instanceof TypeError)) console.error(`[${req.requestId}] school import row ${index + 1}:`, error.message)
        const reason = error instanceof TypeError ? error.message
          : error.code === 'ERR_SQLITE_ERROR' && error.errcode === 19
            ? 'Database constraint rejected this school; no changes saved for this row'
            : 'Database write failed; no changes saved for this row. See server log with requestId'
        report.push({ row: index + 1, school_code: code, success: false, reason })
      }
    }
    const created = report.filter(row => row.success && row.action === 'created').length
    const updated = report.filter(row => row.success && row.action === 'updated').length
    const failures = report.filter(row => !row.success)
    res.json({ success: failures.length === 0, total: input.length, created, updated,
      failed: failures.length, ...(failures.length ? { report: failures } : {}), requestId: req.requestId })
  })
  router.patch('/schools/:schoolCode', async (req, res) => {
    const status = asInteger(req.body?.status, 'status', 0, 1)
    const result = await db.run('UPDATE schools SET status = ?, update_at = CURRENT_TIMESTAMP WHERE school_code = ?', status, req.params.schoolCode)
    res.status(result.affectedRows ? 200 : 404).json({ success: !!result.affectedRows })
  })
  router.get('/templates', async (_req, res) => res.json({ success: true, data: await db.all('SELECT template_code AS templateCode, template_name AS templateName FROM templates ORDER BY template_code') }))
  router.post('/import/templates', async (req, res) => {
    const code = asNonEmptyString(req.body?.templateCode, 'templateCode', 100)
    const name = asNonEmptyString(req.body?.templateName, 'templateName', 255)
    await db.run('INSERT INTO templates (template_code, template_name) VALUES (?, ?) ON CONFLICT(template_code) DO UPDATE SET template_name = excluded.template_name', code, name)
    res.json({ success: true })
  })
  router.delete('/templates/:code', async (req, res) => {
    const result = await db.transaction(async (tx) => {
      await tx.run('DELETE FROM role_templates WHERE template_code = ?', req.params.code)
      await tx.run('DELETE FROM school_templates WHERE template_code = ?', req.params.code)
      return tx.run('DELETE FROM templates WHERE template_code = ?', req.params.code)
    })
    res.status(result.affectedRows ? 200 : 404).json({ success: !!result.affectedRows })
  })
  router.get('/school-templates', async (_req, res) => res.json({ success: true, data: await db.all(`
    SELECT s.school_code, st.template_code
    FROM school_templates AS st JOIN schools AS s ON s.school_code = st.school_code
    ORDER BY s.school_code, st.template_code`) }))
  for (const [method, action] of [['put', 'grant'], ['delete', 'revoke']]) {
    router[method]('/schools/:schoolCode/templates/:code', async (req, res) => {
      const school = await db.get('SELECT id FROM schools WHERE school_code = ?', req.params.schoolCode)
      if (!school) return res.status(404).json({ success: false, message: 'School not found' })
      await setSchoolTemplateAccess(db, action, school.id, req.params.code)
      res.json({ success: true })
    })
  }
  // Reuse school operations only after platform authentication and explicit school selection.
  const scoped = express.Router()
  const pass = (_req, _res, next) => next()
  const context = { db, auth: { requireAuth: pass, requireAdmin: pass } }
  registerUsersRoutes(scoped, context)
  registerImportRoutes(scoped, context)
  registerRoleRoutes(scoped, context)
  registerTemplateRoutes(scoped, context)
  router.use('/schools/:schoolCode', async (req, res, next) => {
    const school = await db.get('SELECT school_code FROM schools WHERE school_code = ?', req.params.schoolCode)
    if (!school) return res.status(404).json({ success: false, message: 'School not found' })
    req.user = { ...req.user, schoolCode: school.school_code }
    req.url = '/api' + req.url
    scoped(req, res, next)
  })
}
