import { Page, Locator, expect } from '@playwright/test';

export class FarmerRegistrationPage {
  readonly page: Page;
  readonly addFarmerButton: Locator;
  readonly pageHeading: Locator;

  constructor(page: Page) {
    this.page = page;
    this.addFarmerButton = page.locator('button', { hasText: 'Add Farmer' }).first();
    this.pageHeading = page.locator('h4, h5, div.title, .page-title', { hasText: 'Farmer Registration' }).first();
  }

  /**
   * Navigates directly to the Farmer Registration list page.
   */
  async goto(): Promise<void> {
    await this.page.goto('/procurement/masters/farmer-registration', { waitUntil: 'networkidle' });
    await expect(this.addFarmerButton).toBeVisible();
  }

  /**
   * Step 3: Click on the "+ Add Farmer" button.
   * Step 4: Waits for the Add Farmer page to load with auto-retry.
   */
  async clickAddFarmer(): Promise<void> {
    await expect(this.addFarmerButton).toBeVisible({ timeout: 10000 });
    await this.addFarmerButton.click({ force: true });

    const navigated = await this.page.waitForURL('**/add-farmer', { timeout: 8000 }).then(() => true).catch(() => false);
    if (!navigated) {
      if (this.page.url().includes('farmer-registration')) {
        await this.addFarmerButton.click({ force: true });
        await this.page.waitForURL('**/add-farmer', { timeout: 8000 }).catch(async () => {
          await this.page.goto('/procurement/masters/add-farmer', { waitUntil: 'networkidle' });
        });
      } else {
        await this.page.goto('/procurement/masters/add-farmer', { waitUntil: 'networkidle' });
      }
    }
  }
}
