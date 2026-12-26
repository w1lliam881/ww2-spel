import { toScenarioInput } from '../../src/content/toScenarioInput';
import { createInitialState } from '../../src/engine';
import { minimalBundle, pol, reg } from './fixtures/minimalBundle';

it('maps manifest, polities and regions, sorted by id', () => {
  const b = minimalBundle();
  const out = toScenarioInput(b);
  expect(out.scenarioId).toBe('1936-01-01');
  expect(out.startDate).toBe('1936-01-01');
  expect(out.dataVersion).toBe('0.1.0');
  expect(out.polities.map((p) => p.id)).toEqual(['AAA', 'BBB', 'CCC']);
  expect(out.regions.map((r) => r.id)).toEqual(['R_A', 'R_B', 'R_C']);
  expect(out.polities[2]).toEqual({
    id: 'CCC',
    legalStatus: 'colony',
    overlords: ['AAA'],
    playable: true,
    population: 1000000,
    populationGrowthPpm: 8000,
  });
  expect(out.regions[0]).toEqual({ id: 'R_A', kind: 'territory', owner: 'AAA', controller: 'AAA', claims: [] });
});

it('keeps only overlord relationships, in data order; client_of is not an overlord', () => {
  const b = minimalBundle();
  const c = pol(b, 'CCC');
  c.relationships = [
    { type: 'overlord', with: 'BBB', fact: c.legalStatus as never },
    { type: 'client_of', with: 'AAA', fact: c.legalStatus as never },
    { type: 'overlord', with: 'AAA', fact: c.legalStatus as never },
  ];
  expect(toScenarioInput(b).polities[2]?.overlords).toEqual(['BBB', 'AAA']);
});

it('passes legalStatus null, playability and region controller/claims through', () => {
  const b = minimalBundle();
  pol(b, 'BBB').legalStatus = { value: null, confidence: 'unknown', sources: [] };
  pol(b, 'BBB').playability = { playable: false, rationale: 'x' };
  reg(b, 'R_A').controller = 'BBB';
  reg(b, 'R_A').claims = ['BBB'];
  const out = toScenarioInput(b);
  expect(out.polities[1]).toMatchObject({ legalStatus: null, playable: false });
  expect(out.regions[0]).toMatchObject({ owner: 'AAA', controller: 'BBB', claims: ['BBB'] });
});

it('feeds createInitialState', () => {
  const s = createInitialState(toScenarioInput(minimalBundle()), { playerPolity: 'AAA', seed: 1 });
  expect(s.polityIds).toEqual(['AAA', 'BBB', 'CCC']);
  expect(() => createInitialState(toScenarioInput(minimalBundle()), { playerPolity: 'ZZZ', seed: 1 })).toThrow(/unknown polity/);
});

it('sorts by code-unit order regardless of record order', () => {
  const b = minimalBundle();
  const rev = <T>(o: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(o).reverse());
  b.regions = {
    ...rev(b.regions),
    R_AB: { ...reg(b, 'R_A'), id: 'R_AB' },
    R_A_1: { ...reg(b, 'R_A'), id: 'R_A_1' },
  };
  b.polities = rev(b.polities);
  const out = toScenarioInput(b);
  expect(out.polities.map((p) => p.id)).toEqual(['AAA', 'BBB', 'CCC']);
  expect(out.regions.map((r) => r.id)).toEqual(['R_A', 'R_AB', 'R_A_1', 'R_B', 'R_C']);
});

it('shares no arrays with the bundle', () => {
  const b = minimalBundle();
  const out = toScenarioInput(b);
  reg(b, 'R_A').claims.push('BBB');
  pol(b, 'CCC').relationships.push({ type: 'overlord', with: 'BBB', fact: pol(b, 'CCC').legalStatus as never });
  expect(out.regions[0]?.claims).toEqual([]);
  expect(out.polities[2]?.overlords).toEqual(['AAA']);
});

it('passes population and growth through, and unknown facts as null', () => {
  const b = minimalBundle();
  pol(b, 'BBB').population = { value: null, confidence: 'unknown', sources: [] };
  pol(b, 'CCC').populationGrowth = { value: null, confidence: 'unknown', sources: [] };
  const out = toScenarioInput(b);
  expect(out.polities[0]).toMatchObject({ population: 1000000, populationGrowthPpm: 8000 });
  expect(out.polities[1]).toMatchObject({ population: null, populationGrowthPpm: 8000 });
  expect(out.polities[2]).toMatchObject({ population: 1000000, populationGrowthPpm: null });
});
