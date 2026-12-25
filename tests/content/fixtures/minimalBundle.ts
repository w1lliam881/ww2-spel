import type { Fact, PolityData, PolityId, RegionData, ScenarioBundle, Source } from '../../../src/content/schema';

const NOTE = 'single source; not cross-checked';

/** An estimated fact backed by the fixture source `s1`. */
export function est<T>(value: T): Fact<T> {
  return { value, confidence: 'estimated', sources: ['s1'], note: NOTE };
}

export function unknownFact<T>(): Fact<T> {
  return { value: null, confidence: 'unknown', sources: [] };
}

function polity(id: PolityId, legalStatus: PolityData['legalStatus']['value'], color: string): PolityData {
  return {
    id,
    name: { en: `Polity ${id}` },
    aliases: [],
    officialName: est({ en: `Official ${id}` }),
    legalStatus: est(legalStatus),
    deFactoStatus: est('independent'),
    recognition: est({ en: 'Widely recognised' }),
    relationships: [],
    playability: { playable: true, rationale: 'Test polity' },
    area: 'europe',
    color,
    capital: est({ name: { en: `Capital ${id}` }, lon: 10, lat: 50 }),
    headOfState: est({ name: 'Head', title: { en: 'President' } }),
    headOfGovernment: est({ name: 'Chief', title: { en: 'Prime Minister' } }),
    governmentDescription: est({ en: 'A government' }),
    regimeCategory: { value: 'authoritarian', confidence: 'gameplay', sources: [] },
    population: est(1000000),
    populationGrowth: est({ annualPpm: 8000, fromYear: 1930 as const, toYear: 1936 as const }),
    gdpPerCapita: est({ amount: 3000, unit: '1990 international dollars' }),
  };
}

function region(id: string, owner: PolityId): RegionData {
  return {
    id,
    kind: 'territory',
    owner,
    controller: owner,
    claims: [],
    boundaryBasis: 'approximate',
    sources: ['s1'],
  };
}

function source(id: string, kind: Source['kind'], redistributed: boolean): Source {
  return {
    id,
    title: `Source ${id}`,
    kind,
    redistributed,
    ...(redistributed
      ? {
          license: {
            name: 'CC0 1.0',
            url: 'https://example.org/license',
            verifiedOn: '2026-12-14',
            evidence: 'Released into the public domain.',
            commercialUse: 'allowed' as const,
          },
        }
      : {}),
  };
}

/** Two sovereign states A and B, a colony C of A, one region each, and five sources. */
export function minimalBundle(): ScenarioBundle {
  const c = polity('CCC', 'colony', '#33aa33');
  c.deFactoStatus = est('dependent');
  c.relationships = [{ type: 'overlord', with: 'AAA', fact: est(true) }];
  return {
    manifest: { id: '1936-01-01', startDate: '1936-01-01', dataVersion: '0.1.0', title: { en: 'January 1936' } },
    sources: {
      s1: source('s1', 'reference', false),
      s2: source('s2', 'scholarly', false),
      s3: source('s3', 'dataset', true),
      wikidata: source('wikidata', 'wikimedia', true),
      'wikipedia-en': source('wikipedia-en', 'wikimedia', false),
    },
    polities: { AAA: polity('AAA', 'sovereign_state', '#aa3333'), BBB: polity('BBB', 'sovereign_state', '#3333aa'), CCC: c },
    regions: { R_A: region('R_A', 'AAA'), R_B: region('R_B', 'BBB'), R_C: region('R_C', 'CCC') },
    topology: null,
  };
}

/** Non-throwing lookup so tests can mutate with `noUncheckedIndexedAccess` enabled. */
export function pol(b: ScenarioBundle, id: PolityId): PolityData {
  const p = b.polities[id];
  if (!p) throw new Error(`fixture has no polity ${id}`);
  return p;
}

export function reg(b: ScenarioBundle, id: string): RegionData {
  const r = b.regions[id];
  if (!r) throw new Error(`fixture has no region ${id}`);
  return r;
}

export function src(b: ScenarioBundle, id: string): Source {
  const s = b.sources[id];
  if (!s) throw new Error(`fixture has no source ${id}`);
  return s;
}
