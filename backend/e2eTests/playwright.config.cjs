const { defineConfig } = require('@playwright/test')
const path = require('node:path')

module.exports = defineConfig({
  testDir: './browser',
  testMatch: '**/*.spec.js',
  workers: 1,
  reporter: 'list',
  outputDir: '../../test-results',
  use: { baseURL: 'http://localhost:4185', browserName: 'chromium', trace: 'retain-on-failure' },
  webServer: {
    command: 'node backend/e2eTests/helpers/browser-server.js',
    cwd: path.resolve(__dirname, '../..'),
    url: 'http://localhost:4185',
    reuseExistingServer: false,
    timeout: 60000,
  },
})
