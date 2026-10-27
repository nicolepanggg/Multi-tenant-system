const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export const createCsrfProtection = (allowedOrigins) => (request, response, next) => {
  if (SAFE_METHODS.has(request.method)) return next()
  const source = request.get('origin') ?? request.get('referer')
  if (!source) return next()
  try {
    const origin = new URL(source).origin
    if (allowedOrigins.includes(origin)) return next()
  } catch {
    // Invalid origin is rejected below.
  }
  return response.status(403).json({ success: false, message: 'Request origin is not allowed' })
}

