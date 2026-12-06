/// <reference lib="dom" />

import { expect, test, type Page } from '@playwright/test';

async function offerInstall(page: Page) {
  await page.evaluate(() => {
    // The browser controls install eligibility and its native dialog. Simulate that boundary.
    const event = new Event('beforeinstallprompt', { cancelable: true });
    const prompt = () => {
      document.body.dataset.nativeInstallPrompt = 'opened';
      return Promise.resolve({ outcome: 'dismissed' });
    };
    window.dispatchEvent(Object.assign(event, { prompt }));
  });
}

test.use({ viewport: { width: 390, height: 844 } });

test('offers installation once, even if the page was reloaded before choosing', async ({
  page,
}) => {
  await page.goto('/');
  const install = page.getByRole('button', { name: 'Install as app' });
  await expect(page.getByRole('link', { name: 'Logis' })).toBeVisible();
  await expect(install).toHaveCount(0);
  await offerInstall(page);
  await expect(install).toBeVisible();

  await page.reload();
  await expect(page.getByRole('link', { name: 'Logis' })).toBeVisible();
  await offerInstall(page);
  await expect(install).toHaveCount(0);
});

test('Install as app opens the browser prompt and hides the banner', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Logis' })).toBeVisible();
  await offerInstall(page);

  const install = page.getByRole('button', { name: 'Install as app' });
  await install.click();
  await expect(page.locator('body')).toHaveAttribute('data-native-install-prompt', 'opened');
  await expect(install).toHaveCount(0);
});

test('Dismiss hides the banner without asking the browser to install', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Logis' })).toBeVisible();
  await offerInstall(page);

  const banner = page.getByRole('region', { name: 'Install Logis' });
  await banner.getByRole('button', { name: 'Dismiss' }).click();
  await expect(banner).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveAttribute('data-native-install-prompt');
});
