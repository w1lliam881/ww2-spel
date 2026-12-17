/**
 * Maddison Project Database 2023 → polity `population` and `gdpPerCapita` facts for one year.
 *
 * `importMaddison` is pure: it reads rows already parsed from the MPD table (`countrycode`, `country`,
 * `year`, `gdppc`, `pop`) and maps them through `maddison-map.json` (polity id → MPD country code and a
 * note on how the MPD series may differ from the polity). It never interpolates: a missing row or a
 * missing value gives an `unknown` fact.
 *
 * `npm run research:maddison` reads the "Full data" sheet of the pinned file
 * `data/raw/maddison/mpd2023.xlsx` (checked against its provenance.json first) and writes the 1936
 * facts into every polity file. Polities without an MPD series get `unknown` with a note.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import readXlsxFile from 'read-excel-file/node';
import type { Fact, PolityData, PolityId } from '../../src/content/schema';
import { verifyProvenance } from '../map-pipeline/provenance';

/** One row of the MPD 2023 "Full data" sheet. `pop` is in thousands of persons. */
export type MaddisonRow = { countrycode: string; country: string; year: number; gdppc: number | null; pop: number | null };

/** `extraSources` are sources the border note cites (e.g. a census used to show the series is not in 1936 borders). */
export type MaddisonMap = Record<PolityId, { code: string; borderNote: string; extraSources?: string[] }>;

/** The unit of `gdppc` as the MPD 2023 file's Notes sheet states it ("Real GDP per capita in 2011$"). */
export const MADDISON_GDPPC_UNIT = '2011$ (MPD 2023 real GDP per capita)';
export const MADDISON_SOURCE = 'maddison-2023';

export type MaddisonFacts = { population: Fact<number>; gdpPerCapita: Fact<{ amount: number; unit: string }> };

const unknown = <T>(note: string): Fact<T> => ({ value: null, confidence: 'unknown', sources: [], note });

export function importMaddison(rows: MaddisonRow[], map: MaddisonMap, year: 1936): Record<PolityId, MaddisonFacts> {
  const byCode = new Map<string, MaddisonRow>();
  for (const r of rows) if (r.year === year) byCode.set(r.countrycode, r);

  const out: Record<PolityId, MaddisonFacts> = {};
  for (const [polity, { code, borderNote, extraSources = [] }] of Object.entries(map)) {
    const row = byCode.get(code);
    const missing = `no MPD 2023 value for ${code} in ${year}; not interpolated`;
    const known = <T>(value: T): Fact<T> => ({ value, confidence: 'estimated', sources: [MADDISON_SOURCE, ...extraSources], note: borderNote });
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

const POLITY_DIR = join(ROOT, 'data', 'scenarios', '1936-01-01', 'polities');
const FULL_DATA_HEADER = ['countrycode', 'country', 'region', 'year', 'gdppc', 'pop'];
const NOT_MAPPED = 'no MPD 2023 series is mapped to this polity (tools/research/maddison-map.json)';

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** The rows of the "Full data" sheet; throws if the sheet or its header is not as expected. */
export async function readMaddisonFile(file: string): Promise<MaddisonRow[]> {
  const sheets = await readXlsxFile(file);
  const full = sheets.find((s) => s.sheet === 'Full data');
  if (!full) throw new Error(`${file}: no "Full data" sheet`);
  const [header, ...body] = full.data;
  if (JSON.stringify(header) !== JSON.stringify(FULL_DATA_HEADER)) throw new Error(`${file}: unexpected header ${JSON.stringify(header)}`);
  return body.map((r) => ({ countrycode: String(r[0]), country: String(r[1]), year: Number(r[3]), gdppc: num(r[4]), pop: num(r[5]) }));
}

async function main(): Promise<void> {
  if (!existsSync(MADDISON_FILE)) {
    console.error(`research:maddison: ${MADDISON_FILE} is not present; download it from https://dataverse.nl/api/access/datafile/421302 and record it in provenance.json.`);
    process.exit(1);
  }
  const mismatches = verifyProvenance(dirname(MADDISON_FILE));
  if (mismatches.length > 0) {
    console.error(`research:maddison: provenance mismatch: ${JSON.stringify(mismatches)}`);
    process.exit(1);
  }
  const map = JSON.parse(readFileSync(MADDISON_MAP_FILE, 'utf8')) as MaddisonMap;
  const rows = await readMaddisonFile(MADDISON_FILE);
  const codes = new Set(rows.map((r) => r.countrycode));
  const unknownCodes = Object.entries(map).filter(([, v]) => !codes.has(v.code));
  if (unknownCodes.length > 0) {
    console.error(`research:maddison: codes not in the file: ${unknownCodes.map(([p, v]) => `${p}=${v.code}`).join(', ')}`);
    process.exit(1);
  }
  const facts = importMaddison(rows, map, 1936);
  let known = 0;
  for (const name of readdirSync(POLITY_DIR).filter((f) => f.endsWith('.json')).sort()) {
    const path = join(POLITY_DIR, name);
    const polity = JSON.parse(readFileSync(path, 'utf8')) as PolityData;
    const f = facts[polity.id] ?? { population: unknown<number>(NOT_MAPPED), gdpPerCapita: unknown<{ amount: number; unit: string }>(NOT_MAPPED) };
    polity.population = f.population;
    polity.gdpPerCapita = f.gdpPerCapita;
    known += (f.population.value === null ? 0 : 1) + (f.gdpPerCapita.value === null ? 0 : 1);
    writeFileSync(path, `${JSON.stringify(polity, null, 2)}\n`);
  }
  console.log(`research:maddison: ${Object.keys(map).length} mapped polities, ${known} known values for 1936`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e: unknown) => {
    console.error(e);
    process.exit(1);
  });
}
