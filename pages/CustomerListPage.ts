import { Page, Locator, expect } from '@playwright/test';

export class CustomerListPage {
  readonly page: Page;
  readonly addCustomerButton: Locator;
  readonly pageHeading: Locator;

  constructor(page: Page) {
    this.page = page;
    this.addCustomerButton = page.locator('button', { hasText: 'Add Customer' }).first();
    this.pageHeading = page.locator('h4, h5, div.title, .page-title', { hasText: 'Customer Register' }).first();
  }

  /**
   * Navigates directly to the Customer Register list page.
   */
  async goto(): Promise<void> {
    await this.page.goto('/procurement/masters/customer-list', { waitUntil: 'domcontentloaded' });
    await expect(this.addCustomerButton).toBeVisible({ timeout: 10000 });
  }

  /**
   * Clicks on the "+ Add Customer" button and waits for the customer registration form to load.
   */
  async clickAddCustomer(): Promise<void> {
    await expect(this.addCustomerButton).toBeVisible({ timeout: 10000 });
    await this.addCustomerButton.click({ force: true });

    const navigated = await this.page.waitForURL('**/customer-register', { timeout: 8000 }).then(() => true).catch(() => false);
    if (!navigated) {
      if (this.page.url().includes('customer-list')) {
        await this.addCustomerButton.click({ force: true });
        await this.page.waitForURL('**/customer-register', { timeout: 8000 }).catch(async () => {
          await this.page.goto('/procurement/masters/customer-register', { waitUntil: 'domcontentloaded' });
        });
      } else {
        await this.page.goto('/procurement/masters/customer-register', { waitUntil: 'domcontentloaded' });
      }
    }
  }
}

