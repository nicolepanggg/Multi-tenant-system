import rateLimit from 'express-rate-limit'
import jwt from 'jsonwebtoken'
import { authCookieOptions, config } from '../config.js'
import { verifyPassword } from '../utils/password.js'
import { asNonEmptyString, isValidationError } from '../utils/validation.js'

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
})

export const registerAuthRoutes = (app, { db, auth, appConfig = config }) => {
  app.post('/api/login', loginLimiter, async (request, response, next) => {
    try {
      const schoolCode = asNonEmptyString(request.body?.schoolCode, 'schoolCode', 100)
      const userCode = asNonEmptyString(request.body?.userCode ?? request.body?.userId, 'userCode', 100)
      const password = asNonEmptyString(request.body?.password, 'password', 200)
      const user = await db.get(
        `SELECT users.* FROM users JOIN schools ON schools.school_code = users.school_code
         WHERE users.user_code = ? AND users.school_code = ? AND schools.status = 1`,
        userCode,
        schoolCode,
      )
      if (!user || !user.is_active || !(await verifyPassword(password, user.password_hash))) {
        return response.status(401).json({ success: false, message: 'Invalid credentials' })
      }

      const token = jwt.sign(
        {
          strn: user.user_code,
          account_type: user.role_code,
          name: user.chi_name,
          sessionVersion: user.session_version ?? 0,
          userId: user.id,
          schoolCode: user.school_code,
          userCode: user.user_code,
          role: user.role_code,
          chiName: user.chi_name,
          engName: user.eng_name,
        },
        appConfig.jwtSecret,
        {
          algorithm: 'HS256',
          expiresIn: appConfig.jwtExpiresIn,
          issuer: 'sheklei-api',
          audience: 'sheklei-web',
          subject: String(user.id),
        },
      )
      response.cookie(appConfig.authCookieName, token, authCookieOptions)
      return response.json({
        success: true,
        user: { userId: user.id, schoolCode: user.school_code, userCode: user.user_code, chiName: user.chi_name, engName: user.eng_name, role: user.role_code },
      })
    } catch (error) {
      if (isValidationError(error)) return response.status(400).json({ success: false, message: error.message })
      next(error)
    }
  })

  app.get('/api/auth/me', auth.requireAuth, (request, response) => {
    response.json({ success: true, user: request.userProfile })
  })

  app.post('/api/logout', (request, response) => {
    const { maxAge: _maxAge, ...clearCookieOptions } = authCookieOptions
    response.clearCookie(appConfig.authCookieName, clearCookieOptions)
    response.json({ success: true })
  })
}

