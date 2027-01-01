import { test, expect } from '@playwright/test';
import { DashboardPage } from '../pages/DashboardPage';

test.describe('Dashboard Tests (Using Saved Authentication State)', () => {
  let dashboardPage: DashboardPage;

  test.beforeEach(async ({ page }) => {
    dashboardPage = new DashboardPage(page);
    // Navigates directly using saved storageState - NO login needed!
    await dashboardPage.goto();
  });

  test('should load dashboard directly without logging in again', async ({ page }) => {
    await expect(page).toHaveURL(/.*dashboard/);
    await dashboardPage.verifyLoaded();
  });

  test('should display authenticated user organization details', async () => {
    const profileText = await dashboardPage.getProfileText();
    expect(profileText).toContain('HiTech Dairy');
  });
});
