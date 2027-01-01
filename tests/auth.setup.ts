import { test as setup, expect } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import path from 'path';
import fs from 'fs';
import * as dotenv from 'dotenv';

dotenv.config();

export const authFile = path.join(__dirname, '../.auth/user.json');

setup('authenticate and save storage state', async ({ page }) => {
  let needsLogin = true;

  // Check if valid auth state already exists and is not expired
  if (fs.existsSync(authFile)) {
    try {
      const content = fs.readFileSync(authFile, 'utf-8');
      if (content.includes('dairyUserLoggedInData')) {
        console.log('[Auth Setup] Checking existing session validity on server...');
        await page.goto('/dashboard', { waitUntil: 'domcontentloaded', timeout: 15000 });
        await page.waitForTimeout(1500);

        if (!page.url().includes('login')) {
          console.log(`[Auth Setup] Existing authentication state from ${authFile} is active & valid!`);
          needsLogin = false;
        } else {
          console.warn('[Auth Setup] Existing session has EXPIRED (redirected to /login). Re-authenticating...');
        }
      }
    } catch {
      needsLogin = true;
    }
  }

  if (needsLogin) {
    console.log('[Auth Setup] Logging in to generate fresh authentication state...');
    const loginPage = new LoginPage(page);

    await loginPage.goto();
    await loginPage.login({
      username: process.env.ADMIN_USERNAME || 'SuperAdmin',
      password: process.env.ADMIN_PASSWORD || 'DairyERP@2026$#',
      financialYear: process.env.FINANCIAL_YEAR || '2026-2027',
    });

    await expect(page).toHaveURL(/.*dashboard/);

    // Ensure .auth directory exists
    fs.mkdirSync(path.dirname(authFile), { recursive: true });

    // Save fresh storage state including cookies and localStorage tokens
    await page.context().storageState({ path: authFile });
    console.log(`[Auth Setup] Fresh authentication state successfully saved to ${authFile}`);
  }
});
