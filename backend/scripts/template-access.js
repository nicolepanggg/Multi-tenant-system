import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { config } from '../config.js'
import { createDatabase, initializeDatabase } from '../db/database.js'
import { asInteger, asNonEmptyString } from '../utils/validation.js'

// Local developer operation; there is intentionally no public school-grant API.
export const setSchoolTemplateAccess = (db, action, schoolId, templateCode, templateName) => {
  if (!['grant', 'revoke'].includes(action)) throw new TypeError('action must be grant or revoke')
  asInteger(schoolId, 'schoolId', 1, Number.MAX_SAFE_INTEGER)
  const code = asNonEmptyString(templateCode, 'templateCode', 100)
  const name = templateName === undefined ? undefined : asNonEmptyString(templateName, 'templateName', 255)
  return db.transaction(async (transaction) => {
    const school = await transaction.get('SELECT school_code FROM schools WHERE id = ?', schoolId)
    if (!school) throw new TypeError('School not found')
    if (action === 'revoke') {
      await transaction.run(`DELETE FROM role_templates WHERE template_code = ?
        AND role_id IN (SELECT id FROM roles WHERE school_code = ?)`, code, school.school_code)
      await transaction.run('DELETE FROM school_templates WHERE school_id = ? AND template_code = ?', schoolId, code)
      return
    }
    if (name) {
      await transaction.run(`INSERT INTO templates (template_code, template_name) VALUES (?, ?)
        ON CONFLICT(template_code) DO UPDATE SET template_name = excluded.template_name`, code, name)
    }
    if (!await transaction.get('SELECT id FROM templates WHERE template_code = ?', code)) {
      throw new TypeError('Template not found; provide its name to create it')
    }
    await transaction.run(`INSERT INTO school_templates (school_id, template_code) VALUES (?, ?)
      ON CONFLICT(school_id, template_code) DO NOTHING`, schoolId, code)
  })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [action, schoolId, templateCode, templateName] = process.argv.slice(2)
  const database = createDatabase(config)
  try {
    await initializeDatabase(database)
    if (action === 'list') {
      console.table(await database.db.all('SELECT id, school_code, school_name_chi FROM schools ORDER BY id'))
    } else {
      await setSchoolTemplateAccess(database.db, action, Number(schoolId), templateCode, templateName)
      console.log(`Template ${templateCode}: ${action} completed for school ID ${schoolId}`)
    }
  } catch (error) {
    console.error(error.message)
    console.error('Usage: node scripts/template-access.js <grant|revoke> <schoolId> <templateCode> [templateName]')
    process.exitCode = 1
  } finally { await database.pool.end() }
}
