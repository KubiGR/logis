import { expect, test } from '@playwright/test';

const details = {
  failures: [
    {
      code: 'BCP_AUTH',
      final: false,
      count: 1,
      jobs: [
        {
          id: 1,
          kind: 'list',
          eventId: 'EVT1',
          eventName: 'Sample League',
          playerName: 'Ada Archer',
          round: null,
          roundLabel: null,
          error: 'BCP refused access to /v1/armylists/LS-ADA (HTTP 403).',
          attempts: 3,
          failedAt: '2026-12-24T14:04:00.000Z',
        },
      ],
    },
  ],
  next: [],
};

for (const width of [1600, 1280, 390]) {
  test(`a failure group's Retry label is not cut off at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/api/fetch-queue/details', (route) => route.fulfill({ json: details }));
    await page.goto('/queue');

    const retry = page.getByRole('button', { name: 'Retry Access refused' });
    await expect(retry).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const clipped = await retry.evaluate((button) =>
      [button, ...button.querySelectorAll('*')].some(
        (el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline',
      ),
    );
    expect(clipped).toBe(false);
  });
}
