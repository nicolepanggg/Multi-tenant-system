export const PROTECTED_ROLE_CODES = new Set(['super_admin', 'admin', 'developer-admin'])

export const normalizeRoleCode = (roleName) => roleName
  .trim()
  .toLowerCase()
  .replace(/\s+/g, '_')

