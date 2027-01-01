import { test, expect } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import path from 'path';
import fs from 'fs';
import * as dotenv from 'dotenv';

dotenv.config();

const authFile = path.join(__dirname, '../.auth/user.json');

test('login and keep browser open', async ({ page }) => {
  // Never time out while the user is using the browser
  test.setTimeout(0);

  const loginPage = new LoginPage(page);

  console.log('[Login] Opening login page...');
  await loginPage.goto();

  console.log('[Login] Logging in...');
  await loginPage.login({
    username: process.env.ADMIN_USERNAME || 'SuperAdmin',
    password: process.env.ADMIN_PASSWORD || 'DairyERP@2026$#',
    financialYear: process.env.FINANCIAL_YEAR || '2026-2027',
  });

  await expect(page).toHaveURL(/.*dashboard/);

  // Save fresh session state for other automation scripts
  fs.mkdirSync(path.dirname(authFile), { recursive: true });
  await page.context().storageState({ path: authFile });
  console.log(`[Login] Session saved to ${authFile}`);

  console.log('\n===============================================================');
  console.log('  LOGIN SUCCESSFUL - Browser will remain open.');
  console.log('  Close the browser window (or press Ctrl+C here) when done.');
  console.log('===============================================================\n');

  // Keep the browser alive until the user closes the page or browser window
  if (!page.isClosed()) {
    await new Promise<void>((resolve) => {
      page.once('close', () => resolve());
      page.context().once('close', () => resolve());
    });
  }
});
