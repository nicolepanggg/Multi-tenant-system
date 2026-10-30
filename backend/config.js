import 'dotenv/config'

const integer = (name, fallback) => {
  const value = Number.parseInt(process.env[name] ?? String(fallback), 10)
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer`)
  }
  return value
}

const dbType = process.env.DB_TYPE ?? 'sqlite'
if (dbType !== 'sqlite') {
  throw new Error('Only SQLite is supported; set DB_TYPE=sqlite')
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
  dbType,
  sqlitePath: process.env.SQLITE_PATH ?? './data/sheklei.sqlite',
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

