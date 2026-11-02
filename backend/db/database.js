import { createSqliteDatabase } from './sqlite.js'
import { config } from '../config.js'
import { SQLITE_DATABASE_SCHEMA } from './schema.js'

export const createDatabase = (options = config) => createSqliteDatabase(options.sqlitePath)

export const initializeDatabase = async ({ db }) => {
  const schema = SQLITE_DATABASE_SCHEMA
  await db.transaction(async (transactionDb) => {
    const activityColumns = await transactionDb.all('PRAGMA table_info(activity)')
    if (activityColumns.some(column => column.name === 'title')) {
      const activitySql = schema.tables.find(sql => sql.startsWith('CREATE TABLE IF NOT EXISTS activity ('))
      await transactionDb.run(activitySql.replace('activity (', 'activity_upgrade ('))
      await transactionDb.run(`INSERT INTO activity_upgrade
        (id, school_code, activity_code, author, updated_by, source_type, title_en, description_en, details, create_at, update_at)
        SELECT id, school_code, school_code || '_' || title || '_' || create_at || '_legacy_' || id,
          author, updated_by, source_type, title, description, details, create_at, update_at FROM activity`)
      await transactionDb.run('DROP TABLE activity')
      await transactionDb.run('ALTER TABLE activity_upgrade RENAME TO activity')
    }
    for (const sql of schema.tables) await transactionDb.run(sql)
    const roleColumns = await transactionDb.all('PRAGMA table_info(roles)')
    if (!roleColumns.some(column => column.name === 'role_name_chi')) {
      await transactionDb.run('ALTER TABLE roles ADD COLUMN role_name_chi TEXT')
    }
    const userColumns = await transactionDb.all('PRAGMA table_info(users)')
    if (!userColumns.some(column => column.name === 'session_version')) {
      await transactionDb.run('ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0')
    }
    for (const sql of schema.indexes) await transactionDb.run(sql)
    const participantColumns = await transactionDb.all('PRAGMA table_info(activity_list)')
    if (participantColumns.some(column => column.name === 'activity_id')) {
      const listSql = schema.tables.find(sql => sql.startsWith('CREATE TABLE IF NOT EXISTS activity_list ('))
      await transactionDb.run(listSql.replace('activity_list (', 'activity_list_upgrade ('))
      await transactionDb.run(`INSERT INTO activity_list_upgrade
        (id, activity_code, school_code, user_code, author, updated_by, status, legacy_status, score, impression, media, create_at, update_at)
        SELECT p.id, (SELECT a.activity_code FROM activity a
          WHERE a.school_code = p.school_code AND a.id = p.activity_id),
          p.school_code, p.user_code, p.author, p.updated_by, 0, p.status, p.score,
          ${participantColumns.some(c => c.name === 'impression') ? 'p.impression' : "''"},
          ${participantColumns.some(c => c.name === 'media') ? 'p.media' : "''"}, p.create_at, p.update_at
        FROM activity_list p`)
      await transactionDb.run('DROP TABLE activity_list')
      await transactionDb.run('ALTER TABLE activity_list_upgrade RENAME TO activity_list')
    }
    const currentParticipantColumns = await transactionDb.all('PRAGMA table_info(activity_list)')
    if (!currentParticipantColumns.some(column => column.name === 'impression')) {
      await transactionDb.run("ALTER TABLE activity_list ADD COLUMN impression TEXT NOT NULL DEFAULT ''")
    }
    if (!currentParticipantColumns.some(column => column.name === 'media')) {
      await transactionDb.run("ALTER TABLE activity_list ADD COLUMN media TEXT NOT NULL DEFAULT ''")
    }
    const workflowColumns = [
      ["submission_status", "TEXT NOT NULL DEFAULT 'draft' CHECK (submission_status IN ('draft', 'submitted'))"],
      ['submission_at', 'TEXT'], ['grade_submitted_by', 'TEXT'], ['grade_submitted_at', 'TEXT'],
      ['approval_round', 'INTEGER NOT NULL DEFAULT 0'], ['legacy_status', 'INTEGER'],
    ]
    const hasWorkflow = (await transactionDb.all('PRAGMA table_info(activity_list)')).some(column => column.name === 'submission_status')
    for (const [name, definition] of workflowColumns) {
      const columns = await transactionDb.all('PRAGMA table_info(activity_list)')
      if (!columns.some(column => column.name === name)) await transactionDb.run(`ALTER TABLE activity_list ADD COLUMN ${name} ${definition}`)
    }
    // Previous numeric statuses had no workflow guarantees. Preserve them for reference,
    // and require legacy records to complete the new submission/approval process.
    if (!hasWorkflow) await transactionDb.run('UPDATE activity_list SET legacy_status = status, status = 0')
    await schema.seeds(transactionDb)
  })
}
