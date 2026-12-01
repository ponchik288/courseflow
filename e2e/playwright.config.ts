import { defineConfig } from '@playwright/test'

/** Порти тестового застосунку та заглушки Crossref: не перетинаються з портами розробки. */
export const APP_PORT = 3190
export const STUB_PORT = 3191

export default defineConfig({
  testDir: './tests',
  // Сценарії працюють з однією базою даних і однією заглушкою, тому виконуються по черзі.
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${APP_PORT}`,
    // За замовчуванням береться встановлений Microsoft Edge, тож окремо завантажувати браузер не треба.
    // Інший браузер: змінна PW_CHANNEL (chrome, chromium).
    channel: process.env.PW_CHANNEL ?? 'msedge',
    locale: 'uk-UA',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'node crossref-stub.mjs',
      url: `http://localhost:${STUB_PORT}/works?query.bibliographic=deep`,
      env: { STUB_PORT: String(STUB_PORT) },
      reuseExistingServer: false,
    },
    {
      // Збирає клієнт і запускає сервер на чистій тестовій схемі бази даних.
      command: 'npm run build --prefix ../client && npm run e2e:server --prefix ../server',
      url: `http://localhost:${APP_PORT}/api/health`,
      env: { PORT: String(APP_PORT), CROSSREF_URL: `http://localhost:${STUB_PORT}/works` },
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
})
