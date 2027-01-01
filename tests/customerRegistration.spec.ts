import { test, expect, Page } from '@playwright/test';
import { DashboardPage } from '../pages/DashboardPage';
import { CustomerListPage } from '../pages/CustomerListPage';
import { AddCustomerPage } from '../pages/AddCustomerPage';
import { LoginPage } from '../pages/LoginPage';
import { getCustomersFromExcel } from '../utils/excelReader';
import { LiveCustomerReportGenerator } from '../utils/reportGenerator';
import path from 'path';

const authFile = path.join(__dirname, '../.auth/user.json');

/**
 * Automatically detects if session has expired and re-logs in seamlessly.
 */
async function handleSessionIfExpired(page: Page): Promise<void> {
  if (page.url().includes('login')) {
    console.warn('\n🔑 [Session Expired] Detected redirect to /login. Performing automatic re-login...');
    const loginPage = new LoginPage(page);
    await loginPage.login({
      username: process.env.ADMIN_USERNAME || 'SuperAdmin',
      password: process.env.ADMIN_PASSWORD || 'DairyERP@2026$#',
      financialYear: process.env.FINANCIAL_YEAR || '2026-2027',
    });

    await page.context().storageState({ path: authFile });
    console.log('✓ [Session Restored] Re-authenticated successfully!\n');
    await page.goto('/procurement/masters/customer-register', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(1000);
  }
}

test.describe('Customer Registration Flow from Excel', () => {
  test('navigate from dashboard and register all customers using Excel data', async ({
    page,
  }) => {
    // Disable timeout so all records can be registered without interruption
    test.setTimeout(0);

    const dashboardPage = new DashboardPage(page);
    const customerListPage = new CustomerListPage(page);
    const addCustomerPage = new AddCustomerPage(page);

    // Initialize real-time Live Excel Report
    const liveReport = new LiveCustomerReportGenerator();
    console.log(`\n📊 Live Excel Report will be written to:`);
    console.log(`   ${liveReport.getFilePath()}\n`);

    // 0. Load Dashboard
    console.log('[Step 0] Navigating to Dashboard...');
    await dashboardPage.goto();

    // 1. Click on Procurement
    console.log('[Step 1] Clicking on Procurement...');
    await dashboardPage.clickProcurement();

    // 2. Click on Master -> Customer Register (customer-list)
    console.log('[Step 2] Clicking on Master -> Customer Register...');
    await dashboardPage.clickCustomerRegister();
    await expect(page).toHaveURL(/.*customer-list/);

    // 3. Click on + Add Customer button
    console.log('[Step 3] Clicking on + Add Customer button...');
    await customerListPage.clickAddCustomer();

    // 4. Verify Customer Registration form is open
    console.log('[Step 4] Add Customer page opened.');
    await expect(page).toHaveURL(/.*customer-register/);

    // Read all customer records from "Shewale dairy Customer List.xlsx"
    const customers = getCustomersFromExcel();
    console.log(`[Excel] Loaded ${customers.length} customer records from Excel.`);
    expect(customers.length).toBeGreaterThan(0);

    // Process all customers (or custom count if CUSTOMER_LIMIT is set)
    const countToProcess = process.env.CUSTOMER_LIMIT
      ? Math.min(customers.length, parseInt(process.env.CUSTOMER_LIMIT, 10))
      : customers.length;

    console.log(`\n===============================================================`);
    console.log(`🚀 Starting high-speed registration of ${countToProcess} customers in a single browser...`);
    console.log(`===============================================================\n`);

    const overallStartTime = Date.now();

    for (let i = 0; i < countToProcess; i++) {
      const customer = customers[i];
      const itemStartTime = Date.now();
      const timestamp = new Date().toLocaleTimeString();

      if (page.isClosed()) {
        console.error('Browser page was closed. Exiting batch run.');
        break;
      }

      if (i > 0) {
        // Ensure we are on the Add Customer form
        if (page.url().includes('customer-list')) {
          try {
            await customerListPage.addCustomerButton.click({ force: true });
            await page.waitForURL('**/customer-register', { timeout: 5000 });
          } catch {
            await page.goto('/procurement/masters/customer-register', { waitUntil: 'domcontentloaded', timeout: 15000 });
          }
        } else if (!page.url().includes('customer-register')) {
          await page.goto('/procurement/masters/customer-register', { waitUntil: 'domcontentloaded', timeout: 15000 });
        }
      }

      // Check if session expired and auto-login if needed
      await handleSessionIfExpired(page);

      let isCompleted = false;

      for (let attempt = 1; attempt <= 2 && !isCompleted; attempt++) {
        try {
          // Setup defaults from screenshot (Shewale Dairy)
          await addCustomerPage.setupFormDefaults({
            organization: 'Shewale Dairy',
            unit: 'Shewale Dairy',
          });

          // Fill marked fields from Excel
          await addCustomerPage.fillCustomerDetails(customer);

          // Submit form and intercept server response
          const result = await addCustomerPage.clickSubmit();
          const duration = ((Date.now() - itemStartTime) / 1000).toFixed(1);

          if (result.success) {
            console.log(`  ✓ [Customer ${i + 1}/${countToProcess}] (${duration}s) SUCCESS: ${customer.nameInEnglish} (Phone: ${customer.contactNumber})`);
            liveReport.addEntry({
              srNo: i + 1,
              customerName: customer.nameInEnglish,
              contactNumber: customer.contactNumber,
              status: 'SUCCESS',
              remarks: result.message,
              timestamp,
            });
          } else if (result.isDuplicate) {
            console.warn(`  ℹ️ [Customer ${i + 1}/${countToProcess}] (${duration}s) SKIPPED (DUPLICATE): ${customer.nameInEnglish} (Phone: ${customer.contactNumber}) -> ${result.message}`);
            liveReport.addEntry({
              srNo: i + 1,
              customerName: customer.nameInEnglish,
              contactNumber: customer.contactNumber,
              status: 'DUPLICATE',
              remarks: result.message,
              timestamp,
            });

            // Clear inputs for next customer
            await addCustomerPage.clearMarkedFields();
          } else {
            // Check for 401 Session Expired
            if (result.statusCode === '401' || result.message.includes('Session Expired')) {
              console.warn(`  🔑 [Customer ${i + 1}/${countToProcess}] Session expired during submit. Re-authenticating...`);
              await handleSessionIfExpired(page);
              continue;
            }

            console.warn(`  ⚠️ [Customer ${i + 1}/${countToProcess}] (${duration}s) REJECTED: ${customer.nameInEnglish} -> ${result.message}`);
            liveReport.addEntry({
              srNo: i + 1,
              customerName: customer.nameInEnglish,
              contactNumber: customer.contactNumber,
              status: 'FAILED',
              remarks: result.message,
              timestamp,
            });

            // Refresh page on failure
            try {
              await page.goto('/procurement/masters/customer-register', { waitUntil: 'domcontentloaded', timeout: 30000 });
              await page.waitForTimeout(500);
            } catch {}
          }

          isCompleted = true;
          await page.waitForTimeout(300);

        } catch (err: any) {
          const errMsg = err?.message?.split('\n')[0] || 'Unknown error';

          if (attempt === 1) {
            console.warn(`  🔄 [Customer ${i + 1}/${countToProcess}] Retry after error: "${errMsg}". Refreshing form...`);
            try {
              await handleSessionIfExpired(page);
              await page.goto('/procurement/masters/customer-register', { waitUntil: 'domcontentloaded', timeout: 30000 });
              await page.waitForTimeout(1000);
            } catch {}
          } else {
            const duration = ((Date.now() - itemStartTime) / 1000).toFixed(1);
            console.error(`  ❌ [Customer ${i + 1}/${countToProcess}] (${duration}s) FAILED on "${customer.nameInEnglish}": ${errMsg}. Continuing to next...`);

            liveReport.addEntry({
              srNo: i + 1,
              customerName: customer.nameInEnglish,
              contactNumber: customer.contactNumber,
              status: 'FAILED',
              remarks: errMsg,
              timestamp,
            });

            try {
              await page.goto('/procurement/masters/customer-register', { waitUntil: 'domcontentloaded', timeout: 30000 });
              await page.waitForTimeout(1000);
            } catch {}
          }
        }
      }
    }

    const totalSeconds = ((Date.now() - overallStartTime) / 1000).toFixed(1);
    const avgSeconds = (parseFloat(totalSeconds) / countToProcess).toFixed(1);
    const summary = liveReport.getSummary();

    console.log(`\n===============================================================`);
    console.log(`🏁 Customer Registration Finished in ${totalSeconds}s (Avg: ${avgSeconds}s / customer)`);
    console.log(`   • Total Processed : ${summary.total}`);
    console.log(`   • Successful       : ${summary.success}`);
    console.log(`   • Duplicates       : ${summary.duplicates}`);
    console.log(`   • Failed/Errors    : ${summary.failed}`);
    console.log(`\n📁 Live Excel Report Generated At:`);
    console.log(`   ${liveReport.getFilePath()}`);
    console.log(`===============================================================\n`);
  });
});

