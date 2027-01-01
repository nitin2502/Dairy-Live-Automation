import { Page, Locator } from '@playwright/test';
import { MilkCollectionRecord } from '../utils/excelReader';

export interface MilkCollectionDefaults {
  organization?: string;
  unit?: string;
  date?: string;
  shift?: string;
  milkType?: string;
  warehouse?: string;
}

export interface MilkCollectionSubmitResult {
  success: boolean;
  isDuplicate: boolean;
  statusCode?: string;
  message: string;
}

export interface MilkCollectionComputedValues {
  farmerName: string;
  rate: string;
  amount: string;
}

/**
 * Page Object for: /procurement/milk-procurement/add-collection
 *
 * NOTE: Locators use label / Angular Material structure fallbacks because this page object
 * was scaffolded from screenshots. If any control uses a different DOM structure or
 * formcontrolname on the live page, update its locator in the constructor below.
 */
export class AddMilkCollectionPage {
  readonly page: Page;

  // Dropdown Selectors (Left Column)
  readonly organizationSelect: Locator;
  readonly unitSelect: Locator;
  readonly shiftSelect: Locator;
  readonly milkTypeSelect: Locator;
  readonly warehouseSelect: Locator;

  // Date & Account Lookup (Left Column)
  readonly dateInput: Locator;
  readonly accountNoInput: Locator;
  readonly accountSearchButton: Locator;

  // Read-only Farmer Info (Left Column, populated after account lookup)
  readonly farmerNameBox: Locator;
  readonly routeText: Locator;
  readonly rateCardNameText: Locator;
  readonly customerGroupText: Locator;

  // Milk Entry Inputs (Middle Column)
  readonly qtyInput: Locator;
  readonly fatInput: Locator;
  readonly clrInput: Locator;
  readonly snfInput: Locator;

  // Calculated Read-only Outputs (Middle Column)
  readonly rateOutput: Locator;
  readonly amountOutput: Locator;

  // Action Buttons
  readonly clearButton: Locator;
  readonly submitButton: Locator;

  // Feedback & Table (Right Column)
  readonly snackBar: Locator;
  readonly currentCollectionRows: Locator;

  constructor(page: Page) {
    this.page = page;

    // Exact verified formcontrolname selectors from hitechdairy.in/procurement/milk-procurement/add-collection
    this.organizationSelect = page.locator('mat-select[formcontrolname="organizationId"]');
    this.unitSelect = page.locator('mat-select[formcontrolname="unitId"]');
    this.shiftSelect = page.locator('mat-select[formcontrolname="shiftId"]');
    this.milkTypeSelect = page.locator('mat-select[formcontrolname="accountTypeId"]');
    this.warehouseSelect = page
      .locator(
        'mat-select[formcontrolname*="warehouse" i], mat-form-field:has(mat-label:text-matches("Warehouse", "i")) mat-select'
      )
      .first();

    // Date picker & Account lookup (scope search button to Account No. field first)
    this.dateInput = page.locator('input[formcontrolname="transactionDate"]');
    this.accountNoInput = page.locator('input[formcontrolname="AccountNo"]').first();
    this.accountSearchButton = page
      .locator(
        'mat-form-field:has(input[formcontrolname="AccountNo"]) button, input[formcontrolname="AccountNo"] ~ button'
      )
      .first();

    // Read-only farmer metadata shown after account lookup
    this.farmerNameBox = page
      .locator('div.row:has-text("Farmer Name") div, tr:has-text("Farmer Name") td')
      .last();
    this.routeText = page.locator('div.row:has-text("Route"), tr:has-text("Route")').first();
    this.rateCardNameText = page
      .locator('div.row:has-text("Rate Card Name"), tr:has-text("Rate Card Name")')
      .first();
    this.customerGroupText = page
      .locator('div.row:has-text("Customer Group"), tr:has-text("Customer Group")')
      .first();

    // Middle column numeric entry inputs (Qty, FAT, CLR, SNF)
    this.qtyInput = page.locator('input[formcontrolname="quantity"]');
    this.fatInput = page.locator('input[formcontrolname="fat"]');
    this.clrInput = page.locator('input[formcontrolname="degree"]');
    this.snfInput = page.locator('input[formcontrolname="snf"]');

    // Calculated outputs (Rate & Amount)
    this.rateOutput = page
      .locator(
        'input[formcontrolname*="rate" i], div.row:has-text("Rate") input, div.row:has-text("Rate ₹")'
      )
      .first();
    this.amountOutput = page
      .locator(
        'input[formcontrolname*="amount" i], div.row:has-text("Amount") input, div.row:has-text("Amount ₹")'
      )
      .first();

    // Action buttons
    this.clearButton = page.locator('button:has-text("Clear")').first();
    this.submitButton = page
      .locator('button.btn-main:has-text("Submit"), button[type="submit"]:has-text("Submit"), button:has-text("Submit")')
      .first();

    // Toast feedback & Current Collection table rows
    this.snackBar = page.locator('.mat-mdc-snack-bar-container, .snack-danger, .snack-success');
    this.currentCollectionRows = page.locator('table tbody tr');
  }

  /**
   * Automatically clicks "OK" / "Yes" / "Confirm" on any in-page popup dialog (SweetAlert, Material, Bootstrap).
   * Scoped to actual dialog containers so it never clicks dropdown/datepicker controls.
   */
  async dismissAnyPopupOk(): Promise<boolean> {
    if (this.page.isClosed()) {
      return false;
    }

    const dialogContainer = this.page
      .locator('mat-dialog-container, .swal2-popup, .modal.show, [role="dialog"]')
      .first();

    const dialogVisible = await dialogContainer.isVisible().catch(() => false);
    if (!dialogVisible) {
      return false;
    }

    const dialogText = ((await dialogContainer.textContent().catch(() => '')) || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);

    const okBtn = dialogContainer
      .locator('button.swal2-confirm, button')
      .filter({ hasText: /^\s*(OK|Ok|Yes|Confirm|Continue|Accept|Got it)\s*$/ })
      .first();

    const isVisible = await okBtn.isVisible().catch(() => false);
    if (isVisible) {
      const label = (await okBtn.textContent().catch(() => ''))?.trim() || 'OK';
      console.log(`  ℹ️ [Popup] Clicking "${label}" on popup dialog${dialogText ? `: "${dialogText}"` : ''}`);
      await okBtn.click({ force: true, timeout: 5000 }).catch(() => {});
      await this.page.waitForTimeout(300);
      return true;
    }
    return false;
  }

  /**
   * Helper to select an option from an Angular Material mat-select quickly and reliably.
   */
  async selectDropdownOption(
    selectLocator: Locator,
    optionText: string,
    fieldName: string = 'Dropdown',
    maxRetries: number = 3
  ): Promise<void> {
    await selectLocator.waitFor({ state: 'visible', timeout: 8000 });
    const current = (await selectLocator.textContent({ timeout: 3000 }).catch(() => ''))?.trim() || '';
    if (current.toLowerCase().includes(optionText.toLowerCase())) {
      return;
    }

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      if (this.page.isClosed()) {
        throw new Error('Browser page was closed');
      }
      try {
        await selectLocator.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
        await selectLocator.click({ force: true, timeout: 5000 });
        const option = this.page
          .locator('.cdk-overlay-pane mat-option', { hasText: optionText })
          .first();
        await option.waitFor({ state: 'visible', timeout: 4000 });
        await option.click({ force: true, timeout: 5000 });
        await this.page.waitForTimeout(200);

        const selectedText = (await selectLocator.textContent({ timeout: 3000 }).catch(() => ''))?.trim() || '';
        if (selectedText.toLowerCase().includes(optionText.toLowerCase())) {
          return;
        }
      } catch {
        const available = await this.page
          .locator('.cdk-overlay-pane mat-option')
          .allTextContents()
          .catch(() => []);
        await this.page.keyboard.press('Escape').catch(() => {});
        if (attempt === maxRetries) {
          throw new Error(
            `Failed to select "${optionText}" for ${fieldName}. Available options: [${available.map((t) => t.trim()).join(', ')}]`
          );
        }
        await this.page.waitForTimeout(400);
      }
    }
  }

  /**
   * Sets the collection date input (format: DD/MM/YYYY).
   * Handles Angular Material readonly datepickers by opening the calendar and clicking the day.
   */
  async setDate(dateValue: string): Promise<void> {
    const current = (await this.dateInput.inputValue({ timeout: 3000 }).catch(() => '')).trim();
    if (current === dateValue) {
      return;
    }

    const isReadonly = await this.dateInput.evaluate((el) => el.hasAttribute('readonly')).catch(() => false);
    if (!isReadonly) {
      await this.dateInput.click({ force: true });
      await this.dateInput.fill(dateValue);
      await this.dateInput.press('Tab');
      await this.page.waitForTimeout(200);
      return;
    }

    // Parse DD/MM/YYYY
    const parts = dateValue.split('/');
    const targetDay = parts.length === 3 ? String(parseInt(parts[0], 10)) : '';
    const targetMonth = parts.length === 3 ? parseInt(parts[1], 10) : 0;
    const targetYear = parts.length === 3 ? parseInt(parts[2], 10) : 0;
    const monthNames = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

    // Open the Angular Material datepicker
    const toggleBtn = this.page
      .locator('mat-form-field:has(input[formcontrolname="transactionDate"]) mat-datepicker-toggle button')
      .first();
    const hasToggle = await toggleBtn.isVisible().catch(() => false);
    if (hasToggle) {
      await toggleBtn.click({ force: true });
    } else {
      await this.dateInput.click({ force: true });
    }

    const calendar = this.page.locator('mat-calendar');
    const calendarVisible = await calendar
      .waitFor({ state: 'visible', timeout: 3000 })
      .then(() => true)
      .catch(() => false);

    if (calendarVisible && targetDay && targetMonth && targetYear) {
      const targetPeriod = `${monthNames[targetMonth - 1]} ${targetYear}`;
      for (let i = 0; i < 12; i++) {
        const periodText = (
          (await calendar.locator('.mat-calendar-period-button').textContent().catch(() => '')) || ''
        )
          .trim()
          .toUpperCase();
        if (periodText.includes(targetPeriod)) {
          break;
        }
        // Navigate prev/next simply based on month comparison
        const match = periodText.match(/([A-Z]{3})\s+(\d{4})/);
        if (match) {
          const curMonth = monthNames.indexOf(match[1]) + 1;
          const curYear = parseInt(match[2], 10);
          const curTotal = curYear * 12 + curMonth;
          const targetTotal = targetYear * 12 + targetMonth;
          const navBtn =
            targetTotal < curTotal
              ? calendar.locator('button.mat-calendar-previous-button')
              : calendar.locator('button.mat-calendar-next-button');
          await navBtn.click({ force: true });
          await this.page.waitForTimeout(150);
        } else {
          break;
        }
      }

      const dayCell = calendar
        .locator('button.mat-calendar-body-cell:not(.mat-calendar-body-disabled)')
        .filter({ hasText: new RegExp(`^\\s*${targetDay}\\s*$`) })
        .first();
      await dayCell.waitFor({ state: 'visible', timeout: 3000 });
      await dayCell.click({ force: true });
      await this.page.waitForTimeout(200);
    } else {
      await this.page.keyboard.press('Escape').catch(() => {});
    }
  }

  /**
   * High-speed setup of form defaults. Skips re-selection if already selected.
   */
  async setupFormDefaults(defaults: MilkCollectionDefaults = {}): Promise<void> {
    const org = defaults.organization;
    const unit = defaults.unit;

    if (org) {
      await this.selectDropdownOption(this.organizationSelect, org, 'Organization');
      await this.dismissAnyPopupOk();

      // Wait for Unit dropdown to become enabled after Organization selection
      await this.page
        .waitForFunction(
          () => {
            const el = document.querySelector('mat-select[formcontrolname="unitId"]');
            return !el || el.getAttribute('aria-disabled') === 'false';
          },
          { timeout: 5000 }
        )
        .catch(() => {});
    }

    if (unit) {
      await this.selectDropdownOption(this.unitSelect, unit, 'Unit');
      await this.dismissAnyPopupOk();
      // Wait for Unit-dependent API/form fields (AccountNo, Date, etc.) to stabilize
      await this.page.waitForTimeout(400);
    }

    if (defaults.date) {
      await this.setDate(defaults.date);
      await this.dismissAnyPopupOk();
    }

    if (defaults.shift) {
      await this.selectDropdownOption(this.shiftSelect, defaults.shift, 'Shift');
      await this.dismissAnyPopupOk();
    }

    if (defaults.milkType) {
      // Milk Type options may only populate after Shift/Account No. lookup; don't block here
      try {
        await this.selectDropdownOption(this.milkTypeSelect, defaults.milkType, 'Milk Type', 1);
        await this.dismissAnyPopupOk();
      } catch {
        console.log(`  ℹ️ [Defaults] Milk Type "${defaults.milkType}" not ready yet; will select after Account No. lookup.`);
      }
    }

    if (defaults.warehouse) {
      const hasWarehouse = await this.warehouseSelect.isVisible().catch(() => false);
      if (hasWarehouse) {
        try {
          await this.selectDropdownOption(this.warehouseSelect, defaults.warehouse, 'Warehouse', 1);
          await this.dismissAnyPopupOk();
        } catch {
          console.log(`  ℹ️ [Defaults] Warehouse "${defaults.warehouse}" not ready yet; will select after Account No. lookup.`);
        }
      }
    }
  }

  /**
   * Enters the Account No. reliably (verifying the typed value sticks in Angular),
   * clicks the scoped search icon button, and waits for farmer details to load.
   */
  async searchFarmerByAccountNo(accountNo: string, maxRetries: number = 3): Promise<void> {
    const expected = accountNo.trim();

    await this.accountNoInput.waitFor({ state: 'visible', timeout: 10000 });

    // Wait for AccountNo input to be enabled (it unlocks after Unit selection)
    const isEnabled = await this.page
      .waitForFunction(
        () => {
          const el = document.querySelector('input[formcontrolname="AccountNo"]') as HTMLInputElement | null;
          return !!el && !el.disabled && !el.readOnly;
        },
        { timeout: 10000 }
      )
      .then(() => true)
      .catch(() => false);

    if (!isEnabled) {
      throw new Error('Account No. input remained disabled or readonly after waiting 10s.');
    }

    let entered = false;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      if (this.page.isClosed()) {
        throw new Error('Browser page was closed');
      }

      await this.accountNoInput.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
      await this.accountNoInput.click({ force: true, timeout: 5000 });
      await this.page.keyboard.press('Control+a').catch(() => {});
      await this.page.keyboard.press('Backspace').catch(() => {});

      if (attempt === 1) {
        await this.accountNoInput.fill(expected, { timeout: 5000 });
      } else {
        // Fallback: type character-by-character so Angular reactive/keyup listeners fire
        await this.accountNoInput.pressSequentially(expected, { delay: 60 });
      }

      await this.page.waitForTimeout(250);
      const actualValue = (await this.accountNoInput.inputValue({ timeout: 3000 }).catch(() => '')).trim();
      if (actualValue === expected) {
        entered = true;
        break;
      }

      console.warn(
        `    ⚠️ [Account No] Value did not stick (attempt ${attempt}/${maxRetries}): expected "${expected}", got "${actualValue}". Retrying...`
      );
      await this.dismissAnyPopupOk();
      await this.page.waitForTimeout(400);
    }

    if (!entered) {
      throw new Error(`Failed to enter Account No. "${expected}" after ${maxRetries} attempts.`);
    }

    console.log(`    → Account No. "${expected}" entered & verified. Triggering search...`);

    // Click the search button inside Account No. mat-form-field (fallback to icon button)
    const scopedSearchVisible = await this.accountSearchButton.isVisible().catch(() => false);
    if (scopedSearchVisible) {
      await this.accountSearchButton.click({ force: true, timeout: 5000 });
    } else {
      const iconSearchBtn = this.page
        .locator('button:has(mat-icon:has-text("search"))')
        .first();
      if (await iconSearchBtn.isVisible().catch(() => false)) {
        await iconSearchBtn.click({ force: true, timeout: 5000 });
      } else {
        await this.accountNoInput.press('Enter', { timeout: 5000 });
      }
    }

    // Wait up to 5s for Farmer Name to populate or a popup/snackbar to appear
    const startWait = Date.now();
    while (Date.now() - startWait < 5000) {
      if (this.page.isClosed()) {
        throw new Error('Browser page was closed');
      }
      const popupDismissed = await this.dismissAnyPopupOk();
      if (popupDismissed) {
        await this.page.waitForTimeout(300);
        break;
      }
      const { farmerName } = await this.getCalculatedValues();
      if (farmerName && farmerName.length > 0 && farmerName !== '-') {
        console.log(`    ✓ Farmer loaded: ${farmerName}`);
        return;
      }
      await this.page.waitForTimeout(300);
    }

    await this.dismissAnyPopupOk();
  }

  /**
   * Reads displayed Farmer Name and calculated Rate / Amount values.
   */
  async getCalculatedValues(): Promise<MilkCollectionComputedValues> {
    const bodyText = (await this.page.locator('main, .content, body').first().textContent({ timeout: 1500 }).catch(() => '')) || '';

    const farmerMatch = bodyText.match(/Farmer\s*Name\s*:\s*([^\n]+?)(?:\s+Route\s*:|$)/i);
    const rateMatch = bodyText.match(/Rate\s*₹\s*:\s*([\d,]+(?:\.\d+)?)/i);
    const amountMatch = bodyText.match(/Amount\s*₹\s*:\s*([\d,]+(?:\.\d+)?)/i);

    const farmerName = farmerMatch ? farmerMatch[1].trim() : '';
    const rate = rateMatch ? rateMatch[1].trim() : '';
    const amount = amountMatch ? amountMatch[1].trim() : '';
    return { farmerName, rate, amount };
  }

  /**
   * Fills a single Milk Collection record from Excel.
   * Row-level values (date, shift, milkType, warehouse) override form defaults when provided.
   */
  async fillCollectionDetails(record: MilkCollectionRecord): Promise<void> {
    if (record.date) {
      await this.setDate(record.date);
    }

    if (record.shift) {
      await this.selectDropdownOption(this.shiftSelect, record.shift, 'Shift');
    }

    // 1. Lookup farmer by Account No.
    await this.searchFarmerByAccountNo(record.accountNo);

    // 2. Select Milk Type & Warehouse (after lookup, in case lookup resets/updates defaults)
    if (record.milkType) {
      await this.selectDropdownOption(this.milkTypeSelect, record.milkType, 'Milk Type');
      await this.dismissAnyPopupOk();
    }

    if (record.warehouse) {
      const hasWarehouse = await this.warehouseSelect.isVisible().catch(() => false);
      if (hasWarehouse) {
        await this.selectDropdownOption(this.warehouseSelect, record.warehouse, 'Warehouse');
        await this.dismissAnyPopupOk();
      }
    }

    // 3. Fill Qty, FAT, optional CLR, and SNF (Trigger Tab so Angular recalculates Rate/Amount)
    console.log(`    → Filling Qty: ${record.qty}`);
    await this.qtyInput.scrollIntoViewIfNeeded({ timeout: 5000 });
    await this.qtyInput.click({ force: true, timeout: 5000 });
    await this.qtyInput.fill(record.qty, { timeout: 5000 });
    await this.qtyInput.press('Tab', { timeout: 5000 });
    await this.dismissAnyPopupOk();

    console.log(`    → Filling FAT: ${record.fat}`);
    await this.fatInput.click({ force: true, timeout: 5000 });
    await this.fatInput.fill(record.fat, { timeout: 5000 });
    await this.fatInput.press('Tab', { timeout: 5000 });
    await this.dismissAnyPopupOk();

    if (record.clr) {
      console.log(`    → Filling CLR: ${record.clr}`);
      await this.clrInput.click({ force: true, timeout: 5000 });
      await this.clrInput.fill(record.clr, { timeout: 5000 });
      await this.clrInput.press('Tab', { timeout: 5000 });
      await this.dismissAnyPopupOk();
    }

    if (record.snf) {
      console.log(`    → Filling SNF: ${record.snf}`);
      await this.snfInput.click({ force: true, timeout: 5000 });
      await this.snfInput.fill(record.snf, { timeout: 5000 });
      await this.snfInput.press('Tab', { timeout: 5000 });
      await this.dismissAnyPopupOk();
    }

    // Allow Rate & Amount auto-calculation to settle
    await this.page.waitForTimeout(600);
  }

  /**
   * Clears the current entry inputs using the Clear button (or manual clear fallback).
   */
  async clearFields(): Promise<void> {
    const canClickClear = await this.clearButton.isVisible().catch(() => false);
    if (canClickClear) {
      await this.clearButton.click({ force: true }).catch(() => {});
      await this.page.waitForTimeout(300);
      return;
    }

    await this.accountNoInput.clear().catch(() => {});
    await this.qtyInput.clear().catch(() => {});
    await this.fatInput.clear().catch(() => {});
    await this.clrInput.clear().catch(() => {});
    await this.snfInput.clear().catch(() => {});
  }

  /**
   * Submits the Milk Collection form and captures the server POST response (with 429 retry).
   * Falls back to checking toast/snackbar and Current Collection table row count.
   */
  async clickSubmit(maxRetries: number = 3): Promise<MilkCollectionSubmitResult> {
    await this.submitButton.scrollIntoViewIfNeeded({ timeout: 5000 });
    await this.submitButton.waitFor({ state: 'visible', timeout: 5000 });

    const rowCountBefore = await this.currentCollectionRows.count().catch(() => 0);

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      if (this.page.isClosed()) {
        throw new Error('Browser page was closed');
      }
      // Capture the submission POST API response (endpoint name can vary: Collection / MilkCollection)
      const responsePromise = this.page
        .waitForResponse(
          (res) =>
            res.request().method() === 'POST' &&
            /collection/i.test(res.url()) &&
            !/get|list|search|fetch|rate/i.test(res.url()),
          { timeout: 10000 }
        )
        .catch(() => null);

      await this.submitButton.click({ force: true, timeout: 5000 });
      await this.page.waitForTimeout(300);
      await this.dismissAnyPopupOk();
      const response = await responsePromise;

      if (response) {
        const httpStatus = response.status();

        // 1. Handle HTTP 429 Too Many Requests with exponential backoff
        if (httpStatus === 429) {
          const waitSec = attempt * 3;
          console.warn(
            `    ⏳ [Rate Limit 429] Server returned 429 Too Many Requests. Cooling down for ${waitSec}s before retry (${attempt}/${maxRetries})...`
          );
          await this.page.waitForTimeout(waitSec * 1000);
          continue;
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
          const message = String(json?.statusMessage || json?.message || rawText || '').trim();

          if (statusCode === '429' || message.toLowerCase().includes('too many request')) {
            const waitSec = attempt * 3;
            console.warn(
              `    ⏳ [Rate Limit 429] Body indicated 429 Too Many Requests. Cooling down for ${waitSec}s before retry (${attempt}/${maxRetries})...`
            );
            await this.page.waitForTimeout(waitSec * 1000);
            continue;
          }

          if (
            httpStatus === 401 ||
            statusCode === '401' ||
            message.toLowerCase().includes('unauthorized')
          ) {
            console.warn('    🔑 [Session Expired] Milk Collection API returned 401 Unauthorized.');
            return {
              success: false,
              isDuplicate: false,
              statusCode: '401',
              message: 'Session Expired (401 Unauthorized)',
            };
          }

          if (statusCode === '200' || statusCode === '201' || httpStatus === 200 || httpStatus === 201) {
            await this.page.waitForTimeout(400);
            return {
              success: true,
              isDuplicate: false,
              statusCode,
              message: message || 'Milk Collection Added Successfully.',
            };
          }

          if (
            statusCode === '409' ||
            httpStatus === 409 ||
            message.toLowerCase().includes('already exist') ||
            message.toLowerCase().includes('duplicate')
          ) {
            return {
              success: false,
              isDuplicate: true,
              statusCode,
              message: message || 'Milk Collection Already Exists.',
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

      // Fallback check: inspect snackbar or whether Current Collection row count increased
      await this.page.waitForTimeout(800);
      const snackText = (await this.snackBar.first().textContent().catch(() => ''))?.trim() || '';
      const rowCountAfter = await this.currentCollectionRows.count().catch(() => 0);

      if (snackText && /already exist|duplicate/i.test(snackText)) {
        return { success: false, isDuplicate: true, message: snackText };
      }

      if (rowCountAfter > rowCountBefore || (snackText && /success|saved|added/i.test(snackText))) {
        return {
          success: true,
          isDuplicate: false,
          message: snackText || 'Milk Collection Added Successfully.',
        };
      }

      if (snackText) {
        return {
          success: false,
          isDuplicate: false,
          message: snackText,
        };
      }
    }

    return {
      success: false,
      isDuplicate: false,
      message: 'Submission failed after retries (Server rate limit 429 or timeout).',
    };
  }
}
