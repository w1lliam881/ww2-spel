/**
 * Writes the screenshots for the owner review, at deviceScaleFactor 2:
 * the Stage 1 maps (docs/reports/stage1-map-*.png: the whole world and four regional close-ups) and
 * the Stage 2 game in progress (docs/reports/stage2-game.png).
 *
 * Serves the built app (`npm run build` first) with `vite preview` and drives it with Playwright.
 * Run: `npx tsx tools/data/screenshots.ts`. Set PW_CHROMIUM_PATH to use a preinstalled Chromium.
 */
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { preview } from 'vite';

const ROOT = resolve(import.meta.dirname, '../..');
const OUT_DIR = join(ROOT, 'docs', 'reports');
const PORT = 4174;
const VIEWPORT = { width: 1600, height: 1000 };

/** Each close-up frames the union of these regions' on-screen boxes. */
export const VIEWS: { name: string; regions: string[] }[] = [
  { name: 'world', regions: [] },
  { name: 'europe', regions: ['R_IRL', 'R_GBR', 'R_FRA', 'R_SWE', 'R_FIN', 'R_ITA', 'R_GRE', 'R_ROU', 'R_POL'] },
  { name: 'east-asia', regions: ['R_JPN', 'R_MAN', 'R_CHN', 'R_XIN', 'R_KOR', 'R_TWN', 'R_MNG', 'R_PHI', 'R_SIA'] },
  { name: 'africa', regions: ['R_MAR', 'R_SWA', 'R_BAS', 'R_SOM', 'R_EGY', 'R_AOF', 'R_MOZ'] },
  { name: 'middle-east', regions: ['R_TUR', 'R_EGY', 'R_IRN', 'R_SAU', 'R_YEM', 'R_OMA', 'R_IRQ'] },
];

type Box = { x: number; y: number; width: number; height: number };

async function unionBox(page: Page, regions: string[]): Promise<Box> {
  return page.evaluate((ids) => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const id of ids) {
      const el = document.querySelector(`path[data-region="${id}"]`);
      if (!el) throw new Error(`region ${id} not on the map`);
      const r = el.getBoundingClientRect();
      x0 = Math.min(x0, r.left);
      y0 = Math.min(y0, r.top);
      x1 = Math.max(x1, r.right);
      y1 = Math.max(y1, r.bottom);
    }
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }, regions);
}

/** Zooms (wheel steps at the target centre) and pans (drag) so the regions fill the map. */
async function frame(page: Page, regions: string[]): Promise<void> {
  const svgBox = await page.locator('.world-map__svg').boundingBox();
  const footer = await page.locator('.world-map__attribution').boundingBox();
  if (!svgBox) throw new Error('map not visible');
  // The attribution line overlays the bottom of the map; frame the part above it.
  const mapBox = { ...svgBox, height: footer ? Math.min(svgBox.height, footer.y - svgBox.y) : svgBox.height };
  const centre = { x: mapBox.x + mapBox.width / 2, y: mapBox.y + mapBox.height / 2 };
  for (let step = 0; step < 40; step++) {
    const box = await unionBox(page, regions);
    const k = 0.92 * Math.min(mapBox.width / box.width, mapBox.height / box.height);
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const off = Math.hypot(from.x - centre.x, from.y - centre.y);
    if (Math.abs(Math.log2(k)) < 0.05 && off < 4) return;
    if (Math.abs(Math.log2(k)) >= 0.05) {
      // d3-zoom: scale *= 2 ** (-deltaY * 0.002) for pixel-mode wheel events; take small steps.
      await page.mouse.move(Math.min(Math.max(from.x, mapBox.x + 1), mapBox.x + mapBox.width - 1), Math.min(Math.max(from.y, mapBox.y + 1), mapBox.y + mapBox.height - 1));
      await page.mouse.wheel(0, -Math.max(-1, Math.min(1, Math.log2(k))) / 0.002);
      await page.waitForTimeout(80);
    } else {
      // Pan: drag starting at the map centre by the offset of the target centre.
      await page.mouse.move(centre.x, centre.y);
      await page.mouse.down();
      await page.mouse.move(centre.x + (centre.x - from.x), centre.y + (centre.y - from.y), { steps: 10 });
      await page.mouse.up();
      await page.waitForTimeout(80);
      const after = await unionBox(page, regions);
      // translateExtent can stop the pan at the map edge; accept the closest frame then.
      if (Math.hypot(after.x - box.x, after.y - box.y) < 1) return;
    }
  }
}

/**
 * Poland about a month into a game at speed 5, paused, with the info panel and "Why?" open.
 * The exact day varies from run to run, since it depends on when the pause lands.
 */
async function gameShot(page: Page): Promise<void> {
  await page.goto(`http://localhost:${PORT}/`);
  await page.getByRole('searchbox', { name: 'Search countries' }).fill('poland');
  await page.getByRole('navigation', { name: 'Countries' }).getByRole('button', { name: 'Poland', exact: true }).click();
  await page.getByRole('button', { name: 'Play as Poland' }).click();
  await page.locator('path[data-region]').nth(179).waitFor();
  const timeBar = page.getByRole('group', { name: 'Game time' });
  await timeBar.getByRole('button', { name: 'Speed 5' }).click();
  await page.keyboard.press('Space');
  await page.waitForFunction(() => (document.querySelector('.time-bar time')?.getAttribute('datetime') ?? '') >= '1936-02-01');
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Why?' }).click();
  // No focus ring or tooltip in the picture.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.mouse.move(1, 1);
  await page.waitForTimeout(250);
  const file = join(OUT_DIR, 'stage2-game.png');
  await page.screenshot({ path: file });
  console.log(`wrote ${file}`);
}

async function main(): Promise<void> {
  if (!existsSync(join(ROOT, 'dist', 'index.html'))) throw new Error('dist/ missing: run `npm run build` first');
  mkdirSync(OUT_DIR, { recursive: true });
  const server = await preview({ root: ROOT, logLevel: 'warn', preview: { port: PORT, strictPort: true } });
  const chromiumPath = process.env.PW_CHROMIUM_PATH;
  const browser = await chromium.launch(chromiumPath && existsSync(chromiumPath) ? { executablePath: chromiumPath } : {});
  try {
    for (const view of VIEWS) {
      const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 2 });
      await page.goto(`http://localhost:${PORT}/`);
      await page.locator('path[data-region]').nth(179).waitFor();
      if (view.regions.length > 0) await frame(page, view.regions);
      // Move off the map so no tooltip or hover outline shows, and drop any selection a drag made.
      await page.mouse.move(1, 1);
      await page.waitForTimeout(150);
      const file = join(OUT_DIR, `stage1-map-${view.name}.png`);
      if (view.regions.length > 0) {
        await page.locator('.world-map').screenshot({ path: file });
      } else {
        // The map pane is taller than the projection, so the whole world sits in a band of sea:
        // crop to the land plus a margin.
        const svg = await page.locator('.world-map__svg').boundingBox();
        const land = await page.evaluate(() => {
          let y0 = Infinity;
          let y1 = -Infinity;
          for (const el of document.querySelectorAll('path[data-region]')) {
            const r = el.getBoundingClientRect();
            y0 = Math.min(y0, r.top);
            y1 = Math.max(y1, r.bottom);
          }
          return { y0, y1 };
        });
        if (!svg) throw new Error('map not visible');
        const top = Math.max(svg.y, land.y0 - 16);
        const bottom = Math.min(svg.y + svg.height, land.y1 + 16);
        await page.screenshot({ path: file, clip: { x: svg.x, y: top, width: svg.width, height: bottom - top } });
      }
      console.log(`wrote ${file}`);
      await page.close();
    }
    const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 2 });
    await gameShot(page);
    await page.close();
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
