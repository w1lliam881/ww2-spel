import { expect, test, type Page } from '@playwright/test';

/** Collects console errors and uncaught page errors for the whole test. */
function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`${msg.text()} [${msg.location().url}]`);
  });
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('response', (res) => {
    if (res.status() >= 400) errors.push(`HTTP ${res.status()} ${res.url()}`);
  });
  return errors;
}

const map = (page: Page) => page.getByRole('group', { name: 'World map' });
const panel = (page: Page) => page.getByRole('complementary', { name: 'Country information' });

test.describe('Stage 1 smoke', () => {
  let errors: string[];

  test.beforeEach(async ({ page }) => {
    errors = trackErrors(page);
    await page.goto('/');
  });

  test.afterEach(() => {
    expect(errors, 'console errors').toEqual([]);
  });

  test('the map renders at least 180 region paths within 5 s', async ({ page }) => {
    await expect
      .poll(() => map(page).locator('path[data-region]').count(), { timeout: 5_000 })
      .toBeGreaterThanOrEqual(180);
  });

  test('every polity is on the map: it owns a drawn region or has a marker', async ({ page }) => {
    await expect(map(page).locator('path[data-region]').first()).toBeVisible();
    const missing = await page.evaluate(async () => {
      const res = await fetch('/generated/1936-01-01/bundle.json');
      const bundle = (await res.json()) as {
        polities: Record<string, unknown>;
        regions: Record<string, { owner: string | null }>;
      };
      const drawn = new Set<string>();
      for (const el of document.querySelectorAll('path[data-region]')) {
        const owner = bundle.regions[el.getAttribute('data-region') ?? '']?.owner;
        if (owner) drawn.add(owner);
      }
      const marked = new Set([...document.querySelectorAll('circle[data-polity]')].map((el) => el.getAttribute('data-polity')));
      return Object.keys(bundle.polities).filter((id) => !drawn.has(id) && !marked.has(id));
    });
    expect(missing).toEqual([]);
  });

  test('searching "poland" and choosing the result shows Warsaw in the info panel', async ({ page }) => {
    await page.getByRole('searchbox', { name: 'Search countries' }).fill('poland');
    await page.getByRole('navigation', { name: 'Countries' }).getByRole('button', { name: 'Poland', exact: true }).click();
    await expect(panel(page).getByRole('heading', { name: 'Poland', level: 2 })).toBeVisible();
    await expect(panel(page)).toContainText('Warsaw');
    await expect(panel(page)).toContainText('1 January 1936 (historical)');
  });

  test('clicking Kenya on the map shows Colony and a disabled Play button', async ({ page }) => {
    await map(page).locator('path[data-region="R_KEN"]').click();
    await expect(panel(page).getByRole('heading', { name: 'Kenya', level: 2 })).toBeVisible();
    await expect(panel(page)).toContainText('Colony');
    await expect(panel(page).getByRole('button', { name: 'Play as Kenya' })).toBeDisabled();
  });

  test("clicking Danzig's marker selects Danzig", async ({ page }) => {
    const marker = map(page).locator('circle[data-polity="DAN"]');
    await expect(marker).toHaveCount(1);
    await expect(marker).toHaveAttribute('aria-label', 'Danzig (small territory)');
    await marker.click();
    await expect(panel(page).getByRole('heading', { name: 'Danzig', level: 2 })).toBeVisible();
    await expect(marker).toHaveClass(/is-selected/);
  });

  test('Play as Poland opens the game on 1 January 1936', async ({ page }) => {
    await page.getByRole('searchbox', { name: 'Search countries' }).fill('poland');
    await page.getByRole('navigation', { name: 'Countries' }).getByRole('button', { name: 'Poland', exact: true }).click();
    await panel(page).getByRole('button', { name: 'Play as Poland' }).click();
    await expect(page.locator('time.top-bar__date')).toHaveText('1 January 1936');
    await expect(page.getByText('Playing as')).toBeVisible();
    // Stage 2 replaced the Stage 1 "Time controls arrive in Stage 2." notice with the time bar.
    const timeBar = page.getByRole('group', { name: 'Game time' });
    await expect(timeBar.getByRole('button', { name: 'Play' })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByText('Time controls arrive in Stage 2.')).toHaveCount(0);
  });

  test('Space toggles pause in a real browser, and Space on the focused play button toggles once', async ({ page }) => {
    await page.getByRole('searchbox', { name: 'Search countries' }).fill('poland');
    await page.getByRole('navigation', { name: 'Countries' }).getByRole('button', { name: 'Poland', exact: true }).click();
    await panel(page).getByRole('button', { name: 'Play as Poland' }).click();
    const play = page.getByRole('group', { name: 'Game time' }).getByRole('button', { name: 'Play' });
    await expect(play).toHaveAttribute('aria-pressed', 'false');
    // Focus on no button, then Space on the page.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('Space');
    await expect(play).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Space');
    await expect(play).toHaveAttribute('aria-pressed', 'false');
    await play.focus();
    await page.keyboard.press('Space');
    await expect(play).toHaveAttribute('aria-pressed', 'true');

    // A mouse click focuses Speed 3; Space then still toggles pause and does not re-activate it.
    const timeBar = page.getByRole('group', { name: 'Game time' });
    await timeBar.getByRole('button', { name: 'Speed 3' }).click();
    await timeBar.getByRole('button', { name: 'Speed 2' }).click();
    await page.keyboard.press('Space');
    await expect(play).toHaveAttribute('aria-pressed', 'false');
    await expect(timeBar.getByRole('button', { name: 'Speed 2' })).toHaveAttribute('aria-pressed', 'true');

    // Closing Saves returns focus to its button; Space toggles pause and does not reopen the dialog.
    await timeBar.getByRole('button', { name: 'Saves' }).click();
    await page.getByRole('dialog', { name: 'Saves' }).getByRole('button', { name: 'Close' }).click();
    await page.keyboard.press('Space');
    await expect(play).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Space on a focused "Change country" toggles pause and keeps the game.
    await page.getByRole('button', { name: 'Change country' }).focus();
    await page.keyboard.press('Space');
    await expect(play).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByText('Playing as')).toBeVisible();
  });
});
