import apiClient from './client'
import type { ApiSuccess, CreateUserInput, UserRecord } from './types'

export const listUsers = async (): Promise<UserRecord[]> => {
  const response = await apiClient.get<ApiSuccess<UserRecord[]>>('users')
  return response.data.data
}
export const createUser = async (input: CreateUserInput): Promise<UserRecord> => {
  const response = await apiClient.post<ApiSuccess<UserRecord>>('import/users', input)
  return response.data.data
}

