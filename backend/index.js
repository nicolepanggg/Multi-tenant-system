import { fileURLToPath } from 'node:url'
import { config } from './config.js'
import { createApp } from './app.js'
import { createDatabase, initializeDatabase } from './db/database.js'

export const startServer = async () => {
  const database = createDatabase(config.mysql)
  await initializeDatabase(database)
  const app = createApp({ db: database.db })
  const server = app.listen(config.port, () => {
    console.log(`Sheklei API listening on http://localhost:${config.port}`)
  })
  const shutdown = () => server.close(() => database.pool.end())
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
  return { app, server, database }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  startServer().catch((error) => {
    console.error('Failed to start Sheklei API:', error.message)
    process.exitCode = 1
  })
}

