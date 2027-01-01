
import { defineConfig } from '@playwright/test';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config();

const authFile = path.join(__dirname, '.auth/user.json');

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  timeout: 0,

  reporter: [['list'], ['html', { open: 'never' }]],

  use: {
    baseURL: process.env.BASE_URL || 'https://hitechdairy.in',

    // Use actual maximized browser window
    viewport: null,

    headless: false,

    launchOptions: {
      args: ['--start-maximized'],
    },

    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [
    {
      name: 'setup',
      testMatch: /.*\.setup\.ts/,
    },
    {
      name: 'login',
      testMatch: /.*login\.spec\.ts/,
    },
    {
      name: 'login-open',
      testMatch: /.*loginKeepOpen\.spec\.ts/,
    },
    {
      name: 'farmer-registration',
      dependencies: ['setup'],
      testMatch: /.*farmerRegistration\.spec\.ts/,

      use: {
        storageState: authFile,
      },
    },
    {
      name: 'customer-registration',
      dependencies: ['setup'],
      testMatch: /.*customerRegistration\.spec\.ts/,

      use: {
        storageState: authFile,
      },
    },
    {
      name: 'milk-collection',
      dependencies: ['setup'],
      testMatch: /.*milkCollection\.spec\.ts/,

      use: {
        storageState: authFile,
      },
    },
  ],
});
