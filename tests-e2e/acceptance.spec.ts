import { test, expect } from '@playwright/test';

// End-to-end walk of the mandatory flows through the real UI.
// Prereq: `npx playwright install chromium`. The app seeds itself; we use the demo admin.

async function login(page: import('@playwright/test').Page) {
  await page.goto('/login');
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password').fill('admin123');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Return / Reminder Center')).toBeVisible();
}

test('bilingual search finds the concrete mixer (§15)', async ({ page }) => {
  await login(page);
  await page.goto('/inventory');
  const search = page.getByPlaceholder(/code \/ serial/);
  await search.fill('කොන්ක්‍රීට්');
  await expect(page.getByText('Concrete Mixer')).toBeVisible();
  await search.fill('Concrete');
  await expect(page.getByText('Concrete Mixer')).toBeVisible();
  await search.fill('Mixer');
  await expect(page.getByText('Concrete Mixer')).toBeVisible();
});

test('create a rental and see it drive a reminder (§63)', async ({ page }) => {
  await login(page);
  await page.goto('/rentals/new');

  // Step 1 — pick the seeded customer
  await page.getByPlaceholder(/Search name, phone/).fill('Nimal');
  await page.getByRole('button', { name: /Nimal Construction/ }).click();

  // Step 3 — add the concrete mixer
  await page.getByPlaceholder(/Search item/).fill('Concrete Mixer');
  await page.getByRole('button', { name: /Concrete Mixer/ }).first().click();

  // Confirm checkout
  await page.getByRole('button', { name: 'Confirm Checkout' }).click();

  // Lands on the rental detail with an RNT number and outstanding item
  await expect(page.getByRole('heading', { name: /RNT-/ })).toBeVisible();
  await expect(page.getByText(/item\(s\) outstanding/)).toBeVisible();
});
