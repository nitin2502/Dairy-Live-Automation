import { Page, Locator, expect } from '@playwright/test';
import { CaptchaSolver } from '../utils/captchaSolver';

export interface LoginCredentials {
  username?: string;
  password?: string;
  financialYear?: string;
}

export class LoginPage {
  readonly page: Page;
  readonly usernameInput: Locator;
  readonly passwordInput: Locator;
  readonly captchaInput: Locator;
  readonly financialYearSelect: Locator;
  readonly refreshCaptchaButton: Locator;
  readonly captchaCanvas: Locator;
  readonly loginButton: Locator;
  readonly snackBar: Locator;

  constructor(page: Page) {
    this.page = page;
    this.usernameInput = page.locator('input[formcontrolname="username"]');
    this.passwordInput = page.locator('input[formcontrolname="password"]');
    this.captchaInput = page.locator('input[formcontrolname="recaptchaReactive"]');
    this.financialYearSelect = page.locator('mat-select[formcontrolname="fYearId"]');
    this.refreshCaptchaButton = page.locator('button:has-text("autorenew")');
    this.captchaCanvas = page.locator('canvas#captcha1, #captcha canvas');
    this.loginButton = page.locator('button[type="submit"]:has-text("Login")');
    this.snackBar = page.locator('.mat-mdc-snack-bar-container, .snack-danger, .snack-success');
  }

  /**
   * Navigates to the login page.
   */
  async goto(path: string = '/login'): Promise<void> {
    await this.page.goto(path, { waitUntil: 'networkidle' });
    await expect(this.loginButton).toBeVisible();
  }

  /**
   * Selects financial year from the Angular Material dropdown if specified.
   */
  async selectFinancialYear(year: string): Promise<void> {
    await this.financialYearSelect.click();
    const option = this.page.locator('mat-option', { hasText: year });
    await option.waitFor({ state: 'visible' });
    await option.click();
  }

  /**
   * Enters the username.
   */
  async enterUsername(username: string): Promise<void> {
    await this.usernameInput.fill(username);
  }

  /**
   * Enters the password.
   */
  async enterPassword(password: string): Promise<void> {
    await this.passwordInput.fill(password);
  }

  /**
   * Solves the canvas captcha using OCR.
   */
  async solveCaptcha(): Promise<string> {
    return await CaptchaSolver.solveFromCanvas(this.page);
  }

  /**
   * Enters the captcha code.
   */
  async enterCaptcha(code: string): Promise<void> {
    await this.captchaInput.fill(code);
  }

  /**
   * Refreshes the captcha by clicking the autorenew button.
   */
  async refreshCaptcha(): Promise<void> {
    await this.refreshCaptchaButton.click();
    // Wait briefly for canvas redraw
    await this.page.waitForTimeout(500);
  }

  /**
   * Solves and fills the captcha, with automatic retries if OCR does not return 6 digits.
   */
  async solveAndEnterCaptcha(maxAttempts: number = 3): Promise<string> {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const code = await this.solveCaptcha();
      if (code && code.length === 6) {
        await this.enterCaptcha(code);
        return code;
      }
      console.warn(`[OCR Captcha] Attempt ${attempt}: read '${code}' (expected 6 digits). Refreshing...`);
      if (attempt < maxAttempts) {
        await this.refreshCaptcha();
      }
    }
    // Fallback: use last read code if attempts exhausted
    const fallback = await this.solveCaptcha();
    await this.enterCaptcha(fallback);
    return fallback;
  }

  /**
   * Clicks the login submit button.
   */
  async clickLogin(): Promise<void> {
    await this.loginButton.click();
  }

  /**
   * High-level reusable login flow.
   * Fills username, password, financial year (optional), solves captcha via OCR, and submits.
   */
  async login(credentials?: LoginCredentials): Promise<void> {
    const username = credentials?.username || process.env.ADMIN_USERNAME || 'SuperAdmin';
    const password = credentials?.password || process.env.ADMIN_PASSWORD || 'DairyERP@2026$#';
    const financialYear = credentials?.financialYear || process.env.FINANCIAL_YEAR;

    if (financialYear) {
      const currentYear = await this.financialYearSelect.innerText();
      if (!currentYear.includes(financialYear)) {
        await this.selectFinancialYear(financialYear);
      }
    }

    await this.enterUsername(username);
    await this.enterPassword(password);
    await this.solveAndEnterCaptcha();

    // Click login and wait for login API response & navigation
    await Promise.all([
      this.page.waitForResponse(
        (res) => res.url().includes('Login/UserLogin') && res.status() === 200,
        { timeout: 15000 }
      ).catch(() => null),
      this.clickLogin(),
    ]);

    // Ensure we reached the dashboard
    await this.page.waitForURL('**/dashboard', { timeout: 15000 });
  }

  /**
   * Helper to verify if user is on the login page.
   */
  async isLoaded(): Promise<boolean> {
    return await this.loginButton.isVisible();
  }
}
