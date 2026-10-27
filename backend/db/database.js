import mysql from 'mysql2/promise'
import { createTransactionalDb } from './client.js'
import { MYSQL_DATABASE_MIGRATIONS, MYSQL_DATABASE_SCHEMA, SCHEMA_SEEDS } from './schema.js'

export const createDatabase = (mysqlConfig) => {
  const pool = mysql.createPool({
    ...mysqlConfig,
    waitForConnections: true,
    timezone: 'Z',
    charset: 'utf8mb4',
    decimalNumbers: true,
    namedPlaceholders: false,
  })
  return { pool, db: createTransactionalDb(pool) }
}

export const initializeDatabase = async ({ pool, db }) => {
  for (const table of MYSQL_DATABASE_SCHEMA) {
    await pool.query(table.create)
  }
  for (const migration of MYSQL_DATABASE_MIGRATIONS) {
    const applied = await db.get('SELECT migration_id FROM schema_migrations WHERE migration_id = ?', migration.id)
    if (applied) continue
    await migration.up(pool)
    await db.run('INSERT INTO schema_migrations (migration_id) VALUES (?)', migration.id)
  }
  await db.transaction(async (transactionDb) => {
    for (const seed of SCHEMA_SEEDS) {
      await transactionDb.run(seed.sql, ...seed.values)
    }
  })
}

