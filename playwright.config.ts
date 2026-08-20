import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL: 'http://127.0.0.1:5173' },
  projects: [{ name: 'chrome', use: { channel: 'chrome' } }],
  webServer: [
    {
      command: 'npm run dev:web',
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'npm run dev:server',
      url: 'http://127.0.0.1:8000/health',
      env: { NODE_ENV: 'test', DEMO_MODEL: 'scripted' },
      reuseExistingServer: !process.env.CI,
    },
  ],
})
