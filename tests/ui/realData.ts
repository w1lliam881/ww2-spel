import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PolityData, ScenarioBundle, Source } from '../../src/content/schema';
import { minimalBundle } from '../content/fixtures/minimalBundle';

const DATA = join(__dirname, '..', '..', 'data');

/** A polity exactly as committed in data/scenarios/1936-01-01/polities. */
export function realPolity(id: string): PolityData {
  return JSON.parse(readFileSync(join(DATA, 'scenarios', '1936-01-01', 'polities', `${id}.json`), 'utf8')) as PolityData;
}

export function realSources(): Record<string, Source> {
  return JSON.parse(readFileSync(join(DATA, 'sources.json'), 'utf8')) as Record<string, Source>;
}

/** The minimal fixture with the real sources and the given real polities added (regions untouched). */
export function bundleWithReal(ids: string[]): ScenarioBundle {
  const b = minimalBundle();
  b.sources = { ...b.sources, ...realSources() };
  for (const id of ids) b.polities[id] = realPolity(id);
  return b;
}
