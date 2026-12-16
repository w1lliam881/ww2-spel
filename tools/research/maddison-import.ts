/**
 * Maddison Project Database 2023 → polity `population` and `gdpPerCapita` facts for one year.
 *
 * `importMaddison` is pure: it reads rows already parsed from the MPD table (`countrycode`, `country`,
 * `year`, `gdppc`, `pop`) and maps them through `maddison-map.json` (polity id → MPD country code and a
 * note on how the MPD series' borders differ from the polity). It never interpolates: a missing row
 * or a missing value gives an `unknown` fact.
 *
 * `npm run research:maddison` applies the import to the polity files. It needs the pinned file
 * `data/raw/maddison/mpd2023.xlsx` (with its provenance.json). That file is downloaded from the link on
 * the rug.nl release page, which points to dataverse.nl; on 2026-12-16 that host was not reachable
 * from the research environment, so the file is not in the repository yet and the command stops
 * with a message instead of working around the block.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Fact, PolityId } from '../../src/content/schema';

/** One row of the MPD 2023 "Full data" sheet. `pop` is in thousands of persons. */
export type MaddisonRow = { countrycode: string; country: string; year: number; gdppc: number | null; pop: number | null };

export type MaddisonMap = Record<PolityId, { code: string; borderNote: string }>;

/** The unit of `gdppc` as the MPD 2023 documentation states it (real GDP per capita, 2011 prices). */
export const MADDISON_GDPPC_UNIT = '2011 international dollars (PPP)';
export const MADDISON_SOURCE = 'maddison-2023';

export type MaddisonFacts = { population: Fact<number>; gdpPerCapita: Fact<{ amount: number; unit: string }> };

const unknown = <T>(note: string): Fact<T> => ({ value: null, confidence: 'unknown', sources: [], note });

export function importMaddison(rows: MaddisonRow[], map: MaddisonMap, year: 1936): Record<PolityId, MaddisonFacts> {
  const byCode = new Map<string, MaddisonRow>();
  for (const r of rows) if (r.year === year) byCode.set(r.countrycode, r);

  const out: Record<PolityId, MaddisonFacts> = {};
  for (const [polity, { code, borderNote }] of Object.entries(map)) {
    const row = byCode.get(code);
    const missing = `no MPD 2023 value for ${code} in ${year}; not interpolated`;
    const known = <T>(value: T): Fact<T> => ({ value, confidence: 'estimated', sources: [MADDISON_SOURCE], note: borderNote });
    out[polity] = {
      population: row && typeof row.pop === 'number' && Number.isFinite(row.pop) ? known(Math.round(row.pop * 1000)) : unknown(missing),
      gdpPerCapita:
        row && typeof row.gdppc === 'number' && Number.isFinite(row.gdppc) ? known({ amount: row.gdppc, unit: MADDISON_GDPPC_UNIT }) : unknown(missing),
    };
  }
  return out;
}

const ROOT = resolve(import.meta.dirname, '../..');
export const MADDISON_FILE = join(ROOT, 'data', 'raw', 'maddison', 'mpd2023.xlsx');
export const MADDISON_MAP_FILE = join(ROOT, 'tools', 'research', 'maddison-map.json');

function main(): void {
  if (!existsSync(MADDISON_FILE)) {
    console.error(
      [
        `research:maddison: ${MADDISON_FILE} is not present.`,
        'The MPD 2023 file is linked from https://www.rug.nl/ggdc/historicaldevelopment/maddison/releases/maddison-project-database-2023',
        'and served by dataverse.nl (https://dataverse.nl/api/access/datafile/421302), which this environment may not reach.',
        'Ask the owner to allow dataverse.nl, download the file once, record it in data/raw/maddison/provenance.json, then re-run.',
        'Population and GDP per capita stay unknown until then.',
      ].join('\n'),
    );
    process.exit(1);
  }
  // The map is read here so a malformed map fails loudly even before the reader exists.
  JSON.parse(readFileSync(MADDISON_MAP_FILE, 'utf8')) as MaddisonMap;
  console.error('research:maddison: the xlsx reader is added together with the pinned file (see the Task 8 report).');
  process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
