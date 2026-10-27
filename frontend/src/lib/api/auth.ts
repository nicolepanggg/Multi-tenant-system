import apiClient from './client'
import type { AuthStatusResponse, CurrentUser, LoginResponse } from './types'

export const login = async (userCode: string, password: string): Promise<CurrentUser> => {
  const response = await apiClient.post<LoginResponse>('login', { userCode, password })
  return response.data.user
}
export const getCurrentUser = async (): Promise<CurrentUser> => {
  const response = await apiClient.get<AuthStatusResponse>('auth/me')
  return response.data.user
}
export const logout = async (): Promise<void> => { await apiClient.post('logout') }

