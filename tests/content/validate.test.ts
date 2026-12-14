import { describe, expect, it } from 'vitest';
import { parseBundle, validateBundle } from '../../src/content/validate';
import type { ScenarioBundle } from '../../src/content/schema';
import { est, minimalBundle, pol, reg, unknownFact } from './fixtures/minimalBundle';
import { errorPaths, expectError, expectValid, issuesFor } from './helpers';

describe('minimal bundle', () => {
  it('is valid', () => expect(validateBundle(minimalBundle())).toEqual([]));

  it('an empty bundle (no polities, no regions) is valid with zero issues', () => {
    const b = minimalBundle();
    b.polities = {};
    b.regions = {};
    b.sources = {};
    expect(validateBundle(b)).toEqual([]);
  });

  it('polities without any regions give exactly one warning and no error', () => {
    const b = minimalBundle();
    b.regions = {};
    const issues = validateBundle(b);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ severity: 'warning', path: 'regions' });
  });
});

describe('legalStatus and relationships', () => {
  const needOverlord = ['colony', 'protectorate', 'mandate', 'condominium', 'leased_territory', 'integral_part'] as const;
  for (const status of needOverlord) {
    it(`${status} needs at least one overlord relationship`, () =>
      expectError((b) => {
        const c = pol(b, 'C');
        c.legalStatus = est(status);
        c.relationships = [];
      }, 'polities.C.legalStatus'));
    it(`${status} with an overlord relationship is valid`, () =>
      expectValid((b) => {
        pol(b, 'C').legalStatus = est(status);
      }));
  }

  const noOverlord = ['sovereign_state', 'partially_recognised_state', 'unrecognised_state', 'protected_state'] as const;
  for (const status of noOverlord) {
    it(`${status} must not have an overlord relationship`, () =>
      expectError((b) => {
        const c = pol(b, 'C');
        c.legalStatus = est(status);
        c.relationships = [
          { type: 'overlord', with: 'A', fact: est(true) },
          { type: 'external_relations_guided_by', with: 'A', fact: est(true) },
        ];
      }, 'polities.C.legalStatus'));
  }

  it('partially recognised and unrecognised states without overlord are valid', () => {
    expectValid((b) => {
      const c = pol(b, 'C');
      c.legalStatus = est('partially_recognised_state');
      c.relationships = [{ type: 'client_of', with: 'A', fact: est(true) }, { type: 'sovereignty_claimed_by', with: 'B', fact: est(true) }];
    });
    expectValid((b) => {
      const c = pol(b, 'C');
      c.legalStatus = est('unrecognised_state');
      c.relationships = [{ type: 'sovereignty_claimed_by', with: 'A', fact: est(true) }];
    });
  });

  it('protected_state needs external_relations_guided_by or _conducted_by', () => {
    const asProtected = (type?: 'external_relations_guided_by' | 'external_relations_conducted_by' | 'client_of') => (b: ScenarioBundle) => {
      const c = pol(b, 'C');
      c.legalStatus = est('protected_state');
      c.relationships = type ? [{ type, with: 'A', fact: est(true) }] : [];
    };
    expectError(asProtected(), 'polities.C.legalStatus');
    expectError(asProtected('client_of'), 'polities.C.legalStatus');
    expectValid(asProtected('external_relations_guided_by'));
    expectValid(asProtected('external_relations_conducted_by'));
  });

  it('autonomous_regime needs a nominal_authority_of relationship', () => {
    expectError((b) => {
      const c = pol(b, 'C');
      c.legalStatus = est('autonomous_regime');
      c.relationships = [];
    }, 'polities.C.legalStatus');
    expectValid((b) => {
      const c = pol(b, 'C');
      c.legalStatus = est('autonomous_regime');
      c.relationships = [{ type: 'nominal_authority_of', with: 'A', fact: est(true) }];
    });
  });

  it('free_city and international_zone may have no overlord', () => {
    for (const status of ['free_city', 'international_zone'] as const)
      expectValid((b) => {
        const c = pol(b, 'C');
        c.legalStatus = est(status);
        c.relationships = [];
      });
  });

  it('legalStatus may not be unknown or null', () => {
    expectError((b) => {
      pol(b, 'A').legalStatus = unknownFact();
    }, 'polities.A.legalStatus');
  });

  it('deFactoStatus and recognition may be unknown', () =>
    expectValid((b) => {
      pol(b, 'A').deFactoStatus = unknownFact();
      pol(b, 'A').recognition = unknownFact();
    }));

  it('legalStatus, deFactoStatus and recognition follow the Fact rules like any other fact', () => {
    expectError((b) => {
      pol(b, 'A').legalStatus = { value: 'sovereign_state', confidence: 'verified', sources: ['s1'] };
    }, 'polities.A.legalStatus');
    expectError((b) => {
      pol(b, 'A').deFactoStatus = { value: 'independent', confidence: 'estimated', sources: ['s1'] };
    }, 'polities.A.deFactoStatus');
    expectError((b) => {
      pol(b, 'A').recognition = { value: { en: 'x' }, confidence: 'estimated', sources: [], note: 'n' };
    }, 'polities.A.recognition');
    expectError((b) => {
      pol(b, 'A').recognition = { value: { en: 'x' }, confidence: 'unknown', sources: [] };
    }, 'polities.A.recognition');
  });

  it('relationship targets must exist', () =>
    expectError((b) => {
      pol(b, 'C').relationships = [{ type: 'overlord', with: 'ZZ', fact: est(true) }];
    }, 'polities.C.relationships.0'));

  it('a polity must not have a relationship to itself', () =>
    expectError((b) => {
      pol(b, 'A').relationships = [{ type: 'client_of', with: 'A', fact: est(true) }];
    }, 'polities.A.relationships.0'));

  it('relationship fact must have value true', () =>
    expectError((b) => {
      pol(b, 'C').relationships = [{ type: 'overlord', with: 'A', fact: { value: null, confidence: 'unknown', sources: [] } }];
    }, 'polities.C.relationships.0'));

  it('relationship fact must be verified or estimated, not gameplay', () =>
    expectError((b) => {
      pol(b, 'C').relationships = [{ type: 'overlord', with: 'A', fact: { value: true, confidence: 'gameplay', sources: [] } }];
    }, 'polities.C.relationships.0'));

  it('relationship fact follows the normal source rules', () =>
    expectError((b) => {
      pol(b, 'C').relationships = [{ type: 'overlord', with: 'A', fact: { value: true, confidence: 'verified', sources: ['s1'] } }];
    }, 'polities.C.relationships.0'));

  it('overlord relationships must not form a cycle', () => {
    const paths = errorPaths((b) => {
      pol(b, 'A').legalStatus = est('colony');
      pol(b, 'A').relationships = [{ type: 'overlord', with: 'C', fact: est(true) }];
    });
    expect(paths).toContain('polities.A.relationships.0');
    expect(paths).toContain('polities.C.relationships.0');
  });

  it('a longer overlord cycle A -> B -> C -> A is detected', () => {
    const paths = errorPaths((b) => {
      for (const id of ['A', 'B']) pol(b, id).legalStatus = est('colony');
      pol(b, 'A').relationships = [{ type: 'overlord', with: 'B', fact: est(true) }];
      pol(b, 'B').relationships = [{ type: 'overlord', with: 'C', fact: est(true) }];
    });
    expect(paths).toEqual(expect.arrayContaining(['polities.A.relationships.0', 'polities.B.relationships.0', 'polities.C.relationships.0']));
  });

  it('non-overlord relationships may form mutual links without a cycle error', () =>
    expectValid((b) => {
      pol(b, 'A').relationships = [{ type: 'personal_union', with: 'B', fact: est(true) }];
      pol(b, 'B').relationships = [{ type: 'personal_union', with: 'A', fact: est(true) }];
    }));

  it('a disputed or unrecognised legalStatus still validates as playable', () =>
    expectValid((b) => {
      const c = pol(b, 'C');
      c.legalStatus = est('unrecognised_state');
      c.relationships = [{ type: 'sovereignty_claimed_by', with: 'A', fact: est(true) }];
      c.playability = { playable: true, rationale: 'Playable despite lacking recognition' };
    }));

  it('playability.rationale must be non-empty', () => {
    expectError((b) => {
      pol(b, 'A').playability = { playable: true, rationale: '' };
    }, 'polities.A.playability.rationale');
    expectError((b) => {
      pol(b, 'A').playability = { playable: false, rationale: '  ' };
    }, 'polities.A.playability.rationale');
  });
});

describe('identifiers and formats', () => {
  it('polity id must match /^[A-Z][A-Z0-9_]{0,15}$/', () => {
    for (const bad of ['a1', '1A', 'AB-C', 'ABCDEFGHIJKLMNOPQ']) {
      expectError((b) => {
        const p = pol(b, 'A');
        delete b.polities['A'];
        p.id = bad;
        b.polities[bad] = p;
        for (const r of Object.values(b.regions)) if (r.owner === 'A') r.owner = bad;
      }, `polities.${bad}.id`);
    }
  });

  it('a polity key that differs from its id field is an error', () =>
    expectError((b) => {
      pol(b, 'A').id = 'AA';
    }, 'polities.A.id'));

  it('region id must match /^R_[A-Z0-9_]+$/', () =>
    expectError((b) => {
      const r = reg(b, 'R_A');
      delete b.regions['R_A'];
      r.id = 'r_a';
      b.regions['r_a'] = r;
    }, 'regions.r_a.id'));

  it('a region key that differs from its id field is an error', () =>
    expectError((b) => {
      reg(b, 'R_A').id = 'R_Z';
    }, 'regions.R_A.id'));

  it('color must be #rrggbb', () => {
    for (const bad of ['red', '#fff', '#12345g', 'ff0000'])
      expectError((b) => {
        pol(b, 'A').color = bad;
      }, 'polities.A.color');
    expectValid((b) => {
      pol(b, 'A').color = '#0A1b2C';
    });
  });

  it('LocalizedText.en must be non-empty', () => {
    expectError((b) => {
      pol(b, 'A').name = { en: '' };
    }, 'polities.A.name.en');
    expectError((b) => {
      pol(b, 'A').officialName = est({ en: ' ' });
    }, 'polities.A.officialName.value.en');
    expectError((b) => {
      pol(b, 'A').governmentDescription = est({ en: '' });
    }, 'polities.A.governmentDescription.value.en');
    expectError((b) => {
      b.manifest.title = { en: '' };
    }, 'manifest.title.en');
    expectError((b) => {
      reg(b, 'R_A').geoName = { en: '' };
    }, 'regions.R_A.geoName.en');
  });

  it('capital coordinates must be in range', () =>
    expectError((b) => {
      pol(b, 'A').capital = est({ name: { en: 'X' }, lon: 200, lat: 0 });
    }, 'polities.A.capital'));

  it('wikidata id must be a QID', () => {
    expectError((b) => {
      pol(b, 'A').wikidata = 'Q';
    }, 'polities.A.wikidata');
    expectValid((b) => {
      pol(b, 'A').wikidata = 'Q183';
    });
  });
});

describe('regions', () => {
  it('every polity owns at least one region', () =>
    expectError((b) => {
      delete b.regions['R_C'];
    }, 'polities.C'));

  it('region owner, controller and claims must exist', () => {
    expectError((b) => {
      reg(b, 'R_A').owner = 'NOPE';
    }, 'regions.R_A.owner');
    expectError((b) => {
      reg(b, 'R_A').controller = 'NOPE';
    }, 'regions.R_A.controller');
    expectError((b) => {
      reg(b, 'R_A').claims = ['B', 'NOPE'];
    }, 'regions.R_A.claims.1');
  });

  it('null owner, null controller and valid claims are allowed', () =>
    expectValid((b) => {
      const r = reg(b, 'R_B');
      r.kind = 'disputed_zone';
      r.owner = null;
      r.controller = 'A';
      r.claims = ['A', 'B'];
      b.regions['R_B2'] = { ...r, id: 'R_B2', owner: 'B', controller: 'B', claims: [] };
    }));
});

describe('robustness', () => {
  it('validateBundle never throws on odd but typed input', () => {
    const b = minimalBundle();
    pol(b, 'A').relationships = [{ type: 'overlord', with: 'A', fact: { value: true, confidence: 'verified', sources: [] } }];
    pol(b, 'B').capital = { value: null, confidence: 'unknown', sources: [] };
    pol(b, 'B').headOfState = { value: null, confidence: 'unknown', sources: [] };
    reg(b, 'R_A').claims = ['A', 'A'];
    expect(() => validateBundle(b)).not.toThrow();
    expect(issuesFor(() => undefined)).toEqual([]);
  });
});

describe('parseBundle', () => {
  it('accepts a valid bundle round-tripped through JSON', () => {
    const { bundle, issues } = parseBundle(JSON.parse(JSON.stringify(minimalBundle())));
    expect(issues).toEqual([]);
    expect(bundle).toBeDefined();
    expect(validateBundle(bundle!)).toEqual([]);
  });

  it('reports shape errors with dotted paths and returns no bundle', () => {
    const raw = JSON.parse(JSON.stringify(minimalBundle()));
    raw.polities.A.population.confidence = 'certain';
    raw.polities.B.color = 5;
    const { bundle, issues } = parseBundle(raw);
    expect(bundle).toBeUndefined();
    expect(issues.every((i) => i.severity === 'error')).toBe(true);
    const paths = issues.map((i) => i.path);
    expect(paths).toContain('polities.A.population.confidence');
    expect(paths).toContain('polities.B.color');
  });

  it('rejects unexpected keys and non-object input without throwing', () => {
    const raw = JSON.parse(JSON.stringify(minimalBundle()));
    raw.polities.A.colour = '#fff';
    expect(parseBundle(raw).issues.map((i) => i.path)).toContain('polities.A');
    for (const junk of [null, 42, 'x', [], {}]) {
      const r = parseBundle(junk);
      expect(r.bundle).toBeUndefined();
      expect(r.issues.length).toBeGreaterThan(0);
    }
  });

  it('rejects malformed ids at parse time', () => {
    const raw = JSON.parse(JSON.stringify(minimalBundle()));
    raw.polities.A.id = 'lower';
    raw.sources.s1.id = 'Bad';
    const paths = parseBundle(raw).issues.map((i) => i.path);
    expect(paths).toContain('polities.A.id');
    expect(paths).toContain('sources.s1.id');
  });
});
