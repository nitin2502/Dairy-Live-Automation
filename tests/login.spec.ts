import { test, expect } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import * as dotenv from 'dotenv';

dotenv.config();

test.describe('Login Page Tests (POM)', () => {
  let loginPage: LoginPage;

  test.beforeEach(async ({ page }) => {
    loginPage = new LoginPage(page);
    await loginPage.goto();
  });

  test('should display login page elements correctly', async () => {
    await expect(loginPage.usernameInput).toBeVisible();
    await expect(loginPage.passwordInput).toBeVisible();
    await expect(loginPage.captchaInput).toBeVisible();
    await expect(loginPage.financialYearSelect).toBeVisible();
    await expect(loginPage.captchaCanvas).toBeVisible();
    await expect(loginPage.refreshCaptchaButton).toBeVisible();
    await expect(loginPage.loginButton).toBeVisible();
  });

  test('should solve captcha via OCR and login successfully', async ({ page }) => {
    await loginPage.login({
      username: process.env.ADMIN_USERNAME || 'SuperAdmin',
      password: process.env.ADMIN_PASSWORD || 'DairyERP@2026$#',
      financialYear: process.env.FINANCIAL_YEAR || '2026-2027',
    });

    await expect(page).toHaveURL(/.*dashboard/);
  });
});
