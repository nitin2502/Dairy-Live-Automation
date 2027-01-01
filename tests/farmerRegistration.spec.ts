import { test, expect, Page } from '@playwright/test';
import { DashboardPage } from '../pages/DashboardPage';
import { FarmerRegistrationPage } from '../pages/FarmerRegistrationPage';
import { AddFarmerPage } from '../pages/AddFarmerPage';
import { LoginPage } from '../pages/LoginPage';
import { getFarmersFromExcel } from '../utils/excelReader';
import { LiveReportGenerator } from '../utils/reportGenerator';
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
    await page.goto('/procurement/masters/add-farmer', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(1000);
  }
}

test.describe('Farmer Registration Flow from Excel', () => {
  test('navigate from dashboard and register all farmers using Excel data', async ({
    page,
  }) => {
    // Disable timeout so all 180 farmers can be registered without interruption
    test.setTimeout(0);

    const dashboardPage = new DashboardPage(page);
    const farmerRegistrationPage = new FarmerRegistrationPage(page);
    const addFarmerPage = new AddFarmerPage(page);

    // Initialize real-time Live Excel Report
    const liveReport = new LiveReportGenerator();
    console.log(`\n📊 Live Excel Report will be written to:`);
    console.log(`   ${liveReport.getFilePath()}\n`);

    // 0. Load Dashboard (reusing saved login state, auto-relogins if session expired)
    console.log('[Step 0] Navigating to Dashboard...');
    await dashboardPage.goto();

    // 1. Click on Procurement
    console.log('[Step 1] Clicking on Procurement...');
    await dashboardPage.clickProcurement();

    // 2. Click on Master and Farmer Registration module
    console.log('[Step 2] Clicking on Master -> Farmer Registration...');
    await dashboardPage.clickFarmerRegistration();
    await expect(page).toHaveURL(/.*farmer-registration/);

    // 3. Click on + Add Farmer button
    console.log('[Step 3] Clicking on + Add Farmer button...');
    await farmerRegistrationPage.clickAddFarmer();

    // 4. Verify Farmer Registration form is open
    console.log('[Step 4] Add Farmer page opened.');
    await expect(page).toHaveURL(/.*add-farmer/);

    // Read all farmer records from "Farmer Shewale Dairy Aut.xlsx"
    const farmers = getFarmersFromExcel();
    console.log(`[Excel] Loaded ${farmers.length} farmer records from Excel.`);
    expect(farmers.length).toBeGreaterThan(0);

    // Process all farmers from Excel (or custom count if FARMER_LIMIT is set)
    const countToProcess = process.env.FARMER_LIMIT
      ? Math.min(farmers.length, parseInt(process.env.FARMER_LIMIT, 10))
      : farmers.length;

    console.log(`\n===============================================================`);
    console.log(`🚀 Starting high-speed registration of ${countToProcess} farmers in a single browser...`);
    console.log(`===============================================================\n`);

    const overallStartTime = Date.now();

    for (let i = 0; i < countToProcess; i++) {
      const farmer = farmers[i];
      const itemStartTime = Date.now();
      const timestamp = new Date().toLocaleTimeString();

      if (page.isClosed()) {
        console.error('Browser page was closed. Exiting batch run.');
        break;
      }

      if (i > 0) {
        // Ensure we are strictly on the Add Farmer form with form ready
        if (page.url().includes('farmer-registration')) {
          try {
            await farmerRegistrationPage.addFarmerButton.click({ force: true });
            await page.waitForURL('**/add-farmer', { timeout: 4000 });
          } catch {
            await page.goto('/procurement/masters/add-farmer', { waitUntil: 'domcontentloaded', timeout: 15000 });
          }
        } else if (!page.url().includes('add-farmer')) {
          await page.goto('/procurement/masters/add-farmer', { waitUntil: 'domcontentloaded', timeout: 15000 });
        }
      }

      // Check if session expired and auto-login if needed
      await handleSessionIfExpired(page);

      // Process record with auto-refresh retry on Unit or Dropdown failure
      let isCompleted = false;

      for (let attempt = 1; attempt <= 2 && !isCompleted; attempt++) {
        try {
          // Setup dropdown defaults (instant if already selected)
          await addFarmerPage.setupFormDefaults({
            organization: 'Shewale Dairy',
            unit: 'Shewale Dairy',
            ratecardGroup: 'Default farmers',
            route: 'Uruli Devachi (1)',
          });

          // Fill marked fields in parallel
          await addFarmerPage.fillFarmerDetails(farmer);

          // Submit form and intercept server response (handles 429 backoff automatically)
          const result = await addFarmerPage.clickSubmit();
          const duration = ((Date.now() - itemStartTime) / 1000).toFixed(1);

          if (result.success) {
            // Farmer created successfully
            console.log(`  ✓ [Farmer ${i + 1}/${countToProcess}] (${duration}s) SUCCESS: ${farmer.nameInEnglish} (Code: ${farmer.accountCode})`);
            liveReport.addEntry({
              srNo: i + 1,
              farmerName: farmer.nameInEnglish,
              contactNumber: farmer.contactNumber,
              accountCode: farmer.accountCode,
              status: 'SUCCESS',
              remarks: result.message,
              timestamp,
            });
          } else if (result.isDuplicate) {
            // Duplicate detected - skip gracefully without crashing
            console.warn(`  ℹ️ [Farmer ${i + 1}/${countToProcess}] (${duration}s) SKIPPED (DUPLICATE): ${farmer.nameInEnglish} (Code: ${farmer.accountCode}) -> ${result.message}`);
            liveReport.addEntry({
              srNo: i + 1,
              farmerName: farmer.nameInEnglish,
              contactNumber: farmer.contactNumber,
              accountCode: farmer.accountCode,
              status: 'DUPLICATE',
              remarks: result.message,
              timestamp,
            });

            // Reset marked inputs on current page for next farmer
            await addFarmerPage.clearMarkedFields();
          } else {
            // Check for 401 Session Expired
            if (result.statusCode === '401' || result.message.includes('Session Expired')) {
              console.warn(`  🔑 [Farmer ${i + 1}/${countToProcess}] Session expired during submit. Re-authenticating and retrying record...`);
              await handleSessionIfExpired(page);
              continue; // retry this farmer
            }

            // Other rejection
            console.warn(`  ⚠️ [Farmer ${i + 1}/${countToProcess}] (${duration}s) REJECTED: ${farmer.nameInEnglish} -> ${result.message}`);
            liveReport.addEntry({
              srNo: i + 1,
              farmerName: farmer.nameInEnglish,
              contactNumber: farmer.contactNumber,
              accountCode: farmer.accountCode,
              status: 'FAILED',
              remarks: result.message,
              timestamp,
            });

            // Simply refresh the page on failure
            console.log('  🔄 [Refresh] Simply refreshing the page after failure...');
            try {
              await page.goto('/procurement/masters/add-farmer', { waitUntil: 'domcontentloaded', timeout: 30000 });
              await page.waitForTimeout(500);
            } catch {
              // ignore
            }
          }

          isCompleted = true;

          // Fast pacing between records
          await page.waitForTimeout(300);

        } catch (err: any) {
          const errMsg = err?.message?.split('\n')[0] || 'Unknown error';

          if (attempt === 1) {
            // When test fails or unselects any field: simply refresh the page as requested
            console.warn(`  🔄 [Farmer ${i + 1}/${countToProcess}] Field unselected or test failed: "${errMsg}". Simply refreshing the page to retry...`);
            try {
              await handleSessionIfExpired(page);
              await page.goto('/procurement/masters/add-farmer', { waitUntil: 'domcontentloaded', timeout: 30000 });
              await page.waitForTimeout(1500);
            } catch {
              // ignore navigation error
            }
          } else {
            // Attempt 2 failed: Log failure to report and DO NOT STOP EXECUTION, simply refresh page and continue to other excel records
            const duration = ((Date.now() - itemStartTime) / 1000).toFixed(1);
            console.error(`  ❌ [Farmer ${i + 1}/${countToProcess}] (${duration}s) FAILED on "${farmer.nameInEnglish}": ${errMsg}. Simply refreshing page and continuing to next record...`);

            liveReport.addEntry({
              srNo: i + 1,
              farmerName: farmer.nameInEnglish,
              contactNumber: farmer.contactNumber,
              accountCode: farmer.accountCode,
              status: 'FAILED',
              remarks: errMsg,
              timestamp,
            });

            // Simply refresh the page for the next farmer
            try {
              await page.goto('/procurement/masters/add-farmer', { waitUntil: 'domcontentloaded', timeout: 30000 });
              await page.waitForTimeout(1500);
            } catch {
              // ignore recovery error
            }
          }
        }
      }
    }

    const totalSeconds = ((Date.now() - overallStartTime) / 1000).toFixed(1);
    const avgSeconds = (parseFloat(totalSeconds) / countToProcess).toFixed(1);
    const summary = liveReport.getSummary();

    console.log(`\n===============================================================`);
    console.log(`🏁 Registration Batch Run Finished in ${totalSeconds}s (Avg: ${avgSeconds}s / farmer)`);
    console.log(`   • Total Processed : ${summary.total}`);
    console.log(`   • Successful       : ${summary.success}`);
    console.log(`   • Duplicates       : ${summary.duplicates}`);
    console.log(`   • Failed/Errors    : ${summary.failed}`);
    console.log(`\n📁 Live Excel Report Generated At:`);
    console.log(`   ${liveReport.getFilePath()}`);
    console.log(`===============================================================\n`);
  });
});
