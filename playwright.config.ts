import { defineConfig } from '@playwright/test'

const port = 4187
const baseURL = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  use: {
    baseURL,
    viewport: { width: 1600, height: 900 },
    launchOptions: { executablePath: process.env.GHOST_CHROMIUM_PATH },
  },
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    url: baseURL,
  },
})
