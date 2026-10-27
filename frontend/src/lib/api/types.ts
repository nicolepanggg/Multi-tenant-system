export type UserRole = string

export interface CurrentUser {
  userId: number
  userCode: string
  chiName: string
  engName: string | null
  role: UserRole
}

export interface ApiSuccess<T> { success: true; data: T }
export interface LoginResponse { success: true; user: CurrentUser }
export interface AuthStatusResponse { success: true; user: CurrentUser }
export interface ApiErrorBody {
  success: false
  message: string
  requestId?: string
  errors?: Array<{ row?: number; field?: string; message: string }>
}

export interface UserRecord extends CurrentUser { isActive: boolean; createdAt?: string }
export interface CreateUserInput {
  userCode: string
  chiName: string
  engName?: string
  role: UserRole
  isActive?: boolean
  password: string
}

export interface RoleRecord {
  roleId: number
  roleCode: string
  roleName: string
  author: string
  createdAt: string
  updatedAt: string
  isProtected: boolean
}

