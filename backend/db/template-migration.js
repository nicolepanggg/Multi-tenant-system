import { SQLITE_DATABASE_SCHEMA } from './schema.js'

export const hasLegacyTemplateGrants = async (db) => {
  const columns = await db.all('PRAGMA table_info(school_templates)')
  const roleColumns = await db.all('PRAGMA table_info(role_templates)')
  return columns.some(column => column.name === 'school_id') || roleColumns.some(column => column.name === 'role_id')
}

// Called inside initialization's transaction. Invalid legacy grants stop the
// migration rather than silently losing permissions or enabling new schools.
export const migrateTemplateGrants = async (tx) => {
  if (!await hasLegacyTemplateGrants(tx)) return
  const schoolColumns = await tx.all('PRAGMA table_info(school_templates)')
  const roleColumns = await tx.all('PRAGMA table_info(role_templates)')
  const legacySchools = schoolColumns.some(column => column.name === 'school_id')
  const legacyRoles = roleColumns.some(column => column.name === 'role_id')
  const schoolGrants = await tx.all(legacySchools
    ? `SELECT s.school_code, st.template_code FROM school_templates st LEFT JOIN schools s ON s.id = st.school_id`
    : 'SELECT school_code, template_code FROM school_templates')
  const roleGrants = await tx.all(legacyRoles
    ? `SELECT r.school_code, r.role_code, rt.template_code FROM role_templates rt LEFT JOIN roles r ON r.id = rt.role_id`
    : 'SELECT school_code, role_code, template_code FROM role_templates')
  const key = (school, code) => JSON.stringify([school, code])
  const entitlements = new Set(schoolGrants.map(row => key(row.school_code, row.template_code)))
  for (const row of schoolGrants) {
    if (!row.school_code) throw new Error('Template migration: school grant references a missing school; no changes saved')
  }
  for (const row of roleGrants) {
    if (!row.school_code || !row.role_code || !entitlements.has(key(row.school_code, row.template_code))) {
      throw new Error(`Template migration: invalid role grant ${JSON.stringify(row)}; fix its school entitlement first. No changes saved`)
    }
  }
  await tx.run('DROP TABLE role_templates')
  await tx.run('DROP TABLE school_templates')
  for (const table of ['school_templates', 'role_templates']) {
    await tx.run(SQLITE_DATABASE_SCHEMA.tables.find(sql => sql.includes(`EXISTS ${table} (`)))
  }
  for (const row of schoolGrants) await tx.run('INSERT INTO school_templates VALUES (?, ?)', row.school_code, row.template_code)
  for (const row of roleGrants) await tx.run('INSERT INTO role_templates VALUES (?, ?, ?)', row.school_code, row.role_code, row.template_code)
  if ((await tx.all('PRAGMA foreign_key_check')).length) throw new Error('Template migration foreign key check failed; changes rolled back')
}
