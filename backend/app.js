import crypto from 'node:crypto'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { config } from './config.js'
import { createAuthMiddleware } from './middlewares/auth.js'
import { createCsrfProtection } from './middlewares/csrf.js'
import { registerAuthRoutes } from './routes/auth.routes.js'
import { registerImportRoutes } from './routes/import.routes.js'
import { registerRoleRoutes } from './routes/roles.routes.js'
import { registerTestRoutes } from './routes/test.routes.js'
import { registerUsersRoutes } from './routes/users.routes.js'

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

  const context = { db, appConfig, auth: createAuthMiddleware({ appConfig }) }
  app.get('/api/health', (_request, response) => response.json({ success: true }))
  registerTestRoutes(app, context)
  registerAuthRoutes(app, context)
  registerUsersRoutes(app, context)
  registerImportRoutes(app, context)
  registerRoleRoutes(app, context)

  app.use('/api', (_request, response) => response.status(404).json({ success: false, message: 'API route not found' }))
  app.use((error, request, response, _next) => {
    if (error?.name === 'MulterError' || error instanceof TypeError) {
      return response.status(400).json({ success: false, message: error.message, requestId: request.requestId })
    }
    console.error(`[${request.requestId}]`, error?.message ?? error)
    response.status(500).json({ success: false, message: 'Unexpected server error', requestId: request.requestId })
  })
  return app
}

