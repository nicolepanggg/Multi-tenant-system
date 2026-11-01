import { asNonEmptyString } from './validation.js'

export const PROTECTED_ROLE_CODES = new Set(['super_admin', 'admin', 'developer-admin'])

export const normalizeRoleCode = (roleName) => roleName
  .trim()
  .toLowerCase()
  .replace(/\s+/g, '_')


export const readRoleNameChi = (input) => {
  const value = input?.roleName_chi
  return value === undefined || value === null || value === '' ? null : asNonEmptyString(value, 'roleName_chi', 100)
}
