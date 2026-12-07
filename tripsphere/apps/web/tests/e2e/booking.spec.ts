import { test, expect } from '@playwright/test';

test('traveler can view search page and navigate to sign in', async ({ page }) => {
  await page.goto('http://localhost:3000');
  await expect(page.getByText('TripSphere')).toBeVisible();
  await expect(page.getByPlaceholder('Kyoto, Lisbon, New York...')).toBeVisible();

  await page.getByRole('link', { name: 'Sign In' }).click();
  await expect(page.getByText('Sign In to TripSphere')).toBeVisible();
});
