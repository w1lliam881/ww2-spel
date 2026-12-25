import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { factSchema, localizedTextSchema, polityDataSchema, sourceIdSchema, sourceSchema } from '../../src/content/schema';
import type { Fact, ScenarioBundle } from '../../src/content/schema';
import { validateBundle } from '../../src/content/validate';
import { minimalBundle, pol, src } from './fixtures/minimalBundle';
import { errorPaths, expectError, expectValid } from './helpers';

describe('Fact schema shape', () => {
  const numberFact = factSchema(z.number());

  it('accepts a well-formed fact and a null-valued fact', () => {
    expect(numberFact.safeParse({ value: 1, confidence: 'estimated', sources: ['s1'], note: 'n' }).success).toBe(true);
    expect(numberFact.safeParse({ value: null, confidence: 'unknown', sources: [] }).success).toBe(true);
  });

  it('rejects unknown confidence, wrong value type and extra keys', () => {
    expect(numberFact.safeParse({ value: 1, confidence: 'certain', sources: [] }).success).toBe(false);
    expect(numberFact.safeParse({ value: 'x', confidence: 'estimated', sources: [] }).success).toBe(false);
    expect(numberFact.safeParse({ value: 1, confidence: 'estimated', sources: [], extra: 1 }).success).toBe(false);
  });

  it('source ids follow /^[a-z0-9][a-z0-9-]*$/', () => {
    expect(sourceIdSchema.safeParse('maddison-2023').success).toBe(true);
    for (const bad of ['', 'Wiki', '-x', 'a_b', 'a b']) expect(sourceIdSchema.safeParse(bad).success).toBe(false);
  });

  it('a source may record the date it was accessed, as YYYY-MM-DD (ruling R33)', () => {
    const base = { id: 'wp-x', title: 'X', kind: 'wikimedia', redistributed: false };
    expect(sourceSchema.safeParse({ ...base, accessed: '2026-12-15' }).success).toBe(true);
    expect(sourceSchema.safeParse(base).success).toBe(true);
    for (const bad of ['15 December 2026', '2026-12-5', '', '2026-13-45', '2026-02-30', '2026-00-10']) expect(sourceSchema.safeParse({ ...base, accessed: bad }).success).toBe(false);
  });

  it('LocalizedText needs an en string and allows sv', () => {
    expect(localizedTextSchema.safeParse({ en: 'a', sv: 'b' }).success).toBe(true);
    expect(localizedTextSchema.safeParse({ sv: 'b' }).success).toBe(false);
  });
});

describe('Confidence rules', () => {
  it('verified needs two distinct sources', () =>
    expectError((b) => {
      pol(b, 'AAA').population = { value: 1, confidence: 'verified', sources: ['s1'] };
    }, 'polities.AAA.population', 'independent'));

  it('the same source listed twice is still one source', () =>
    expectError((b) => {
      pol(b, 'AAA').population = { value: 1, confidence: 'verified', sources: ['s1', 's1'] };
    }, 'polities.AAA.population'));

  it('two Wikimedia sources count as one for verified', () =>
    expectError((b) => {
      pol(b, 'AAA').population = { value: 1, confidence: 'verified', sources: ['wikidata', 'wikipedia-en'] };
    }, 'polities.AAA.population', 'count as one'));

  it('verified with two non-Wikimedia sources passes', () =>
    expectValid((b) => {
      pol(b, 'AAA').population = { value: 1, confidence: 'verified', sources: ['s1', 's2'] };
    }));

  it('verified with one Wikimedia and one other source passes', () =>
    expectValid((b) => {
      pol(b, 'AAA').population = { value: 1, confidence: 'verified', sources: ['wikidata', 's1'] };
    }));

  it('estimated needs a note', () => {
    expectError((b) => {
      pol(b, 'AAA').population = { value: 1, confidence: 'estimated', sources: ['s1'] };
    }, 'polities.AAA.population');
    expectError((b) => {
      pol(b, 'AAA').population = { value: 1, confidence: 'estimated', sources: ['s1'], note: '   ' };
    }, 'polities.AAA.population');
  });

  it('estimated needs a source', () =>
    expectError((b) => {
      pol(b, 'AAA').population = { value: 1, confidence: 'estimated', sources: [], note: 'single source; not cross-checked' };
    }, 'polities.AAA.population'));

  it('unknown requires a null value', () =>
    expectError((b) => {
      pol(b, 'AAA').population = { value: 5, confidence: 'unknown', sources: [] };
    }, 'polities.AAA.population', 'requires value null'));

  it('a null value requires unknown', () =>
    expectError((b) => {
      pol(b, 'AAA').population = { value: null, confidence: 'estimated', sources: ['s1'], note: 'n' };
    }, 'polities.AAA.population', 'null value requires'));

  it('unknown with null value is valid for population', () =>
    expectValid((b) => {
      pol(b, 'AAA').population = { value: null, confidence: 'unknown', sources: [] };
    }));

  it('unknown source id is an error', () =>
    expectError((b) => {
      pol(b, 'AAA').population = { value: 1, confidence: 'estimated', sources: ['nope'], note: 'n' };
    }, 'polities.AAA.population', 'unknown source'));

  it('unknown source id in a region is an error', () =>
    expectError((b) => {
      b.regions['R_A']!.sources = ['nope'];
    }, 'regions.R_A.sources'));

  it('gameplay needs a value but no sources', () => {
    expectValid((b) => {
      pol(b, 'AAA').regimeCategory = { value: 'fascist', confidence: 'gameplay', sources: [] };
    });
    expectError((b) => {
      pol(b, 'AAA').regimeCategory = { value: null, confidence: 'gameplay', sources: [] };
    }, 'polities.AAA.regimeCategory');
  });

  it('gameplay is the only allowed confidence for regimeCategory', () => {
    for (const confidence of ['verified', 'estimated'] as const) {
      expectError((b) => {
        pol(b, 'AAA').regimeCategory = { value: 'fascist', confidence, sources: ['s1', 's2'], note: 'n' };
      }, 'polities.AAA.regimeCategory');
    }
  });

  it('regimeCategory may be unknown with a null value', () =>
    expectValid((b) => {
      pol(b, 'AAA').regimeCategory = { value: null, confidence: 'unknown', sources: [] };
    }));

  it('redistributed source must have commercialUse allowed', () => {
    expectError((b) => {
      src(b, 's3').license = { ...src(b, 's3').license!, commercialUse: 'unclear' };
    }, 'sources.s3.license');
    expectError((b) => {
      src(b, 's3').license = { ...src(b, 's3').license!, commercialUse: 'not_allowed' };
    }, 'sources.s3.license');
  });

  it('redistributed source without any license is an error', () =>
    expectError((b) => {
      delete src(b, 's3').license;
    }, 'sources.s3.license'));

  it('a non-redistributed source may have an unclear license', () =>
    expectValid((b) => {
      src(b, 's1').license = {
        name: 'Unknown',
        url: 'https://example.org',
        verifiedOn: '2026-12-14',
        evidence: 'No license stated',
        commercialUse: 'unclear',
      };
    }));

  it('a source record key must match the source id', () =>
    expectError((b) => {
      src(b, 's1').id = 's9';
    }, 'sources.s1.id'));

  it('source id format violations are errors', () =>
    expectError((b) => {
      const s = src(b, 's1');
      delete b.sources['s1'];
      s.id = 'Bad_Id';
      b.sources['Bad_Id'] = s;
    }, 'sources.Bad_Id.id'));

  it('validateBundle does not throw and reports nothing for a valid bundle', () => {
    expect(validateBundle(minimalBundle())).toEqual([]);
    expect(errorPaths(() => undefined)).toEqual([]);
  });
});

describe('Fact rules apply to every Fact field', () => {
  type Mutator = (b: ScenarioBundle, fact: Fact<unknown>) => void;
  const polityFactFields = [
    'officialName',
    'legalStatus',
    'deFactoStatus',
    'recognition',
    'capital',
    'headOfState',
    'headOfGovernment',
    'governmentDescription',
    'regimeCategory',
    'population',
    'populationGrowth',
    'gdpPerCapita',
  ] as const;

  const get = (b: ScenarioBundle, field: (typeof polityFactFields)[number]) => pol(b, 'AAA')[field] as Fact<unknown>;
  const set = (b: ScenarioBundle, field: (typeof polityFactFields)[number], f: Fact<unknown>) => {
    (pol(b, 'AAA') as Record<string, unknown>)[field] = f;
  };

  it('the table covers exactly the Fact fields of PolityData', () => {
    const isFact = (v: unknown) => typeof v === 'object' && v !== null && 'confidence' in v && 'sources' in v;
    const actual = Object.entries(pol(minimalBundle(), 'AAA'))
      .filter(([, v]) => isFact(v))
      .map(([k]) => k)
      .sort();
    expect(actual).toEqual([...polityFactFields].sort());
  });

  const violations: [string, Mutator][] = [
    ['verified with a single source', (_b, f) => Object.assign(f, { confidence: 'verified', sources: ['s1'] })],
    ['unknown with a value', (_b, f) => Object.assign(f, { confidence: 'unknown', sources: [] })],
    ['null value with estimated confidence', (_b, f) => Object.assign(f, { value: null })],
    ['estimated without a note', (_b, f) => {
        f.confidence = 'estimated';
        delete f.note;
      }],
    ['an unknown source id', (_b, f) => Object.assign(f, { sources: ['nope'] })],
  ];

  for (const field of polityFactFields) {
    for (const [label, mutator] of violations) {
      it(`${field}: ${label} is an error at polities.AAA.${field}`, () =>
        expectError((b) => {
          const f = { ...get(b, field) };
          mutator(b, f);
          set(b, field, f);
        }, `polities.AAA.${field}`));
    }
    if (field !== 'regimeCategory') {
      it(`${field}: gameplay confidence is rejected (only regimeCategory may be gameplay)`, () =>
        expectError(
          (b) => set(b, field, { ...get(b, field), confidence: 'gameplay', sources: [], note: undefined }),
          `polities.AAA.${field}`,
          'gameplay',
        ));
    }
  }

  const relViolations: [string, Fact<true>][] = [
    ['verified with a single source', { value: true, confidence: 'verified', sources: ['s1'] }],
    ['estimated without a note', { value: true, confidence: 'estimated', sources: ['s1'] }],
    ['an unknown source id', { value: true, confidence: 'estimated', sources: ['nope'], note: 'n' }],
    ['gameplay confidence', { value: true, confidence: 'gameplay', sources: [] }],
    ['unknown confidence with a null value', { value: null, confidence: 'unknown', sources: [] }],
  ];
  for (const [label, fact] of relViolations) {
    it(`relationship fact: ${label} is an error at polities.CCC.relationships.0`, () =>
      expectError((b) => {
        pol(b, 'CCC').relationships = [{ type: 'overlord', with: 'AAA', fact }];
      }, 'polities.CCC.relationships.0'));
  }

  it('unknown confidence with null value stays valid for non-status fields', () =>
    expectValid((b) => set(b, 'population', { value: null, confidence: 'unknown', sources: [] })));
});

describe('populationGrowth shape', () => {
  const growth = polityDataSchema.shape.populationGrowth;
  const fact = (value: unknown) => ({ value, confidence: 'estimated', sources: ['s1'], note: 'n' });

  it('takes an integer annualPpm over 1930 to 1936', () => {
    expect(growth.safeParse(fact({ annualPpm: -1200, fromYear: 1930, toYear: 1936 })).success).toBe(true);
    expect(growth.safeParse({ value: null, confidence: 'unknown', sources: [] }).success).toBe(true);
  });

  it('rejects a fractional rate, another window and extra keys', () => {
    expect(growth.safeParse(fact({ annualPpm: 10.5, fromYear: 1930, toYear: 1936 })).success).toBe(false);
    expect(growth.safeParse(fact({ annualPpm: 10, fromYear: 1929, toYear: 1936 })).success).toBe(false);
    expect(growth.safeParse(fact({ annualPpm: 10, fromYear: 1930, toYear: 1936, x: 1 })).success).toBe(false);
  });
});
