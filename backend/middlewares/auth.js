import jwt from 'jsonwebtoken'
import { config } from '../config.js'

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
    !Number.isInteger(userId)
    || userId < 0
    || typeof userCode !== 'string'
    || !userCode.trim()
    || typeof role !== 'string'
    || !role.trim()
    || role.length > 100
  ) return null
  return {
    userId,
    userCode: userCode.trim(),
    role: role.trim(),
    chiName: typeof payload.chiName === 'string' ? payload.chiName : (typeof payload.name === 'string' ? payload.name : ''),
    engName: typeof payload.engName === 'string' ? payload.engName : null,
  }
}

export const createVerifyToken = ({ jwtSecret = config.jwtSecret, cookieName = config.authCookieName } = {}) =>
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
      request.user = { userId: user.userId, userCode: user.userCode, role: user.role }
      request.userProfile = user
      return next()
    } catch {
      return response.status(401).json({ success: false, message: '無效或已過期的憑證' })
    }
  }

export const verifyToken = createVerifyToken()

export const createAuthMiddleware = ({ appConfig = config } = {}) => {
  const requireAuth = createVerifyToken({ jwtSecret: appConfig.jwtSecret, cookieName: appConfig.authCookieName })
  const requireRoles = (...roles) => (request, response, next) => {
    if (!request.user || !roles.includes(request.user.role)) {
      return response.status(403).json({ success: false, message: 'Insufficient permission' })
    }
    next()
  }

  return {
    verifyToken: requireAuth,
    requireAuth,
    requireAdmin: requireRoles('admin', 'super_admin'),
    requireObserver: requireRoles('observer'),
    requireTeacher: requireRoles('teacher'),
    requireAllRoles: (request, response, next) => requireAuth(request, response, next),
  }
}

