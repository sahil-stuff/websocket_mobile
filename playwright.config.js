const fs = require('fs');
const { defineConfig, devices } = require('@playwright/test');

const chromeExecutable =
  process.env.PLAYWRIGHT_CHROME_PATH ||
  (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);

module.exports = defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:8082',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(chromeExecutable ? { launchOptions: { executablePath: chromeExecutable } } : {}),
      },
    },
  ],
});
