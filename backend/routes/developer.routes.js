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
    const user = { userId: account.id, userCode: code, chiName: account.chi_name, role: 'developer', schoolCode: '__platform__', principalType: 'developer' }
    const token = jwt.sign(user, appConfig.jwtSecret, { algorithm: 'HS256', expiresIn: appConfig.jwtExpiresIn, issuer: 'sheklei-api', audience: 'sheklei-web', subject: String(account.id) })
    res.cookie(appConfig.authCookieName, token, authCookieOptions)
    res.json({ success: true, user })
  })
  const router = express.Router()
  app.use('/api/developer', auth.requireAuth, auth.requireDeveloper, router)
  router.get('/schools', async (_req, res) => res.json({ success: true, data: await db.all('SELECT * FROM schools ORDER BY id') }))
  router.post('/import/schools', async (req, res) => {
    const code = asNonEmptyString(req.body?.schoolCode, 'schoolCode', 100)
    const name = asNonEmptyString(req.body?.schoolName, 'schoolName', 255)
    await db.transaction(async (tx) => {
      await SQLITE_DATABASE_SCHEMA.seeds(tx, code, name)
      await tx.run('UPDATE schools SET school_name_chi = ?, update_at = CURRENT_TIMESTAMP WHERE school_code = ?', name, code)
    })
    res.json({ success: true })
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
  router.get('/school-templates', async (_req, res) => res.json({ success: true, data: await db.all('SELECT * FROM school_templates ORDER BY school_id, template_code') }))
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
