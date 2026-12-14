import { describe, expect, it } from 'vitest';
import { parseBundle, validateBundle } from '../../src/content/validate';
import type { ScenarioBundle } from '../../src/content/schema';
import { est, minimalBundle, pol, reg, unknownFact } from './fixtures/minimalBundle';
import { errorPaths, expectError, expectValid } from './helpers';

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
        const c = pol(b, 'CCC');
        c.legalStatus = est(status);
        c.relationships = [];
      }, 'polities.CCC.legalStatus'));
    it(`${status} with an overlord relationship is valid`, () =>
      expectValid((b) => {
        pol(b, 'CCC').legalStatus = est(status);
      }));
  }

  const noOverlord = ['sovereign_state', 'partially_recognised_state', 'unrecognised_state', 'protected_state'] as const;
  for (const status of noOverlord) {
    it(`${status} must not have an overlord relationship`, () =>
      expectError((b) => {
        const c = pol(b, 'CCC');
        c.legalStatus = est(status);
        c.relationships = [
          { type: 'overlord', with: 'AAA', fact: est(true) },
          { type: 'external_relations_guided_by', with: 'AAA', fact: est(true) },
        ];
      }, 'polities.CCC.legalStatus'));
  }

  it('partially recognised and unrecognised states without overlord are valid', () => {
    expectValid((b) => {
      const c = pol(b, 'CCC');
      c.legalStatus = est('partially_recognised_state');
      c.relationships = [{ type: 'client_of', with: 'AAA', fact: est(true) }, { type: 'sovereignty_claimed_by', with: 'BBB', fact: est(true) }];
    });
    expectValid((b) => {
      const c = pol(b, 'CCC');
      c.legalStatus = est('unrecognised_state');
      c.relationships = [{ type: 'sovereignty_claimed_by', with: 'AAA', fact: est(true) }];
    });
  });

  it('protected_state needs external_relations_guided_by or _conducted_by', () => {
    const asProtected = (type?: 'external_relations_guided_by' | 'external_relations_conducted_by' | 'client_of') => (b: ScenarioBundle) => {
      const c = pol(b, 'CCC');
      c.legalStatus = est('protected_state');
      c.relationships = type ? [{ type, with: 'AAA', fact: est(true) }] : [];
    };
    expectError(asProtected(), 'polities.CCC.legalStatus');
    expectError(asProtected('client_of'), 'polities.CCC.legalStatus');
    expectValid(asProtected('external_relations_guided_by'));
    expectValid(asProtected('external_relations_conducted_by'));
  });

  it('autonomous_regime needs a nominal_authority_of relationship', () => {
    expectError((b) => {
      const c = pol(b, 'CCC');
      c.legalStatus = est('autonomous_regime');
      c.relationships = [];
    }, 'polities.CCC.legalStatus');
    expectValid((b) => {
      const c = pol(b, 'CCC');
      c.legalStatus = est('autonomous_regime');
      c.relationships = [{ type: 'nominal_authority_of', with: 'AAA', fact: est(true) }];
    });
  });

  it('free_city and international_zone may have no overlord', () => {
    for (const status of ['free_city', 'international_zone'] as const)
      expectValid((b) => {
        const c = pol(b, 'CCC');
        c.legalStatus = est(status);
        c.relationships = [];
      });
  });

  it('legalStatus may not be unknown or null', () => {
    expectError((b) => {
      pol(b, 'AAA').legalStatus = unknownFact();
    }, 'polities.AAA.legalStatus');
  });

  it('deFactoStatus and recognition may be unknown', () =>
    expectValid((b) => {
      pol(b, 'AAA').deFactoStatus = unknownFact();
      pol(b, 'AAA').recognition = unknownFact();
    }));

  it('legalStatus, deFactoStatus and recognition follow the Fact rules like any other fact', () => {
    expectError((b) => {
      pol(b, 'AAA').legalStatus = { value: 'sovereign_state', confidence: 'verified', sources: ['s1'] };
    }, 'polities.AAA.legalStatus');
    expectError((b) => {
      pol(b, 'AAA').deFactoStatus = { value: 'independent', confidence: 'estimated', sources: ['s1'] };
    }, 'polities.AAA.deFactoStatus');
    expectError((b) => {
      pol(b, 'AAA').recognition = { value: { en: 'x' }, confidence: 'estimated', sources: [], note: 'n' };
    }, 'polities.AAA.recognition');
    expectError((b) => {
      pol(b, 'AAA').recognition = { value: { en: 'x' }, confidence: 'unknown', sources: [] };
    }, 'polities.AAA.recognition');
  });

  it('relationship targets must exist', () =>
    expectError((b) => {
      pol(b, 'CCC').relationships = [{ type: 'overlord', with: 'ZZ', fact: est(true) }];
    }, 'polities.CCC.relationships.0'));

  it('a polity must not have a relationship to itself', () =>
    expectError((b) => {
      pol(b, 'AAA').relationships = [{ type: 'client_of', with: 'AAA', fact: est(true) }];
    }, 'polities.AAA.relationships.0'));

  it('relationship fact must have value true', () =>
    expectError((b) => {
      pol(b, 'CCC').relationships = [{ type: 'overlord', with: 'AAA', fact: { value: null, confidence: 'unknown', sources: [] } }];
    }, 'polities.CCC.relationships.0'));

  it('relationship fact must be verified or estimated, not gameplay', () =>
    expectError((b) => {
      pol(b, 'CCC').relationships = [{ type: 'overlord', with: 'AAA', fact: { value: true, confidence: 'gameplay', sources: [] } }];
    }, 'polities.CCC.relationships.0'));

  it('relationship fact follows the normal source rules', () =>
    expectError((b) => {
      pol(b, 'CCC').relationships = [{ type: 'overlord', with: 'AAA', fact: { value: true, confidence: 'verified', sources: ['s1'] } }];
    }, 'polities.CCC.relationships.0'));

  it('overlord relationships must not form a cycle', () => {
    const paths = errorPaths((b) => {
      pol(b, 'AAA').legalStatus = est('colony');
      pol(b, 'AAA').relationships = [{ type: 'overlord', with: 'CCC', fact: est(true) }];
    });
    expect(paths).toContain('polities.AAA.relationships.0');
    expect(paths).toContain('polities.CCC.relationships.0');
  });

  it('a longer overlord cycle A -> B -> C -> A is detected', () => {
    const paths = errorPaths((b) => {
      for (const id of ['AAA', 'BBB']) pol(b, id).legalStatus = est('colony');
      pol(b, 'AAA').relationships = [{ type: 'overlord', with: 'BBB', fact: est(true) }];
      pol(b, 'BBB').relationships = [{ type: 'overlord', with: 'CCC', fact: est(true) }];
    });
    expect(paths).toEqual(expect.arrayContaining(['polities.AAA.relationships.0', 'polities.BBB.relationships.0', 'polities.CCC.relationships.0']));
  });

  it('non-overlord relationships may form mutual links without a cycle error', () =>
    expectValid((b) => {
      pol(b, 'AAA').relationships = [{ type: 'personal_union', with: 'BBB', fact: est(true) }];
      pol(b, 'BBB').relationships = [{ type: 'personal_union', with: 'AAA', fact: est(true) }];
    }));

  it('a disputed or unrecognised legalStatus still validates as playable', () =>
    expectValid((b) => {
      const c = pol(b, 'CCC');
      c.legalStatus = est('unrecognised_state');
      c.relationships = [{ type: 'sovereignty_claimed_by', with: 'AAA', fact: est(true) }];
      c.playability = { playable: true, rationale: 'Playable despite lacking recognition' };
    }));

  it('playability.rationale must be non-empty', () => {
    expectError((b) => {
      pol(b, 'AAA').playability = { playable: true, rationale: '' };
    }, 'polities.AAA.playability.rationale');
    expectError((b) => {
      pol(b, 'AAA').playability = { playable: false, rationale: '  ' };
    }, 'polities.AAA.playability.rationale');
  });
});

describe('identifiers and formats', () => {
  it('polity id must match /^[A-Z][A-Z0-9_]{1,15}$/ (at least 2 characters)', () => {
    for (const bad of ['a1', '1A', 'A', 'AB-C', 'ABCDEFGHIJKLMNOPQ']) {
      expectError((b) => {
        const p = pol(b, 'AAA');
        delete b.polities['AAA'];
        p.id = bad;
        b.polities[bad] = p;
        for (const r of Object.values(b.regions)) if (r.owner === 'AAA') r.owner = bad;
      }, `polities.${bad}.id`);
    }
  });

  it('a polity key that differs from its id field is an error', () =>
    expectError((b) => {
      pol(b, 'AAA').id = 'AA';
    }, 'polities.AAA.id'));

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
        pol(b, 'AAA').color = bad;
      }, 'polities.AAA.color');
    expectValid((b) => {
      pol(b, 'AAA').color = '#0A1b2C';
    });
  });

  it('LocalizedText.en must be non-empty', () => {
    expectError((b) => {
      pol(b, 'AAA').name = { en: '' };
    }, 'polities.AAA.name.en');
    expectError((b) => {
      pol(b, 'AAA').officialName = est({ en: ' ' });
    }, 'polities.AAA.officialName.value.en');
    expectError((b) => {
      pol(b, 'AAA').governmentDescription = est({ en: '' });
    }, 'polities.AAA.governmentDescription.value.en');
    expectError((b) => {
      b.manifest.title = { en: '' };
    }, 'manifest.title.en');
    expectError((b) => {
      reg(b, 'R_A').geoName = { en: '' };
    }, 'regions.R_A.geoName.en');
  });

  it('capital coordinates must be in range', () =>
    expectError((b) => {
      pol(b, 'AAA').capital = est({ name: { en: 'X' }, lon: 200, lat: 0 });
    }, 'polities.AAA.capital'));

  it('wikidata id must be a QID', () => {
    expectError((b) => {
      pol(b, 'AAA').wikidata = 'Q';
    }, 'polities.AAA.wikidata');
    expectValid((b) => {
      pol(b, 'AAA').wikidata = 'Q183';
    });
  });
});

describe('regions', () => {
  it('every polity owns at least one region', () =>
    expectError((b) => {
      delete b.regions['R_C'];
    }, 'polities.CCC'));

  it('region owner, controller and claims must exist', () => {
    expectError((b) => {
      reg(b, 'R_A').owner = 'NOPE';
    }, 'regions.R_A.owner');
    expectError((b) => {
      reg(b, 'R_A').controller = 'NOPE';
    }, 'regions.R_A.controller');
    expectError((b) => {
      reg(b, 'R_A').claims = ['BBB', 'NOPE'];
    }, 'regions.R_A.claims.1');
  });

  it('null owner, null controller and valid claims are allowed', () =>
    expectValid((b) => {
      const r = reg(b, 'R_B');
      r.kind = 'disputed_zone';
      r.owner = null;
      r.controller = 'AAA';
      r.claims = ['AAA', 'BBB'];
      b.regions['R_B2'] = { ...r, id: 'R_B2', owner: 'BBB', controller: 'BBB', claims: [] };
    }));
});

describe('robustness', () => {
  it('validateBundle does not throw on hostile but typed input and reports the problems', () => {
    const b = minimalBundle();
    const a = pol(b, 'AAA');
    a.relationships = [
      { type: 'overlord', with: 'ZZZ', fact: { value: true, confidence: 'verified', sources: [] } },
      { type: 'client_of', with: 'AAA', fact: { value: null, confidence: 'unknown', sources: [] } },
    ];
    a.aliases = [];
    pol(b, 'BBB').capital = { value: {} as never, confidence: 'estimated', sources: [], note: 'n' };
    pol(b, 'BBB').headOfState = { value: null, confidence: 'unknown', sources: [] };
    reg(b, 'R_A').claims = ['AAA', 'AAA'];
    let issues: ReturnType<typeof validateBundle> = [];
    expect(() => {
      issues = validateBundle(b);
    }).not.toThrow();
    const paths = issues.map((i) => i.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        'polities.AAA.relationships.0',
        'polities.AAA.relationships.1',
        'polities.AAA.legalStatus',
        'polities.BBB.capital',
      ]),
    );
  });

  it('empty sources arrays and empty aliases on a valid polity are not errors by themselves', () =>
    expectValid((b) => {
      pol(b, 'AAA').aliases = [];
      pol(b, 'AAA').regimeCategory = { value: 'other', confidence: 'gameplay', sources: [] };
    }));
});

describe('blank names', () => {
  it('PersonRef.name must be non-blank', () => {
    expectError((b) => {
      pol(b, 'AAA').headOfState = est({ name: '  ', title: { en: 'President' } });
    }, 'polities.AAA.headOfState.value.name');
    expectError((b) => {
      pol(b, 'AAA').headOfGovernment = est({ name: '', title: { en: 'PM' } });
    }, 'polities.AAA.headOfGovernment.value.name');
  });

  it('capital name must be non-blank', () =>
    expectError((b) => {
      pol(b, 'AAA').capital = est({ name: { en: '   ' }, lon: 1, lat: 1 });
    }, 'polities.AAA.capital.value.name.en'));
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
    raw.polities.AAA.population.confidence = 'certain';
    raw.polities.BBB.color = 5;
    const { bundle, issues } = parseBundle(raw);
    expect(bundle).toBeUndefined();
    expect(issues.every((i) => i.severity === 'error')).toBe(true);
    const paths = issues.map((i) => i.path);
    expect(paths).toContain('polities.AAA.population.confidence');
    expect(paths).toContain('polities.BBB.color');
  });

  it('rejects unexpected keys and non-object input without throwing', () => {
    const raw = JSON.parse(JSON.stringify(minimalBundle()));
    raw.polities.AAA.colour = '#fff';
    expect(parseBundle(raw).issues.map((i) => i.path)).toContain('polities.AAA');
    for (const junk of [null, 42, 'x', [], {}]) {
      const r = parseBundle(junk);
      expect(r.bundle).toBeUndefined();
      expect(r.issues.length).toBeGreaterThan(0);
    }
  });

  it('rejects malformed ids at parse time', () => {
    const raw = JSON.parse(JSON.stringify(minimalBundle()));
    raw.polities.AAA.id = 'lower';
    raw.sources.s1.id = 'Bad';
    const paths = parseBundle(raw).issues.map((i) => i.path);
    expect(paths).toContain('polities.AAA.id');
    expect(paths).toContain('sources.s1.id');
  });
});
