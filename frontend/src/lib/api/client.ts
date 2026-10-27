import axios, { AxiosError } from 'axios'
import type { ApiErrorBody } from './types'

export class ApiError extends Error {
  readonly status?: number
  readonly requestId?: string
  readonly details?: ApiErrorBody['errors']

  constructor(message: string, options: { status?: number; requestId?: string; details?: ApiErrorBody['errors'] } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = options.status
    this.requestId = options.requestId
    this.details = options.details
  }
}

type UnauthorizedListener = () => void
const unauthorizedListeners = new Set<UnauthorizedListener>()
export const onUnauthorized = (listener: UnauthorizedListener) => {
  unauthorizedListeners.add(listener)
  return () => unauthorizedListeners.delete(listener)
}

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 60_000,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
})

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiErrorBody>) => {
    if (error.response?.status === 401) unauthorizedListeners.forEach((listener) => listener())
    const body = error.response?.data
    return Promise.reject(new ApiError(body?.message ?? 'Unable to complete the request', {
      status: error.response?.status,
      requestId: body?.requestId,
      details: body?.errors,
    }))
  },
)

export default apiClient

