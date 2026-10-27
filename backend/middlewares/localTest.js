import { config } from '../config.js'

const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

export const requireLocalTestEndpoint = (request, response, next) => {
  if (config.isProduction) {
    return response.status(404).json({ success: false, message: 'API route not found' })
  }
  const address = request.socket.remoteAddress
  if (!LOOPBACK_ADDRESSES.has(address)) {
    return response.status(403).json({ success: false, message: 'This endpoint is available from localhost only' })
  }
  return next()
}

