import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
const port = 5248
const url = 'http://127.0.0.1:' + port
export default defineConfig({
  testDir: './browser',
  workers: 1,
  timeout: 45000,
  expect: { timeout: 9000 },
  webServer: {
    command: 'node server/main.js',
    url,
    timeout: 12000,
    env: { WORLD_DIR: '.tmp/playwright', HOST: '127.0.0.1', PORT: String(port) },
  },
  use: {
    baseURL: url,
    viewport: { width: 1280, height: 720 },
    screenshot: 'only-on-failure',
    channel: existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined,
    launchOptions: {
      args: [
        '--enable-unsafe-swiftshader',
        '--disable-renderer-backgrounding',
        '--disable-background-timer-throttling',
      ],
    },
  },
})
