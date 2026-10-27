export const MYSQL_DATABASE_SCHEMA = [
  {
    name: 'roles',
    create: `CREATE TABLE IF NOT EXISTS roles (
      id INTEGER NOT NULL AUTO_INCREMENT,
      role_code VARCHAR(100) NOT NULL,
      role_name VARCHAR(100) NOT NULL,
      author VARCHAR(100) NOT NULL,
      create_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      update_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_roles_role_code (role_code)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
  },
  {
    name: 'users',
    create: `CREATE TABLE IF NOT EXISTS users (
      id INTEGER NOT NULL AUTO_INCREMENT,
      user_code VARCHAR(100) NOT NULL,
      chi_name VARCHAR(100) NOT NULL,
      eng_name VARCHAR(100) NULL,
      role_code VARCHAR(100) NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      password_hash VARCHAR(255) NOT NULL,
      create_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_users_user_code (user_code),
      INDEX idx_users_role_active (role_code, is_active),
      CONSTRAINT fk_users_role_code FOREIGN KEY (role_code) REFERENCES roles(role_code)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
  },
  {
    name: 'schema_migrations',
    technical: true,
    create: `CREATE TABLE IF NOT EXISTS schema_migrations (
      migration_id VARCHAR(100) NOT NULL,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (migration_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
  },
]

export const SCHEMA_SEEDS = [
  ...[
    ['super_admin', 'super_admin', 'system'],
    ['admin', 'admin', 'system'],
  ].map((values) => ({
    sql: `INSERT INTO roles (role_code, role_name, author)
      SELECT ?, ?, ? FROM DUAL
      WHERE NOT EXISTS (SELECT 1 FROM roles WHERE role_code = ?)`,
    values: [...values, values[0]],
  })),
]

export const MYSQL_DATABASE_MIGRATIONS = [
  {
    id: '20261024_users_add_internal_id_and_user_code',
    async up(pool) {
      const [columns] = await pool.query('SHOW COLUMNS FROM users')
      if (columns.some((column) => column.Field === 'user_code')) return
      await pool.query(`ALTER TABLE users
        DROP PRIMARY KEY,
        CHANGE COLUMN id user_code VARCHAR(100) NOT NULL,
        ADD COLUMN id INTEGER NOT NULL AUTO_INCREMENT FIRST,
        ADD PRIMARY KEY (id),
        ADD UNIQUE KEY uq_users_user_code (user_code)`)
    },
  },
  {
    id: '20261024_users_use_roles_table',
    async up(pool) {
      const [columns] = await pool.query('SHOW COLUMNS FROM users')
      if (columns.some((column) => column.Field === 'role_code')) return
      await pool.query(`INSERT INTO roles (role_code, role_name, author) VALUES
        ('super_admin', 'Super Admin', 'system'),
        ('admin', 'Admin', 'system'),
        ('observer', 'Observer', 'system'),
        ('teacher', 'Teacher', 'system')
        ON DUPLICATE KEY UPDATE role_name = VALUES(role_name)`)
      await pool.query('ALTER TABLE users CHANGE COLUMN role role_code VARCHAR(100) NOT NULL')
      await pool.query("UPDATE users SET role_code = 'super_admin' WHERE role_code = 'superAdmin'")
      await pool.query('ALTER TABLE users ADD CONSTRAINT fk_users_role_code FOREIGN KEY (role_code) REFERENCES roles(role_code)')
    },
  },
  {
    id: '20261024_roles_only_admin_defaults',
    async up(pool) {
      await pool.query("UPDATE roles SET role_name = role_code WHERE role_code IN ('super_admin', 'admin')")
      await pool.query(`DELETE roles FROM roles
        LEFT JOIN users ON users.role_code = roles.role_code
        WHERE roles.role_code IN ('observer', 'teacher') AND users.id IS NULL`)
    },
  },
]
