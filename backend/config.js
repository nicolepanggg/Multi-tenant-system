import 'dotenv/config'

const integer = (name, fallback) => {
  const value = Number.parseInt(process.env[name] ?? String(fallback), 10)
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer`)
  }
  return value
}

if ((process.env.DB_TYPE ?? 'mysql') !== 'mysql') {
  throw new Error('Only MySQL is supported')
}

const nodeEnv = process.env.NODE_ENV ?? 'development'
const jwtSecret = process.env.JWT_SECRET ?? 'development-only-secret-change-before-production'
if (nodeEnv === 'production' && jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must contain at least 32 characters in production')
}

export const config = Object.freeze({
  nodeEnv,
  isProduction: nodeEnv === 'production',
  port: integer('PORT', 3000),
  mysql: {
    host: process.env.DB_HOST ?? 'localhost',
    port: integer('DB_PORT', 3306),
    user: process.env.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME ?? 'sheklei',
    connectionLimit: integer('DB_CONNECTION_LIMIT', 10),
  },
  authCookieName: process.env.AUTH_COOKIE_NAME ?? 'sheklei_session',
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '12h',
  sessionDurationMs: integer('SESSION_DURATION_MS', 12 * 60 * 60 * 1000),
  trustProxyHops: integer('TRUST_PROXY_HOPS', 0),
  frontendOrigins: (process.env.FRONTEND_ORIGINS ?? 'http://localhost:4174')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean),
})

export const authCookieOptions = Object.freeze({
  httpOnly: true,
  secure: config.isProduction,
  sameSite: 'lax',
  path: '/',
  maxAge: config.sessionDurationMs,
})

