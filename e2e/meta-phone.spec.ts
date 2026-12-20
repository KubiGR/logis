import { expect, test } from '@playwright/test';
import { custodesTeams, metaResponse, orks } from '../apps/web/src/features/meta/meta-test-data';
import { listJobTotals } from '../apps/web/src/test/sample-data';

// Meta on a phone, signed in as an admin with the fetch queue running: on a narrow screen or with the phone's text made larger,
// every figure (reliable included) stays inside its card, the header's items stay on screen and the
// page never scrolls sideways.
const custodes = { ...orks, faction: 'Adeptus Custodes', players: 150, winRate: 0.52 };
const teams = { ...custodesTeams, topSlots: 120, gap: 0.031 };

for (const width of [320, 360, 375, 412]) {
  for (const textScale of [1, 1.3]) {
    test(`Meta fits a ${width}px phone at ${textScale}× text`, async ({ page }) => {
      await page.route('**/api/auth/me', (route) =>
        route.fulfill({
          json: {
            authRequired: true,
            access: true,
            user: {
              id: 1,
              username: 'admin',
              role: 'admin',
              mustChangePassword: false,
              disabled: false,
              canPair: false,
              ignored: false,
            },
          },
        }),
      );
      await page.route('**/api/fetch-queue', (route) =>
        route.fulfill({
          json: {
            paused: false,
            pausedReason: null,
            pausedUntil: null,
            intervalMs: 5000,
            totals: listJobTotals({ queued: 3, fetching: 1, failed: 0 }),
            estimatedSeconds: 20,
            auto: { enabled: false, jobs: 0, events: 0 },
          },
        }),
      );
      await page.route('**/api/meta*', (route) =>
        route.fulfill({ json: metaResponse({ factions: [custodes, orks], teams: [teams] }) }),
      );
      await page.setViewportSize({ width, height: 900 });
      for (const view of ['archetypes', 'armies']) {
        await page.goto(`/analysis/meta?view=${view}&expanded=Adeptus%20Custodes`);
        await expect(page.getByRole('button', { name: /4 jobs/ })).toBeVisible();
        await expect(page.getByText('What top teams bring', { exact: true })).toBeVisible();
        await page.addStyleTag({
          content: `[class*='figureValue'] { font-size: calc(var(--mantine-font-size-sm) * ${textScale}) !important; }
            [class*='figureLabel'] { font-size: calc(var(--mantine-font-size-xs) * ${textScale}) !important; }`,
        });
        const overflow = await page.evaluate(() => {
          const cards = [...document.querySelectorAll('[role=listitem] [class*=card]')];
          const past = cards.flatMap((card) => {
            const edge = card.getBoundingClientRect().right;
            return [...card.querySelectorAll('[class*=figure]')]
              .filter((figure) => figure.getBoundingClientRect().right > edge + 0.5)
              .map((figure) => (figure as HTMLElement).innerText.replace(/\s+/g, ' '));
          });
          const offscreen = [
            ...document.querySelectorAll('header button, header a, header [class*=Badge]'),
          ]
            .filter((item) => item.getBoundingClientRect().right > window.innerWidth + 0.5)
            .map((item) => item.getAttribute('aria-label') ?? item.textContent);
          return { page: document.documentElement.scrollWidth, past, offscreen };
        });
        expect(overflow.past, `${view}: figures past their card`).toEqual([]);
        expect(overflow.offscreen, `${view}: header items off screen`).toEqual([]);
        expect(overflow.page, `${view}: page width`).toBeLessThanOrEqual(width);
      }
    });
  }
}
