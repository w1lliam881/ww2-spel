import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { factSchema, localizedTextSchema, sourceIdSchema } from '../../src/content/schema';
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

  it('LocalizedText needs an en string and allows sv', () => {
    expect(localizedTextSchema.safeParse({ en: 'a', sv: 'b' }).success).toBe(true);
    expect(localizedTextSchema.safeParse({ sv: 'b' }).success).toBe(false);
  });
});

describe('Confidence rules', () => {
  it('verified needs two distinct sources', () =>
    expectError((b) => {
      pol(b, 'A').population = { value: 1, confidence: 'verified', sources: ['s1'] };
    }, 'polities.A.population'));

  it('the same source listed twice is still one source', () =>
    expectError((b) => {
      pol(b, 'A').population = { value: 1, confidence: 'verified', sources: ['s1', 's1'] };
    }, 'polities.A.population'));

  it('two Wikimedia sources count as one for verified', () =>
    expectError((b) => {
      pol(b, 'A').population = { value: 1, confidence: 'verified', sources: ['wikidata', 'wikipedia-en'] };
    }, 'polities.A.population'));

  it('verified with two non-Wikimedia sources passes', () =>
    expectValid((b) => {
      pol(b, 'A').population = { value: 1, confidence: 'verified', sources: ['s1', 's2'] };
    }));

  it('verified with one Wikimedia and one other source passes', () =>
    expectValid((b) => {
      pol(b, 'A').population = { value: 1, confidence: 'verified', sources: ['wikidata', 's1'] };
    }));

  it('estimated needs a note', () => {
    expectError((b) => {
      pol(b, 'A').population = { value: 1, confidence: 'estimated', sources: ['s1'] };
    }, 'polities.A.population');
    expectError((b) => {
      pol(b, 'A').population = { value: 1, confidence: 'estimated', sources: ['s1'], note: '   ' };
    }, 'polities.A.population');
  });

  it('estimated needs a source', () =>
    expectError((b) => {
      pol(b, 'A').population = { value: 1, confidence: 'estimated', sources: [], note: 'single source; not cross-checked' };
    }, 'polities.A.population'));

  it('unknown requires a null value', () =>
    expectError((b) => {
      pol(b, 'A').population = { value: 5, confidence: 'unknown', sources: [] };
    }, 'polities.A.population'));

  it('a null value requires unknown', () =>
    expectError((b) => {
      pol(b, 'A').population = { value: null, confidence: 'estimated', sources: ['s1'], note: 'n' };
    }, 'polities.A.population'));

  it('unknown with null value is valid for population', () =>
    expectValid((b) => {
      pol(b, 'A').population = { value: null, confidence: 'unknown', sources: [] };
    }));

  it('unknown source id is an error', () =>
    expectError((b) => {
      pol(b, 'A').population = { value: 1, confidence: 'estimated', sources: ['nope'], note: 'n' };
    }, 'polities.A.population'));

  it('unknown source id in a region is an error', () =>
    expectError((b) => {
      b.regions['R_A']!.sources = ['nope'];
    }, 'regions.R_A.sources'));

  it('gameplay needs a value but no sources', () => {
    expectValid((b) => {
      pol(b, 'A').regimeCategory = { value: 'fascist', confidence: 'gameplay', sources: [] };
    });
    expectError((b) => {
      pol(b, 'A').regimeCategory = { value: null, confidence: 'gameplay', sources: [] };
    }, 'polities.A.regimeCategory');
  });

  it('gameplay is the only allowed confidence for regimeCategory', () => {
    for (const confidence of ['verified', 'estimated'] as const) {
      expectError((b) => {
        pol(b, 'A').regimeCategory = { value: 'fascist', confidence, sources: ['s1', 's2'], note: 'n' };
      }, 'polities.A.regimeCategory');
    }
  });

  it('regimeCategory may be unknown with a null value', () =>
    expectValid((b) => {
      pol(b, 'A').regimeCategory = { value: null, confidence: 'unknown', sources: [] };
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
