import { registerActivityListRoutes } from './routes/activity-list.routes.js'
import { registerDeveloperRoutes } from './routes/developer.routes.js'
import { registerEndpointRoutes } from './routes/endpoints.routes.js'
import { registerActivityRoutes } from './routes/activity.routes.js'
import crypto from 'node:crypto'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { config } from './config.js'
import jwt from 'jsonwebtoken'
import { createCsrfProtection } from './middlewares/csrf.js'
import { registerAuthRoutes } from './routes/auth.routes.js'
import { registerImportRoutes } from './routes/import.routes.js'
import { registerRoleRoutes } from './routes/roles.routes.js'
import { registerTestRoutes } from './routes/test.routes.js'
import { registerUsersRoutes } from './routes/users.routes.js'
import { registerTemplateRoutes } from './routes/templates.routes.js'

const tokenFromRequest = (request, cookieName) => {
  const authorization = request.get('authorization')
  if (authorization) {
    const [scheme, token] = authorization.split(' ')
    if (scheme?.toLowerCase() === 'bearer' && token) return token
  }
  return request.cookies?.[cookieName] ?? null
}

const userFromPayload = (payload) => {
  if (!payload || typeof payload === 'string') return null
  const rawUserId = payload.userId ?? payload.sub
  const userId = typeof rawUserId === 'number' ? rawUserId : Number(rawUserId)
  const userCode = payload.userCode ?? payload.strn
  const role = payload.role ?? payload.account_type
  if (
    typeof payload.schoolCode !== 'string'
    || !payload.schoolCode.trim()
    || payload.schoolCode.length > 100
    || !Number.isInteger(userId)
    || userId < 0
    || typeof userCode !== 'string'
    || !userCode.trim()
    || typeof role !== 'string'
    || !role.trim()
    || role.length > 100
  ) return null
  return {
    schoolCode: payload.schoolCode.trim(),
    userId,
    userCode: userCode.trim(),
    role: role.trim(),
    chiName: typeof payload.chiName === 'string' ? payload.chiName : (typeof payload.name === 'string' ? payload.name : ''),
    engName: typeof payload.engName === 'string' ? payload.engName : null,
  }
}

const createVerifyToken = ({ jwtSecret = config.jwtSecret, cookieName = config.authCookieName } = {}) =>
  (request, response, next) => {
    const token = tokenFromRequest(request, cookieName)
    if (!token) return response.status(401).json({ success: false, message: '請先登入' })
    try {
      const payload = jwt.verify(token, jwtSecret, {
        algorithms: ['HS256'],
        issuer: 'sheklei-api',
        audience: 'sheklei-web',
      })
      const user = userFromPayload(payload)
      if (!user) return response.status(401).json({ success: false, message: '無效的憑證' })
      request.auth = payload
      request.user = { userId: user.userId, userCode: user.userCode, role: user.role, schoolCode: user.schoolCode }
      request.userProfile = user
      return next()
    } catch {
      return response.status(401).json({ success: false, message: '無效或已過期的憑證' })
    }
  }


const createAuthMiddleware = ({ db, appConfig = config } = {}) => {
  const verifyToken = createVerifyToken({ jwtSecret: appConfig.jwtSecret, cookieName: appConfig.authCookieName })
  const requireAuth = (request, response, next) => verifyToken(request, response, async () => {
    // Developer accounts have their own active-account check. Local test tokens use ID 0.
    if (request.auth.principalType === 'developer' || (request.user.userId === 0 && !appConfig.isProduction)) return next()
    try {
      const account = await db.get(`SELECT users.session_version, users.is_active FROM users
        JOIN schools ON schools.school_code = users.school_code
        WHERE users.id = ? AND users.school_code = ? AND users.user_code = ? AND schools.status = 1`,
      request.user.userId, request.user.schoolCode, request.user.userCode)
      if (!account || !account.is_active || (account.session_version ?? 0) !== (request.auth.sessionVersion ?? 0)) {
        return response.status(401).json({ success: false, message: 'Session expired; please sign in again' })
      }
      next()
    } catch (error) { next(error) }
  })
  const requireRoles = (...roles) => (request, response, next) => {
    if (!request.user || !roles.includes(request.user.role)) {
      return response.status(403).json({ success: false, message: 'Insufficient permission' })
    }
    next()
  }

  const verifyDeveloper = async (request, response, next) => {
    if (request.auth?.principalType !== 'developer' || request.user?.role !== 'developer-admin') {
      return response.status(403).json({ success: false, message: 'Developer access required' })
    }
    try {
      const account = await db.get('SELECT id FROM developer_accounts WHERE id = ? AND user_code = ? AND is_active = 1', request.user.userId, request.user.userCode)
      if (!account) return response.status(401).json({ success: false, message: 'Developer account is inactive' })
      next()
    } catch (error) { next(error) }
  }
  return {
    requireDeveloper: verifyDeveloper,
    requireAuth,
    requireAdmin: requireRoles('admin', 'super_admin'),
  }
}

export const createApp = ({ db, appConfig = config } = {}) => {
  if (!db) throw new Error('createApp requires a database client')
  const app = express()
  app.disable('x-powered-by')
  if (appConfig.trustProxyHops) app.set('trust proxy', appConfig.trustProxyHops)
  app.use((request, response, next) => {
    request.requestId = request.get('x-request-id') ?? crypto.randomUUID()
    response.set('x-request-id', request.requestId)
    next()
  })
  app.use(helmet())
  app.use(cors({
    origin(origin, callback) {
      if (!origin || appConfig.frontendOrigins.includes(origin)) return callback(null, true)
      return callback(new Error('Origin is not allowed'))
    },
    credentials: true,
  }))
  app.use(express.json({ limit: '1mb' }))
  app.use(cookieParser())
  app.use(createCsrfProtection(appConfig.frontendOrigins))

  const context = { db, appConfig, auth: createAuthMiddleware({ db, appConfig }) }
  app.get('/api/health', (_request, response) => response.json({ success: true }))
  registerActivityRoutes(app, context)
  registerActivityListRoutes(app, context)
  registerDeveloperRoutes(app, context)
  registerEndpointRoutes(app, context)
  registerTestRoutes(app, context)
  registerAuthRoutes(app, context)
  registerUsersRoutes(app, context)
  registerImportRoutes(app, context)
  registerRoleRoutes(app, context)
  registerTemplateRoutes(app, context)

  app.use('/api', (_request, response) => response.status(404).json({ success: false, message: 'API route not found' }))
  app.use((error, request, response, _next) => {
    if (error?.type === 'entity.parse.failed') {
      return response.status(400).json({ success: false, message: 'Invalid JSON body. Check commas, quotes, and brackets; trailing commas are not allowed.', requestId: request.requestId })
    }
    if (error?.name === 'MulterError' || error instanceof TypeError) {
      return response.status(400).json({ success: false, message: error.message, requestId: request.requestId })
    }
    console.error(`[${request.requestId}]`, error?.message ?? error)
    response.status(500).json({ success: false, message: 'Unexpected server error', requestId: request.requestId })
  })
  return app
}

