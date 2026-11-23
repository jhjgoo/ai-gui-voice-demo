export default {
  testDir: '../../../tests/e2e',
  testMatch: 'modern-web-quality.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 15000,
  use: { channel: 'chrome', viewport: { width: 1280, height: 800 } },
  outputDir: './frontend-raw/playwright-results',
}
