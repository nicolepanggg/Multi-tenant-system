import apiClient from './client'
import type { ApiSuccess, RoleRecord } from './types'

export const listRoles = async (): Promise<RoleRecord[]> => {
  const response = await apiClient.get<ApiSuccess<RoleRecord[]>>('roles')
  return response.data.data
}

export const createRole = async (roleName: string): Promise<RoleRecord> => {
  const response = await apiClient.post<ApiSuccess<RoleRecord>>('import/roles', { roleName })
  return response.data.data
}

export const updateRole = async (id: number, roleName: string): Promise<RoleRecord> => {
  const response = await apiClient.patch<ApiSuccess<RoleRecord>>('update/roles', { id, roleName })
  return response.data.data
}

export const deleteRole = async (id: number): Promise<void> => {
  await apiClient.delete(`update/roles/${id}`)
}
