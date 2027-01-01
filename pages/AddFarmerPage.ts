import { Page, Locator, expect } from '@playwright/test';
import { FarmerRecord } from '../utils/excelReader';

export interface FormDefaults {
  organization?: string;
  unit?: string;
  ratecardGroup?: string;
  route?: string;
}

export interface SubmitResult {
  success: boolean;
  isDuplicate: boolean;
  statusCode?: string;
  message: string;
}

export class AddFarmerPage {
  readonly page: Page;

  // Dropdown Selectors
  readonly organizationSelect: Locator;
  readonly unitSelect: Locator;
  readonly ratecardGroupSelect: Locator;
  readonly routeSelect: Locator;

  // Marked form fields (from screenshot)
  readonly nameInEnglishInput: Locator;
  readonly nameInRegionalInput: Locator;
  readonly contactNumberInput: Locator;

  // Procurement table account code inputs
  readonly cowRow: Locator;
  readonly cowCheckbox: Locator;
  readonly cowAccountCodeInput: Locator;
  readonly buffaloRow: Locator;
  readonly buffaloCheckbox: Locator;
  readonly buffaloAccountCodeInput: Locator;

  // Action Buttons
  readonly submitButton: Locator;
  readonly cancelButton: Locator;
  readonly backButton: Locator;

  constructor(page: Page) {
    this.page = page;

    // Dropdowns
    this.organizationSelect = page.locator('mat-select[formcontrolname="organizationId"]');
    this.unitSelect = page.locator('mat-select[formcontrolname="unitId"]');
    this.ratecardGroupSelect = page.locator('mat-select[formcontrolname="customerGroupId"]');
    this.routeSelect = page.locator('mat-select[formcontrolname="routeId"]');

    // Marked text inputs
    this.nameInEnglishInput = page.locator('input[formcontrolname="customerName"]');
    this.nameInRegionalInput = page.locator('input[formcontrolname="regionalName"]');
    this.contactNumberInput = page.locator('input[formcontrolname="mobileNo"]');

    // Procurement milk types table inputs & checkboxes
    this.cowRow = page.locator('table tbody tr', { hasText: /cow/i }).first();
    this.cowCheckbox = this.cowRow.locator('input[type="checkbox"]').first();
    this.cowAccountCodeInput = this.cowRow.locator('input:not([type="checkbox"])').first();

    this.buffaloRow = page.locator('table tbody tr', { hasText: /buffalo|buffalow/i }).first();
    this.buffaloCheckbox = this.buffaloRow.locator('input[type="checkbox"]').first();
    this.buffaloAccountCodeInput = this.buffaloRow.locator('input:not([type="checkbox"])').first();

    // Buttons
    this.submitButton = page.locator('button.btn-main:has-text("Submit"), button[type="submit"]:has-text("Submit")').first();
    this.cancelButton = page.locator('button:has-text("Cancel")');
    this.backButton = page.locator('button:has-text("Back")');
  }

  /**
   * Helper to select an option from an Angular Material mat-select quickly and reliably.
   */
  async selectDropdownOption(
    selectLocator: Locator,
    optionText: string,
    fieldName: string = 'Dropdown',
    maxRetries: number = 2
  ): Promise<void> {
    // Check if option is already selected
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

        // Quick check if applied
        const selectedText = (await selectLocator.textContent())?.trim();
        if (selectedText && selectedText.includes(optionText)) {
          return;
        }
      } catch (err: any) {
        await this.page.keyboard.press('Escape').catch(() => {});
        if (attempt === maxRetries) {
          throw new Error(`Failed to select "${optionText}" for ${fieldName}`);
        }
        await this.page.waitForTimeout(300);
      }
    }
  }

  /**
   * High-speed setup of defaults. Skips re-selection if already selected.
   */
  async setupFormDefaults(defaults: FormDefaults = {}): Promise<void> {
    const org = defaults.organization || 'Shewale Dairy';
    const unit = defaults.unit || 'Shewale Dairy';
    const ratecardGroup = defaults.ratecardGroup || 'Default farmers';
    const route = defaults.route || 'Uruli Devachi (1)';

    // Quick check if already selected (instant 0s return)
    const curOrg = (await this.organizationSelect.textContent())?.trim() || '';
    const curUnit = (await this.unitSelect.textContent())?.trim() || '';
    const curGroup = (await this.ratecardGroupSelect.textContent())?.trim() || '';
    const curRoute = (await this.routeSelect.textContent())?.trim() || '';

    if (
      curOrg.includes(org) &&
      curUnit.includes(unit) &&
      curGroup.includes(ratecardGroup) &&
      curRoute.includes(route)
    ) {
      await this.ensureAnimalCheckboxes();
      return;
    }

    // 1. Organization Name
    await this.selectDropdownOption(this.organizationSelect, org, 'Organization');

    // 2. Unit Name - Wait for enabled state directly (no artificial sleep)
    await this.page.waitForFunction(
      () => {
        const el = document.querySelector('mat-select[formcontrolname="unitId"]');
        return el && el.getAttribute('aria-disabled') === 'false';
      },
      { timeout: 5000 }
    ).catch(() => {});

    await this.selectDropdownOption(this.unitSelect, unit, 'Unit');

    // 3. Purchase Ratecard Group
    await this.selectDropdownOption(this.ratecardGroupSelect, ratecardGroup, 'Ratecard Group');

    // 4. Route Name
    await this.selectDropdownOption(this.routeSelect, route, 'Route');

    // Wait for milk table
    await this.cowRow.waitFor({ state: 'visible', timeout: 5000 }).catch(async () => {
      await this.routeSelect.click({ force: true });
      const opt = this.page.locator('.cdk-overlay-pane mat-option', { hasText: route }).first();
      await opt.waitFor({ state: 'visible', timeout: 3000 });
      await opt.click({ force: true });
    });

    await this.ensureAnimalCheckboxes();
  }

  /**
   * Ensures that both Cow and Buffalo checkboxes are checked and their account code fields are enabled.
   * Strictly targets the native input[type="checkbox"] with idempotent .check({ force: true }) to prevent accidental unchecking.
   */
  async ensureAnimalCheckboxes(): Promise<void> {
    // Wait for both table rows to appear
    await this.cowRow.waitFor({ state: 'attached', timeout: 6000 }).catch(() => {});
    await this.buffaloRow.waitFor({ state: 'attached', timeout: 6000 }).catch(() => {});

    // Ensure Cow is checked
    const isCowChecked = await this.cowCheckbox.isChecked().catch(() => false);
    if (!isCowChecked) {
      await this.cowCheckbox.check({ force: true }).catch(async () => {
        await this.cowRow.locator('mat-checkbox').click({ force: true }).catch(() => {});
      });
      // Double check state
      if (!(await this.cowCheckbox.isChecked().catch(() => false))) {
        await this.cowRow.locator('mat-checkbox').click({ force: true }).catch(() => {});
      }
    }

    // Ensure Buffalo is checked
    const isBuffaloChecked = await this.buffaloCheckbox.isChecked().catch(() => false);
    if (!isBuffaloChecked) {
      await this.buffaloCheckbox.check({ force: true }).catch(async () => {
        await this.buffaloRow.locator('mat-checkbox').click({ force: true }).catch(() => {});
      });
      // Double check state
      if (!(await this.buffaloCheckbox.isChecked().catch(() => false))) {
        await this.buffaloRow.locator('mat-checkbox').click({ force: true }).catch(() => {});
      }
    }

    // Wait for both Account Code input fields to be enabled
    await this.page.waitForFunction(() => {
      const inputs = Array.from(document.querySelectorAll('table tbody tr input:not([type="checkbox"])')) as HTMLInputElement[];
      return inputs.length >= 2 && inputs.every(inp => !inp.disabled);
    }, { timeout: 3000 }).catch(() => {});
  }

  /**
   * Fills all farmer fields according to requirements:
   * 1. Same input from Excel for "Name in English" and "Name in regional Language"
   * 2. Same account code for Cow and Buffalo for the same user
   * 3. Contact number for "Contact Number" field
   */
  async fillFarmerDetails(farmer: FarmerRecord): Promise<void> {
    // Ensure both Cow and Buffalo options are active
    await this.ensureAnimalCheckboxes();

    // 1. Take same input from Excel for Name in English and Name in regional Language
    await this.nameInEnglishInput.fill(farmer.nameInEnglish);
    await this.nameInRegionalInput.fill(farmer.nameInRegional);

    // 3. Contact number for Contact Number field
    await this.contactNumberInput.fill(farmer.contactNumber);

    // 2. Use same account code for cow and buffalo for the same user
    await this.cowAccountCodeInput.fill(farmer.accountCode);
    await this.buffaloAccountCodeInput.fill(farmer.accountCode);
  }

  /**
   * Clears the filled inputs so another farmer can be entered if reusing the page.
   */
  async clearMarkedFields(): Promise<void> {
    await this.nameInEnglishInput.clear().catch(() => {});
    await this.nameInRegionalInput.clear().catch(() => {});
    await this.contactNumberInput.clear().catch(() => {});
    await this.cowAccountCodeInput.clear().catch(() => {});
    await this.buffaloAccountCodeInput.clear().catch(() => {});
  }

  /**
   * Scrolls to and clicks the Submit button.
   * Listens for the AddCustomer API response to accurately detect success, duplicate rejection,
   * or HTTP 429 Too Many Requests (with automatic exponential backoff retry).
   */
  async clickSubmit(maxRetries: number = 3): Promise<SubmitResult> {
    await this.submitButton.scrollIntoViewIfNeeded();
    await this.submitButton.waitFor({ state: 'visible', timeout: 5000 });

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      // Setup listener for the AddCustomer POST request
      const responsePromise = this.page.waitForResponse(
        (res) => res.url().includes('AddCustomer') && res.request().method() === 'POST',
        { timeout: 8000 }
      ).catch(() => null);

      await this.submitButton.click({ force: true });
      const response = await responsePromise;

      if (response) {
        const httpStatus = response.status();

        // 1. Detect HTTP 429 Too Many Requests
        if (httpStatus === 429) {
          const waitSec = attempt * 3; // 3s, 6s, 9s cooldown
          console.warn(`    ⏳ [Rate Limit 429] Server returned 429 Too Many Requests. Cooling down for ${waitSec}s before retrying submission (attempt ${attempt}/${maxRetries})...`);
          await this.page.waitForTimeout(waitSec * 1000);
          continue; // retry clickSubmit
        }

        try {
          const rawText = await response.text();
          let json: any = {};
          try {
            json = JSON.parse(rawText);
          } catch {
            // plain text or HTML
          }

          const statusCode = String(json?.statusCode || httpStatus || '');
          const message = String(json?.statusMessage || rawText || '').trim();

          // Check if body message mentions 429 or rate limit
          if (statusCode === '429' || message.toLowerCase().includes('too many request')) {
            const waitSec = attempt * 3;
            console.warn(`    ⏳ [Rate Limit 429] Body indicated 429 Too Many Requests. Cooling down for ${waitSec}s before retry (attempt ${attempt}/${maxRetries})...`);
            await this.page.waitForTimeout(waitSec * 1000);
            continue;
          }

          // Check for 401 Unauthorized / session expired
          if (httpStatus === 401 || statusCode === '401' || message.toLowerCase().includes('unauthorized')) {
            console.warn('    🔑 [Session Expired] AddCustomer API returned 401 Unauthorized.');
            return {
              success: false,
              isDuplicate: false,
              statusCode: '401',
              message: 'Session Expired (401 Unauthorized)',
            };
          }

          if (statusCode === '200' || httpStatus === 200) {
            // Successfully saved! Wait briefly for router navigation to farmer-registration
            await this.page.waitForURL('**/farmer-registration', { timeout: 6000 }).catch(() => {});
            return {
              success: true,
              isDuplicate: false,
              statusCode,
              message: message || 'Customer Created Successfully.',
            };
          } else if (
            statusCode === '409' ||
            httpStatus === 409 ||
            message.toLowerCase().includes('already exist')
          ) {
            // Duplicate farmer (Mobile Number or Account Code already registered)
            return {
              success: false,
              isDuplicate: true,
              statusCode,
              message: message || 'Customer Already Exists in Database.',
            };
          } else {
            return {
              success: false,
              isDuplicate: false,
              statusCode,
              message: message || `Server rejected with status ${statusCode}`,
            };
          }
        } catch (err: any) {
          return {
            success: false,
            isDuplicate: false,
            message: err?.message || 'Error parsing server response',
          };
        }
      }

      // Check if page navigated to farmer-registration despite missing response event
      const navigated = await this.page.waitForURL('**/farmer-registration', { timeout: 3000 }).then(() => true).catch(() => false);
      if (navigated) {
        return { success: true, isDuplicate: false, message: 'Submitted and navigated successfully.' };
      }
    }

    return {
      success: false,
      isDuplicate: false,
      message: 'Submission failed after retries (Server rate limit 429 or timeout).',
    };
  }

  /**
   * Clicks the Back button to return to the list.
   */
  async clickBack(): Promise<void> {
    await this.backButton.click();
    await this.page.waitForURL('**/farmer-registration', { timeout: 10000 });
  }
}
