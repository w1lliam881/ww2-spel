/** Stage 2: running time in a real browser, with the real sim worker and the real IndexedDB save store. */
import { expect, test, type Page } from '@playwright/test';
import { panel, startPoland, trackErrors } from './helpers';

const timeBar = (page: Page) => page.getByRole('group', { name: 'Game time' });
const date = (page: Page) => timeBar(page).locator('time');
const playButton = (page: Page) => timeBar(page).getByRole('button', { name: 'Play' });
const populationIn = (page: Page, region: string) =>
  panel(page)
    .getByRole('region', { name: region })
    .getByRole('listitem')
    .filter({ has: page.getByText('Population', { exact: true }) })
    .locator('.fact-value__text');

/** Runs the new game at speed 5 past 1 February 1936, so at least one monthly step has happened, then pauses. */
async function playPastFebruary(page: Page): Promise<void> {
  await timeBar(page).getByRole('button', { name: 'Speed 5' }).click();
  await page.keyboard.press('Space');
  await expect(playButton(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => date(page).getAttribute('datetime'), { timeout: 15_000 }).toMatch(/^1936-(0[2-9]|1[0-2])-/);
  await page.keyboard.press('Space');
  await expect(playButton(page)).toHaveAttribute('aria-pressed', 'false');
}

test.describe('Stage 2 time', () => {
  let errors: string[];

  test.beforeEach(async ({ page }) => {
    errors = trackErrors(page);
    await page.goto('/');
    await startPoland(page);
    await expect(date(page)).toHaveText('1 January 1936');
    await expect(playButton(page)).toHaveAttribute('aria-pressed', 'false');
  });

  test.afterEach(() => {
    expect(errors, 'console errors').toEqual([]);
  });

  test('time runs past 1 February 1936, stands still when paused, and slot 1 brings the date back after a reload', async ({ page }) => {
    await playPastFebruary(page);

    // A snapshot posted just before the worker got "pause" may still arrive: let it land first.
    await page.waitForTimeout(250);
    const paused = await date(page).innerText();
    await page.waitForTimeout(1_000);
    await expect(date(page)).toHaveText(paused);

    await timeBar(page).getByRole('button', { name: 'Saves' }).click();
    const dialog = page.getByRole('dialog', { name: 'Saves' });
    await dialog.getByRole('button', { name: 'Save in Slot 1' }).click();
    // The slot shows the date once the write to IndexedDB has finished.
    await expect(dialog.getByRole('listitem', { name: 'Slot 1' })).toContainText(paused);

    await page.reload();
    await startPoland(page);
    await expect(date(page)).toHaveText('1 January 1936');
    await timeBar(page).getByRole('button', { name: 'Saves' }).click();
    await dialog.getByRole('button', { name: 'Load Slot 1' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(date(page)).toHaveText(paused);
    await expect(playButton(page)).toHaveAttribute('aria-pressed', 'false');
  });

  test('the panel shows a simulated population next to the historical one, and "Why?" cites Maddison', async ({ page }) => {
    await playPastFebruary(page);

    const historical = populationIn(page, '1 January 1936 (historical)');
    const simulated = populationIn(page, 'Now (simulated)');
    await expect(historical).toHaveText(/^\d[\d,]+$/);
    await expect(simulated).toHaveText(/^\d[\d,]+$/);
    await expect(simulated).not.toHaveText(await historical.innerText());

    await panel(page).getByRole('button', { name: 'Why?' }).click();
    const why = panel(page).getByRole('region', { name: 'Why did the population change?' });
    await expect(why).toContainText('Maddison Project Database 2023');
    await expect(why).toContainText('gameplay value');
  });
});
