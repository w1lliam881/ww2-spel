import { expect, type Page } from '@playwright/test';

/** Collects console errors, uncaught page errors and HTTP errors for the whole test. */
export function trackErrors(page: Page): string[] {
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

export const panel = (page: Page) => page.getByRole('complementary', { name: 'Country information' });

/** From a freshly loaded page: picks Poland in the list and starts the game. */
export async function startPoland(page: Page): Promise<void> {
  await page.getByRole('searchbox', { name: 'Search countries' }).fill('poland');
  await page.getByRole('navigation', { name: 'Countries' }).getByRole('button', { name: 'Poland', exact: true }).click();
  await panel(page).getByRole('button', { name: 'Play as Poland' }).click();
  await expect(page.getByText('Playing as')).toBeVisible();
}
