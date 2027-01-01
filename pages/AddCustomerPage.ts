import { Page, Locator } from '@playwright/test';
import { CustomerRecord } from '../utils/excelReader';

export interface CustomerSubmitResult {
  success: boolean;
  isDuplicate: boolean;
  statusCode?: string;
  message: string;
}

export class AddCustomerPage {
  readonly page: Page;

  // Dropdown Selectors
  readonly organizationSelect: Locator;
  readonly unitSelect: Locator;

  // Marked fields from screenshot (fetched from Excel)
  readonly nameInEnglishInput: Locator;
  readonly nameInRegionalInput: Locator;
  readonly contactNumberInput: Locator;

  // Default radio options (from screenshot: Individual & Prepaid)
  readonly categoryRadioGroup: Locator;
  readonly billingTypeRadioGroup: Locator;

  // Action Buttons
  readonly submitButton: Locator;
  readonly cancelButton: Locator;

  constructor(page: Page) {
    this.page = page;

    // Dropdowns
    this.organizationSelect = page.locator('mat-select[formcontrolname="organizationId"]');
    this.unitSelect = page.locator('mat-select[formcontrolname="unitId"]');

    // Marked text inputs
    this.nameInEnglishInput = page.locator('input[formcontrolname="customerName"]');
    this.nameInRegionalInput = page.locator('input[formcontrolname="regionalName"]');
    this.contactNumberInput = page.locator('input[formcontrolname="mobileNo"]');

    // Radio options
    this.categoryRadioGroup = page.locator('mat-radio-group[formcontrolname="categoryId"]');
    this.billingTypeRadioGroup = page.locator('mat-radio-group[formcontrolname="billingType"]');

    // Buttons
    this.submitButton = page.locator('button.btn-main:has-text("Submit"), button[type="submit"]:has-text("Submit")').first();
    this.cancelButton = page.locator('button:has-text("Cancel")');
  }

  /**
   * Helper to select an option from an Angular Material mat-select dropdown.
   */
  async selectDropdownOption(
    selectLocator: Locator,
    optionText: string,
    fieldName: string = 'Dropdown',
    maxRetries: number = 2
  ): Promise<void> {
    const current = (await selectLocator.textContent())?.trim();
    if (current && current.includes(optionText)) {
      return;
    }

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        await selectLocator.click({ force: true });
        const option = this.page.locator('.cdk-overlay-pane mat-option', { hasText: optionText }).first();
        await option.waitFor({ state: 'visible', timeout: 3500 });
        await option.click({ force: true });

        const selectedText = (await selectLocator.textContent())?.trim();
        if (selectedText && selectedText.includes(optionText)) {
          return;
        }
      } catch {
        await this.page.keyboard.press('Escape').catch(() => {});
        if (attempt === maxRetries) {
          throw new Error(`Failed to select "${optionText}" for ${fieldName}`);
        }
        await this.page.waitForTimeout(300);
      }
    }
  }

  /**
   * Sets up default values based on the screenshot:
   * - Organization: Shewale Dairy
   * - Unit: Shewale Dairy
   * - Category: Individual (value 1)
   * - Bill Type: Prepaid (value 1)
   * (Selecting Org & Unit automatically populates State, District, Taluka, Town/Village)
   */
  async setupFormDefaults(defaults: { organization?: string; unit?: string } = {}): Promise<void> {
    const org = defaults.organization || 'Shewale Dairy';
    const unit = defaults.unit || 'Shewale Dairy';

    const curOrg = (await this.organizationSelect.textContent())?.trim() || '';
    const curUnit = (await this.unitSelect.textContent())?.trim() || '';

    if (curOrg.includes(org) && curUnit.includes(unit)) {
      return;
    }

    // 1. Organization
    await this.selectDropdownOption(this.organizationSelect, org, 'Organization');

    // 2. Unit - wait for enabled
    await this.page.waitForFunction(
      () => {
        const el = document.querySelector('mat-select[formcontrolname="unitId"]');
        return el && el.getAttribute('aria-disabled') === 'false';
      },
      { timeout: 5000 }
    ).catch(() => {});

    await this.selectDropdownOption(this.unitSelect, unit, 'Unit');

    // Wait briefly for address details to auto-populate from Unit selection
    await this.page.waitForTimeout(800);
  }

  /**
   * Fills customer details according to screenshot & requirements:
   * 1. Same data for Name in English and Name in regional Language
   * 2. Contact number for Contact Number field
   */
  async fillCustomerDetails(customer: CustomerRecord): Promise<void> {
    // 1. Name in English and Name in regional language get the same input
    await this.nameInEnglishInput.fill(customer.nameInEnglish);
    await this.nameInRegionalInput.fill(customer.nameInRegional);

    // 2. Contact number from Excel
    await this.contactNumberInput.fill(customer.contactNumber);
  }

  /**
   * Clears the filled inputs so another customer can be entered if reusing the page.
   */
  async clearMarkedFields(): Promise<void> {
    await this.nameInEnglishInput.clear().catch(() => {});
    await this.nameInRegionalInput.clear().catch(() => {});
    await this.contactNumberInput.clear().catch(() => {});
  }

  /**
   * Submits the customer form and intercepts the AddCustomer API response
   * to detect success, duplicate phone numbers, or rate limiting.
   */
  async clickSubmit(maxRetries: number = 3): Promise<CustomerSubmitResult> {
    await this.submitButton.scrollIntoViewIfNeeded();
    await this.submitButton.waitFor({ state: 'visible', timeout: 5000 });

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const responsePromise = this.page.waitForResponse(
        (res) => res.url().includes('AddCustomer') && res.request().method() === 'POST',
        { timeout: 8000 }
      ).catch(() => null);

      await this.submitButton.click({ force: true });
      const response = await responsePromise;

      if (response) {
        const httpStatus = response.status();

        // 1. Rate Limit 429
        if (httpStatus === 429) {
          const waitSec = attempt * 3;
          console.warn(`    ⏳ [Rate Limit 429] Server returned 429. Cooling down ${waitSec}s (attempt ${attempt}/${maxRetries})...`);
          await this.page.waitForTimeout(waitSec * 1000);
          continue;
        }

        try {
          const rawText = await response.text();
          let json: any = {};
          try {
            json = JSON.parse(rawText);
          } catch {}

          const statusCode = String(json?.statusCode || httpStatus || '');
          const message = String(json?.statusMessage || rawText || '').trim();

          // 2. Session Expired 401
          if (httpStatus === 401 || statusCode === '401' || message.toLowerCase().includes('unauthorized')) {
            console.warn('    🔑 [Session Expired] AddCustomer API returned 401 Unauthorized.');
            return {
              success: false,
              isDuplicate: false,
              statusCode: '401',
              message: 'Session Expired (401 Unauthorized)',
            };
          }

          // 3. Success (200)
          if (statusCode === '200' || httpStatus === 200) {
            await this.page.waitForURL('**/customer-list', { timeout: 6000 }).catch(() => {});
            return {
              success: true,
              isDuplicate: false,
              statusCode,
              message: message || 'Customer Created Successfully.',
            };
          }

          // 4. Duplicate (409)
          if (statusCode === '409' || httpStatus === 409 || message.toLowerCase().includes('already exist')) {
            return {
              success: false,
              isDuplicate: true,
              statusCode,
              message: message || 'Customer Already Exists in Database.',
            };
          }

          return {
            success: false,
            isDuplicate: false,
            statusCode,
            message: message || `Server rejected with status ${statusCode}`,
          };
        } catch (err: any) {
          return {
            success: false,
            isDuplicate: false,
            message: err?.message || 'Error parsing server response',
          };
        }
      }

      // Check if URL navigated to customer-list despite missing response event
      const navigated = await this.page.waitForURL('**/customer-list', { timeout: 3000 }).then(() => true).catch(() => false);
      if (navigated) {
        return { success: true, isDuplicate: false, message: 'Submitted and navigated successfully.' };
      }
    }

    return {
      success: false,
      isDuplicate: false,
      message: 'Submission failed after retries (Timeout or rate limit).',
    };
  }
}

