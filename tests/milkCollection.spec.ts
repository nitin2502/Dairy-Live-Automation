import { test, expect, Page } from '@playwright/test';
import { DashboardPage } from '../pages/DashboardPage';
import { MilkCollectionPage } from '../pages/MilkCollectionPage';
import { AddMilkCollectionPage } from '../pages/AddMilkCollectionPage';
import { LoginPage } from '../pages/LoginPage';
import { MilkCollectionRecord } from '../utils/excelReader';
import { LiveMilkCollectionReportGenerator } from '../utils/reportGenerator';
import path from 'path';

const authFile = path.join(__dirname, '../.auth/user.json');

// Hardcoded milk collection defaults & entry values taken directly from the screenshot
const SCREENSHOT_DEFAULTS = {
  organization: 'STPL Dairy Farm',
  unit: 'Manmohana Main Unit (001)',
  date: '25/12/2026',
  shift: 'Morning',
  milkType: 'Cow',
  warehouse: 'Godown',
};

const HARDCODED_COLLECTIONS: MilkCollectionRecord[] = [
  {
    date: '25/12/2026',
    shift: 'Morning',
    accountNo: '1470',
    milkType: 'Cow',
    warehouse: 'Godown',
    qty: '5',
    fat: '4',
    snf: '8',
  },
];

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
    await page.goto('/procurement/milk-procurement/add-collection', {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    await page.waitForTimeout(1000);
  }
}

test.describe('Farmer Milk Collection Flow (Hardcoded Screenshot Data)', () => {
  test('navigate from dashboard and add milk collection entry using hardcoded screenshot values', async ({
    page,
  }) => {
    // Disable timeout so execution completes without interruption
    test.setTimeout(0);

    // Automatically accept any native browser popup (alert / confirm / prompt) with OK
    page.on('dialog', async (dialog) => {
      console.log(`  ℹ️ [Dialog] Auto-accepting ${dialog.type()}: "${dialog.message()}"`);
      await dialog.accept().catch(() => {});
    });

    const dashboardPage = new DashboardPage(page);
    const milkCollectionPage = new MilkCollectionPage(page);
    const addMilkCollectionPage = new AddMilkCollectionPage(page);

    // Default form values from screenshot
    const defaults = SCREENSHOT_DEFAULTS;

    // Initialize real-time Live Excel Report
    const liveReport = new LiveMilkCollectionReportGenerator();
    console.log(`\n📊 Live Excel Report will be written to:`);
    console.log(`   ${liveReport.getFilePath()}\n`);

    // 0. Load Dashboard (reusing saved login state, auto-relogins if session expired)
    console.log('[Step 0] Navigating to Dashboard...');
    await dashboardPage.goto();

    // 1. Click on Procurement
    console.log('[Step 1] Clicking on Procurement...');
    await dashboardPage.clickProcurement();

    // 2. Click on Milk Procurement -> Farmer Milk Collection
    console.log('[Step 2] Clicking on Milk Procurement -> Farmer Milk Collection...');
    await dashboardPage.clickFarmerMilkCollection();
    await expect(page).toHaveURL(/.*farmer-milk-collection/);

    // 3. Click on + Add Collection button
    console.log('[Step 3] Clicking on + Add Collection button...');
    await milkCollectionPage.clickAddCollection();

    // 4. Verify Add Milk Collection form is open
    console.log('[Step 4] Add Milk Collection page opened.');
    await expect(page).toHaveURL(/.*add-collection/);

    // Use hardcoded milk collection records from the screenshot (no Excel input file)
    const collections = HARDCODED_COLLECTIONS;
    console.log(`[Data] Loaded ${collections.length} hardcoded milk collection record(s) from screenshot.`);
    expect(collections.length).toBeGreaterThan(0);

    // Process all hardcoded records
    const countToProcess = collections.length;

    console.log(`\n===============================================================`);
    console.log(`🚀 Starting Milk Collection entry for ${countToProcess} records in a single browser...`);
    console.log(`===============================================================\n`);

    const overallStartTime = Date.now();

    for (let i = 0; i < countToProcess; i++) {
      const record = collections[i];
      const itemStartTime = Date.now();
      const timestamp = new Date().toLocaleTimeString();

      if (page.isClosed()) {
        console.error('Browser page was closed. Exiting batch run.');
        break;
      }

      if (!page.url().includes('add-collection')) {
        await page.goto('/procurement/milk-procurement/add-collection', {
          waitUntil: 'domcontentloaded',
          timeout: 15000,
        });
      }

      // Check if session expired and auto-login if needed
      await handleSessionIfExpired(page);

      let isCompleted = false;

      for (let attempt = 1; attempt <= 2 && !isCompleted; attempt++) {
        try {
          // Setup dropdown defaults (skips if already selected)
          console.log(`  → [Entry ${i + 1}/${countToProcess}] Setting up form defaults...`);
          await addMilkCollectionPage.setupFormDefaults(defaults);

          // Fill collection details (Account lookup -> Milk Type/Warehouse -> Qty/FAT/CLR/SNF)
          console.log(`  → [Entry ${i + 1}/${countToProcess}] Filling details for Account No. ${record.accountNo}...`);
          await addMilkCollectionPage.fillCollectionDetails(record);

          // Read farmer name & calculated Rate/Amount before submit clears the form
          const computed = await addMilkCollectionPage.getCalculatedValues();

          // Submit form and intercept server response (handles 429 backoff automatically)
          console.log(`  → [Entry ${i + 1}/${countToProcess}] Submitting (Rate: ${computed.rate}, Amount: ${computed.amount})...`);
          const result = await addMilkCollectionPage.clickSubmit();
          const duration = ((Date.now() - itemStartTime) / 1000).toFixed(1);

          const entryDate = record.date || defaults.date || '';
          const entryShift = record.shift || defaults.shift || '';
          const entryMilkType = record.milkType || defaults.milkType || '';

          if (result.success) {
            console.log(
              `  ✓ [Entry ${i + 1}/${countToProcess}] (${duration}s) SUCCESS: Acct ${record.accountNo} (${computed.farmerName || 'N/A'}) | Qty: ${record.qty} | FAT: ${record.fat} | Rate: ${computed.rate} | Amt: ${computed.amount}`
            );
            liveReport.addEntry({
              srNo: i + 1,
              date: entryDate,
              shift: entryShift,
              accountNo: record.accountNo,
              farmerName: computed.farmerName,
              milkType: entryMilkType,
              qty: record.qty,
              fat: record.fat,
              clr: record.clr || '',
              snf: record.snf || '',
              rate: computed.rate,
              amount: computed.amount,
              status: 'SUCCESS',
              remarks: result.message,
              timestamp,
            });
          } else if (result.isDuplicate) {
            console.warn(
              `  ℹ️ [Entry ${i + 1}/${countToProcess}] (${duration}s) SKIPPED (DUPLICATE): Acct ${record.accountNo} -> ${result.message}`
            );
            liveReport.addEntry({
              srNo: i + 1,
              date: entryDate,
              shift: entryShift,
              accountNo: record.accountNo,
              farmerName: computed.farmerName,
              milkType: entryMilkType,
              qty: record.qty,
              fat: record.fat,
              clr: record.clr || '',
              snf: record.snf || '',
              rate: computed.rate,
              amount: computed.amount,
              status: 'DUPLICATE',
              remarks: result.message,
              timestamp,
            });

            await addMilkCollectionPage.clearFields();
          } else {
            if (result.statusCode === '401' || result.message.includes('Session Expired')) {
              console.warn(
                `  🔑 [Entry ${i + 1}/${countToProcess}] Session expired during submit. Re-authenticating and retrying...`
              );
              await handleSessionIfExpired(page);
              continue;
            }

            console.warn(
              `  ⚠️ [Entry ${i + 1}/${countToProcess}] (${duration}s) REJECTED: Acct ${record.accountNo} -> ${result.message}`
            );
            liveReport.addEntry({
              srNo: i + 1,
              date: entryDate,
              shift: entryShift,
              accountNo: record.accountNo,
              farmerName: computed.farmerName,
              milkType: entryMilkType,
              qty: record.qty,
              fat: record.fat,
              clr: record.clr || '',
              snf: record.snf || '',
              rate: computed.rate,
              amount: computed.amount,
              status: 'FAILED',
              remarks: result.message,
              timestamp,
            });

            try {
              await page.goto('/procurement/milk-procurement/add-collection', {
                waitUntil: 'domcontentloaded',
                timeout: 30000,
              });
              await page.waitForTimeout(500);
            } catch {
              // ignore
            }
          }

          isCompleted = true;
          await page.waitForTimeout(300);
        } catch (err: any) {
          const errMsg = err?.message?.split('\n')[0] || 'Unknown error';
          const isBrowserClosed =
            page.isClosed() || /Target page, context or browser has been closed/i.test(errMsg);

          if (isBrowserClosed) {
            console.error(`  ❌ [Entry ${i + 1}/${countToProcess}] Browser was closed: ${errMsg}. Stopping run.`);
            break;
          }

          if (attempt === 1) {
            console.warn(
              `  🔄 [Entry ${i + 1}/${countToProcess}] Retry after error: "${errMsg}". Refreshing form...`
            );
            try {
              await handleSessionIfExpired(page);
              await page.goto('/procurement/milk-procurement/add-collection', {
                waitUntil: 'domcontentloaded',
                timeout: 30000,
              });
              await page.waitForTimeout(1500);
            } catch {
              // ignore
            }
          } else {
            const duration = ((Date.now() - itemStartTime) / 1000).toFixed(1);
            console.error(
              `  ❌ [Entry ${i + 1}/${countToProcess}] (${duration}s) FAILED on Acct "${record.accountNo}": ${errMsg}. Continuing to next record...`
            );

            liveReport.addEntry({
              srNo: i + 1,
              date: record.date || defaults.date || '',
              shift: record.shift || defaults.shift || '',
              accountNo: record.accountNo,
              farmerName: '',
              milkType: record.milkType || defaults.milkType || '',
              qty: record.qty,
              fat: record.fat,
              clr: record.clr || '',
              snf: record.snf || '',
              rate: '',
              amount: '',
              status: 'FAILED',
              remarks: errMsg,
              timestamp,
            });

            try {
              await page.goto('/procurement/milk-procurement/add-collection', {
                waitUntil: 'domcontentloaded',
                timeout: 30000,
              });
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
    console.log(`🏁 Milk Collection Batch Run Finished in ${totalSeconds}s (Avg: ${avgSeconds}s / entry)`);
    console.log(`   • Total Processed : ${summary.total}`);
    console.log(`   • Successful       : ${summary.success}`);
    console.log(`   • Duplicates       : ${summary.duplicates}`);
    console.log(`   • Failed/Errors    : ${summary.failed}`);
    console.log(`\n📁 Live Excel Report Generated At:`);
    console.log(`   ${liveReport.getFilePath()}`);
    console.log(`===============================================================\n`);
  });
});
