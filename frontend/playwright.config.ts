import { defineConfig, devices } from '@playwright/test'

/**
 * Thin smoke, outside `make check` and the CI `check` job.
 * Sign-in uses the e2e Clerk stub. The tool call is a mocked API flip.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  reporter: 'line',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'off',
  },
  webServer: {
    command:
      'VITE_CLERK_PUBLISHABLE_KEY=pk_test_e2e vite --config vite.e2e.config.ts --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
    timeout: 60_000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
})
