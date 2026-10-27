const shapeResult = (result) => ({
  affectedRows: result.affectedRows ?? 0,
  insertId: result.insertId ?? null,
})

export const createDbClient = (executor) => ({
  async all(sql, ...params) {
    const [rows] = await executor.execute(sql, params)
    return rows
  },
  async get(sql, ...params) {
    const [rows] = await executor.execute(sql, params)
    return rows[0] ?? null
  },
  async run(sql, ...params) {
    const [result] = await executor.execute(sql, params)
    return shapeResult(result)
  },
})

export const createTransactionalDb = (pool) => {
  const client = createDbClient(pool)
  return {
    ...client,
    async transaction(callback) {
      const connection = await pool.getConnection()
      try {
        await connection.beginTransaction()
        const result = await callback(createDbClient(connection))
        await connection.commit()
        return result
      } catch (error) {
        await connection.rollback()
        throw error
      } finally {
        connection.release()
      }
    },
  }
}

