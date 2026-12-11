import { defineConfig, devices } from '@playwright/test'

const deployedUrl = process.env.PLAYWRIGHT_BASE_URL
const baseURL = deployedUrl ?? 'http://localhost:5173'
const localServer = ['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)

function localClient(ip: string) {
  // Keep the two simulated clients in separate rate-limit buckets on the test server.
  return localServer ? { 'X-Forwarded-For': ip } : undefined
}

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  timeout: 60_000,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    channel: process.env.PLAYWRIGHT_CHANNEL,
  },
  projects: [
    { name: 'android-chromium', use: { ...devices['Pixel 7'], extraHTTPHeaders: localClient('192.0.2.10') } },
    { name: 'iphone-viewport', use: { ...devices['iPhone 13'], browserName: 'chromium', extraHTTPHeaders: localClient('192.0.2.11') } },
  ],
  webServer: deployedUrl ? undefined : [
    {
      command: '.venv/bin/python -m alembic upgrade head && .venv/bin/python -m uvicorn app.main:app --port 8000 --ws-max-size 1024',
      cwd: '../backend',
      url: 'http://127.0.0.1:8000/api/v1/health',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'npm run dev',
      env: { POKER_PROXY_TARGET: 'http://127.0.0.1:8000' },
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
    },
  ],
})
