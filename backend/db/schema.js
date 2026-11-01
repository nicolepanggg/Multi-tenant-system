const sqliteTables = [
  `CREATE TABLE IF NOT EXISTS developer_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_code TEXT NOT NULL UNIQUE,
    chi_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
  )`,
  `CREATE TABLE IF NOT EXISTS schools (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    school_code TEXT NOT NULL UNIQUE,
    school_name_chi TEXT NOT NULL,
    school_name_eng TEXT,
    school_features TEXT DEFAULT '{}',
    status INTEGER NOT NULL DEFAULT 1 CHECK (status IN (0, 1)),
    author TEXT NOT NULL,
    create_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    update_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,

  `CREATE TABLE IF NOT EXISTS roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    school_code TEXT NOT NULL REFERENCES schools(school_code),
    role_code TEXT NOT NULL,
    role_name TEXT NOT NULL,
    role_name_chi TEXT,
    author TEXT NOT NULL,
    create_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (school_code, role_code)
  )`,

  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    school_code TEXT NOT NULL REFERENCES schools(school_code),
    role_code TEXT NOT NULL,
    user_code TEXT NOT NULL,
    chi_name TEXT NOT NULL,
    eng_name TEXT,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    password_hash TEXT NOT NULL,
    session_version INTEGER NOT NULL DEFAULT 0,
    create_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (school_code, user_code),
    FOREIGN KEY (school_code, role_code) REFERENCES roles(school_code, role_code)
  )`,
  `CREATE TABLE IF NOT EXISTS activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    school_code TEXT NOT NULL REFERENCES schools(school_code),
    user_code TEXT NOT NULL,
    author TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    source_type TEXT NOT NULL DEFAULT 'manual',
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '{}',
    create_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (school_code, user_code) REFERENCES users(school_code, user_code),
    FOREIGN KEY (school_code, author) REFERENCES users(school_code, user_code),
    FOREIGN KEY (school_code, updated_by) REFERENCES users(school_code, user_code)
  )`,
  // Developer-managed templates are shared by all schools.
  `CREATE TABLE IF NOT EXISTS templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    template_code TEXT NOT NULL UNIQUE,
    template_name TEXT NOT NULL
  )`,

  // Only platform developers grant templates to schools.
  `CREATE TABLE IF NOT EXISTS school_templates (
    school_code TEXT NOT NULL REFERENCES schools(school_code),
    template_code TEXT NOT NULL REFERENCES templates(template_code),
    PRIMARY KEY (school_code, template_code)
  )`,

  // The role and school entitlement must belong to the same school.
  `CREATE TABLE IF NOT EXISTS role_templates (
    school_code TEXT NOT NULL,
    role_code TEXT NOT NULL,
    template_code TEXT NOT NULL,
    PRIMARY KEY (school_code, role_code, template_code),
    FOREIGN KEY (school_code, role_code) REFERENCES roles(school_code, role_code) ON DELETE CASCADE,
    FOREIGN KEY (school_code, template_code) REFERENCES school_templates(school_code, template_code) ON DELETE CASCADE
  )`,

]

const sqliteIndexes = [
  'CREATE INDEX IF NOT EXISTS idx_activity_school_id ON activity(school_code, id)',
  'CREATE INDEX IF NOT EXISTS idx_users_school_role_active ON users(school_code, role_code, is_active)',
]

const seedSchool = async (db, schoolCode = 'default', schoolName = 'Default school') => {
  await db.run(`INSERT INTO schools (school_code, school_name_chi, author)
    SELECT ?, ?, 'system'
    WHERE NOT EXISTS (SELECT 1 FROM schools WHERE school_code = ?)`, schoolCode, schoolName, schoolCode)
  for (const role of ['super_admin', 'admin']) {
    await db.run(`INSERT INTO roles (school_code, role_code, role_name, author)
      SELECT ?, ?, ?, 'system'
      WHERE NOT EXISTS (SELECT 1 FROM roles WHERE school_code = ? AND role_code = ?)`,
    schoolCode, role, role, schoolCode, role)
  }
}

// SQLite tables, indexes and school initialization.
export const SQLITE_DATABASE_SCHEMA = {
  tables: sqliteTables,
  indexes: sqliteIndexes,
  seeds: seedSchool,
}
