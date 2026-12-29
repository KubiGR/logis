/// <reference lib="dom" />

import { expect, test, type Page } from '@playwright/test';

const UPDATE_PATH = '/app-version.json';
const NEW_VERSION = { version: 'ce0808ac-c5c8-4aeb-adb7-89fa7ce67fe5' };

async function returnToForeground(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query) => {
      const match = matchMedia(query);
      if (query === '(display-mode: standalone)') {
        Object.defineProperty(match, 'matches', { value: true });
      }
      return match;
    };
  });
});

test('reloads the same URL on foreground return when a newer build is available', async ({
  page,
}) => {
  await page.route(UPDATE_PATH, (route) => route.fulfill({ json: NEW_VERSION }));
  await page.goto('/mathhammer');
  await expect(page.getByRole('heading', { name: 'Mathhammer' })).toBeVisible();

  const reloaded = page.waitForEvent('framenavigated', {
    predicate: (frame) => frame === page.mainFrame(),
    timeout: 5000,
  });
  await returnToForeground(page);
  expect(new URL((await reloaded).url()).pathname).toBe('/mathhammer');
});

test('keeps the document open when the installed app already has the deployed build', async ({
  page,
}) => {
  await page.goto('/mathhammer');
  await expect(page.getByRole('heading', { name: 'Mathhammer' })).toBeVisible();
  await page.getByRole('tab', { name: '2. Defender' }).click();

  const checked = page.waitForResponse(
    (response) => new URL(response.url()).pathname === UPDATE_PATH,
  );
  await returnToForeground(page);
  expect((await checked).headers()['cache-control']).toBe('no-store');
  await expect(page.getByRole('tab', { name: '2. Defender' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByRole('dialog', { name: 'Update available' })).toHaveCount(0);
});

test('protects a feedback draft and lets the user choose when to reload', async ({ page }) => {
  await page.route(UPDATE_PATH, (route) => route.fulfill({ json: NEW_VERSION }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Report a bug or idea' }).click();
  const draft = page.getByRole('textbox', { name: 'What went wrong?' });
  await draft.fill('An unsent report');

  await returnToForeground(page);
  const update = page.getByRole('dialog', { name: 'Update available' });
  await expect(update).toBeVisible();
  await update.getByRole('button', { name: 'Keep working' }).click();
  await expect(update).toHaveCount(0);
  await expect(draft).toHaveValue('An unsent report');

  await returnToForeground(page);
  await expect(update).toBeVisible();
  const reloaded = page.waitForEvent('framenavigated', {
    predicate: (frame) => frame === page.mainFrame(),
    timeout: 5000,
  });
  await update.getByRole('button', { name: 'Reload' }).click();
  await reloaded;
});

test('keeps unsaved Mathhammer changes after the app returns to the foreground', async ({
  page,
}) => {
  await page.route(UPDATE_PATH, (route) => route.fulfill({ json: NEW_VERSION }));
  await page.goto('/mathhammer');
  await page.getByRole('tab', { name: '2. Defender' }).click();
  await page.getByRole('button', { name: 'Enter a target by hand' }).click();
  const toughness = page.getByLabel('T', { exact: true });
  await toughness.fill('7');

  await returnToForeground(page);
  const update = page.getByRole('dialog', { name: 'Update available' });
  await update.getByRole('button', { name: 'Keep working' }).click();
  await expect(toughness).toHaveValue('7');
});
