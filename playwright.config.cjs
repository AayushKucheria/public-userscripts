const { defineConfig } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

// macOS 27 protects the regular Firefox app-data directory even with -profile.
// Keep automated Firefox's app data separate; each test still gets a fresh context.
// https://github.com/microsoft/playwright/issues/42768
const firefoxLaunchOptions = {};
if (process.platform === 'darwin') {
  const appData = path.join(__dirname, 'profiles', 'firefox-app-data');
  fs.mkdirSync(appData, { recursive: true });
  firefoxLaunchOptions.env = { ...process.env, CFFIXED_USER_HOME: appData };
}

module.exports = defineConfig({
  testDir: './sites',
  testMatch: '**/tests/**/*.spec.cjs',
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: 'list',
  outputDir: 'test-results',
  use: {
    viewport: { width: 1440, height: 1000 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox', launchOptions: firefoxLaunchOptions } },
  ],
});
