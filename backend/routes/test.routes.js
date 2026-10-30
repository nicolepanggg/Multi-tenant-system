import jwt from 'jsonwebtoken'
import { config } from '../config.js'
import { requireLocalTestEndpoint } from '../middlewares/localTest.js'

const TEST_ROLES = new Set(['teacher', 'observer', 'admin', 'super_admin'])

export const registerTestRoutes = (app, { appConfig = config } = {}) => {
  app.get('/api/test/generate-token/:role', requireLocalTestEndpoint, (request, response) => {
    const requestedRole = request.params.role
    if (!TEST_ROLES.has(requestedRole)) {
      return response.status(400).json({
        success: false,
        message: `role 必須是 ${[...TEST_ROLES].join(', ')} 其中之一`,
      })
    }

    const userCode = `${requestedRole}-test`
    const payload = {
      schoolCode: 'default',
      strn: userCode,
      account_type: requestedRole,
      name: '測試員',
      userId: 0,
      userCode,
      role: requestedRole,
      chiName: '測試員',
      engName: null,
    }
    const token = jwt.sign(payload, appConfig.jwtSecret, {
      algorithm: 'HS256',
      expiresIn: '1h',
      issuer: 'sheklei-api',
      audience: 'sheklei-web',
      subject: '0',
    })

    return response.json({
      message: `成功產生 ${requestedRole} 的 Token`,
      token,
    })
  })
}
