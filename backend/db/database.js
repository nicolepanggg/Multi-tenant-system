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
        (id, activity_code, school_code, user_code, author, updated_by, status, score, create_at, update_at)
        SELECT p.id, (SELECT a.activity_code FROM activity a
          WHERE a.school_code = p.school_code AND a.id = p.activity_id),
          p.school_code, p.user_code, p.author, p.updated_by, p.status, p.score, p.create_at, p.update_at
        FROM activity_list p`)
      await transactionDb.run('DROP TABLE activity_list')
      await transactionDb.run('ALTER TABLE activity_list_upgrade RENAME TO activity_list')
    }
    await schema.seeds(transactionDb)
  })
}
