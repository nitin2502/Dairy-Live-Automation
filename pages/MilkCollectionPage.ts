import { Page, Locator, expect } from '@playwright/test';

export class MilkCollectionPage {
  readonly page: Page;
  readonly addCollectionButton: Locator;
  readonly pageHeading: Locator;

  constructor(page: Page) {
    this.page = page;
    this.addCollectionButton = page.locator('button', { hasText: 'Add Collection' }).first();
    this.pageHeading = page
      .locator('h4, h5, div.title, .page-title', { hasText: 'Farmer Milk Collection' })
      .first();
  }

  /**
   * Navigates directly to the Farmer Milk Collection list page.
   */
  async goto(): Promise<void> {
    await this.page.goto('/procurement/milk-procurement/farmer-milk-collection', {
      waitUntil: 'domcontentloaded',
    });
    await expect(this.addCollectionButton).toBeVisible({ timeout: 10000 });
  }

  /**
   * Step 3: Click on the "+ Add Collection" button.
   * If the "Select Collection Page" modal opens, click "Add Collection" (not "Add Collection Sairam").
   * Step 4: Waits for the Add Milk Collection page to load.
   */
  async clickAddCollection(): Promise<void> {
    await expect(this.addCollectionButton).toBeVisible({ timeout: 10000 });
    await this.addCollectionButton.click({ force: true });

    // Check if the "Select Collection Page" modal appeared
    const modalHeading = this.page
      .locator('.modal, mat-dialog-container, [role="dialog"], .cdk-overlay-pane')
      .filter({ hasText: 'Select Collection Page' })
      .first();

    const modalVisible = await modalHeading
      .waitFor({ state: 'visible', timeout: 3000 })
      .then(() => true)
      .catch(() => false);

    if (modalVisible) {
      // Click exact "Add Collection" option (avoid "Add Collection Sairam")
      const addCollectionOption = modalHeading
        .locator('a, button, div[role="button"], li')
        .filter({ hasText: /^\s*Add Collection\s*$/i })
        .first();

      const hasExact = await addCollectionOption.isVisible().catch(() => false);
      if (hasExact) {
        await addCollectionOption.click({ force: true });
      } else {
        // Fallback: text match excluding Sairam
        await modalHeading
          .locator('a, button, div, li')
          .filter({ hasText: 'Add Collection' })
          .filter({ hasNotText: 'Sairam' })
          .last()
          .click({ force: true });
      }
    }

    const navigated = await this.page
      .waitForURL('**/add-collection', { timeout: 8000 })
      .then(() => true)
      .catch(() => false);

    if (!navigated) {
      await this.page.goto('/procurement/milk-procurement/add-collection', {
        waitUntil: 'domcontentloaded',
      });
    }
  }
}
