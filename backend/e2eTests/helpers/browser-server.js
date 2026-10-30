import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { createFixture } from './fixture.js'

const { app, database } = await createFixture()
const backend = app.listen(4190, 'localhost')
await new Promise((resolve, reject) => {
  backend.once('listening', resolve)
  backend.once('error', reject)
})
const root = fileURLToPath(new URL('../../../frontend/', import.meta.url))
const frontend = await createServer({
  root,
  configFile: fileURLToPath(new URL('../../../frontend/vite.config.ts', import.meta.url)),
  server: {
    host: 'localhost', port: 4185, strictPort: true,
    proxy: { '/api': { target: 'http://localhost:4190', changeOrigin: true } },
  },
})
await frontend.listen()
const stop = async () => {
  await frontend.close()
  await new Promise((resolve) => backend.close(resolve))
  await database.pool.end()
  process.exit(0)
}
process.once('SIGTERM', stop)
process.once('SIGINT', stop)
