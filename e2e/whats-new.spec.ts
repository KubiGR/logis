import { expect, test } from '@playwright/test';

test('What’s new flags the latest change once, and links to the full changelog', async ({
  page,
}) => {
  await page.goto('/');

  // A first visit: the latest entry is new.
  await page.getByRole('button', { name: 'What’s new: 1 update' }).click();
  await page.getByRole('link', { name: 'Full changelog' }).click();

  await expect(page).toHaveURL(/\/changelog$/);
  await expect(page).toHaveTitle('Changelog');
  await expect(page.getByRole('heading', { level: 3 }).first()).toBeVisible();

  // Seen: after a reload nothing is flagged.
  await page.reload();
  await expect(page.getByRole('button', { name: 'What’s new', exact: true })).toBeVisible();
});
