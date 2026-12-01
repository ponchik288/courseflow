import { defineConfig } from 'vitest/config'

/**
 * Два набори тестів:
 *  - unit: чисті функції (нумерація, прогрес, аналіз вмісту), працюють без бази;
 *  - api: запити до застосунку через Supertest зі справжньою базою в окремій схемі.
 */
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts'],
          exclude: ['src/**/*.api.test.ts'],
        },
      },
      {
        test: {
          name: 'api',
          include: ['src/**/*.api.test.ts'],
          globalSetup: ['./src/test/global-setup.ts'],
          setupFiles: ['./src/test/setup.ts'],
          testTimeout: 20_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
})
