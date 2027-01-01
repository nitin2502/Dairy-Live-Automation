import { Page, Locator, expect } from '@playwright/test';
import { LoginPage } from './LoginPage';
import path from 'path';

export class DashboardPage {
  readonly page: Page;
  readonly navbar: Locator;
  readonly profileDetails: Locator;
  readonly quickLinks: Locator;
  readonly menuButton: Locator;
  readonly procurementSidebarTab: Locator;

  constructor(page: Page) {
    this.page = page;
    this.navbar = page.locator('nav.navbar');
    this.profileDetails = page.locator('.profile-details');
    this.quickLinks = page.locator('.quick-links-list');
    this.menuButton = page.locator('button, a', { hasText: 'Menu' }).first();
    this.procurementSidebarTab = page.locator('#v-pills-tab a#tab1, #v-pills-tab a:has(img[src*="procurement.svg"])').first();
  }

  /**
   * Navigates directly to the dashboard page.
   * Automatically re-authenticates if session has expired (redirected to /login).
   */
  async goto(): Promise<void> {
    await this.page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    await this.page.waitForTimeout(1000);

    // Self-healing: if session expired and redirected to login, re-authenticate immediately
    if (this.page.url().includes('login')) {
      console.warn('🔑 [Session Expired] Redirected to login page. Performing automatic re-login...');
      const loginPage = new LoginPage(this.page);
      await loginPage.login({
        username: process.env.ADMIN_USERNAME || 'SuperAdmin',
        password: process.env.ADMIN_PASSWORD || 'DairyERP@2026$#',
        financialYear: process.env.FINANCIAL_YEAR || '2026-2027',
      });

      const authFile = path.join(__dirname, '../.auth/user.json');
      await this.page.context().storageState({ path: authFile });
      console.log('✓ [Session Restored] Re-authenticated and refreshed storage state.');
      await this.page.waitForURL('**/dashboard', { timeout: 10000 });
    }

    await this.verifyLoaded();
  }

  /**
   * Verifies that the dashboard has loaded and the user is authenticated.
   */
  async verifyLoaded(): Promise<void> {
    if (this.page.url().includes('login')) {
      await this.goto();
      return;
    }
    await expect(this.page).toHaveURL(/.*dashboard/);
    await this.navbar.waitFor({ state: 'visible', timeout: 10000 });
  }

  /**
   * Gets the displayed profile/organization text.
   */
  async getProfileText(): Promise<string> {
    return (await this.profileDetails.textContent())?.trim() || '';
  }

  /**
   * Step 1: Click on Procurement in the sidebar (cart icon: a#tab1).
   */
  async clickProcurement(): Promise<void> {
    await this.procurementSidebarTab.waitFor({ state: 'visible', timeout: 10000 });
    await this.procurementSidebarTab.click();
    await this.page.waitForTimeout(600);
  }

  /**
   * Step 2: Click on Master accordion in Procurement panel and select Farmer Registration.
   */
  async clickFarmerRegistration(): Promise<void> {
    // 1. Expand Master accordion in the Procurement drawer
    const masterAccordionBtn = this.page.locator('button[data-bs-target="#accordion-tab10"]');
    await masterAccordionBtn.waitFor({ state: 'visible', timeout: 8000 });
    
    const isCollapsed = await masterAccordionBtn.evaluate((el) => el.classList.contains('collapsed'));
    if (isCollapsed) {
      await masterAccordionBtn.click();
      await this.page.waitForTimeout(500);
    }

    // 2. Click on Farmer Registration link
    const farmerRegLink = this.page.locator('a[href*="farmer-registration"], a#Farmer\\ Registration').first();
    await farmerRegLink.waitFor({ state: 'visible', timeout: 5000 });
    await farmerRegLink.click();
    await this.page.waitForURL('**/farmer-registration', { timeout: 10000 });
  }

  /**
   * Combined flow: Navigate from Dashboard -> Procurement -> Master -> Farmer Registration
   */
  async navigateToFarmerRegistration(): Promise<void> {
    await this.clickProcurement();
    await this.clickFarmerRegistration();
  }

  /**
   * Click on Master accordion in Procurement panel and select Customer Register.
   */
  async clickCustomerRegister(): Promise<void> {
    // 1. Expand Master accordion in the Procurement drawer
    const masterAccordionBtn = this.page.locator('button[data-bs-target="#accordion-tab10"]');
    await masterAccordionBtn.waitFor({ state: 'visible', timeout: 8000 });

    const isCollapsed = await masterAccordionBtn.evaluate((el) => el.classList.contains('collapsed'));
    if (isCollapsed) {
      await masterAccordionBtn.click();
      await this.page.waitForTimeout(500);
    }

    // 2. Click on Customer Register link
    const customerRegLink = this.page.locator('a[href*="customer-list"], a#Customer\\ Register').first();
    await customerRegLink.waitFor({ state: 'visible', timeout: 5000 });
    await customerRegLink.click();
    await this.page.waitForURL('**/customer-list', { timeout: 10000 });
  }

  /**
   * Combined flow: Navigate from Dashboard -> Procurement -> Master -> Customer Register
   */
  async navigateToCustomerRegister(): Promise<void> {
    await this.clickProcurement();
    await this.clickCustomerRegister();
  }

  /**
   * Click on Milk Procurement accordion in Procurement panel and select Farmer Milk Collection.
   */
  async clickFarmerMilkCollection(): Promise<void> {
    // 1. Expand Milk Procurement accordion in the Procurement drawer (same pattern as Master #accordion-tab10)
    const milkProcurementBtn = this.page.locator('button[data-bs-target="#accordion-tab14"]');
    await milkProcurementBtn.waitFor({ state: 'visible', timeout: 8000 });

    const isCollapsed = await milkProcurementBtn.evaluate((el) => el.classList.contains('collapsed'));
    if (isCollapsed) {
      await milkProcurementBtn.click();
      await this.page.waitForTimeout(500);
    }

    // 2. Click on Farmer Milk Collection link
    const farmerMilkCollectionLink = this.page
      .locator('a[href*="farmer-milk-collection"], a#Farmer\\ Milk\\ Collection, a:has-text("Farmer Milk Collection")')
      .first();
    await farmerMilkCollectionLink.waitFor({ state: 'visible', timeout: 5000 });
    await farmerMilkCollectionLink.click();
    await this.page.waitForURL('**/farmer-milk-collection', { timeout: 10000 });
  }

  /**
   * Combined flow: Navigate from Dashboard -> Procurement -> Milk Procurement -> Farmer Milk Collection
   */
  async navigateToFarmerMilkCollection(): Promise<void> {
    await this.clickProcurement();
    await this.clickFarmerMilkCollection();
  }
}
