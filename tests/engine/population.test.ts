import { advance, createInitialState, SYSTEMS, type GameState, type SystemContext } from '../../src/engine';
import { POPULATION_VARIATION_PPM_GAMEPLAY } from '../../src/engine/systems/population/gameplay';
import { populationSystem } from '../../src/engine/systems/population/population';
import { P, R, input } from './helpers';

type Pop = { population: number | null; populationGrowthPpm: number | null };

function state(polities: Record<string, Pop>): GameState {
  return createInitialState(
    input(
      Object.entries(polities).map(([id, p]) => P(id, p)),
      Object.keys(polities).map((id) => R(`R_${id}`, id)),
    ),
    { playerPolity: null, seed: 1 },
  );
}

type Logged = Parameters<SystemContext['log']>[0];

/** A context whose variation draw is forced to `variation`; records what is logged and drawn. */
function ctx(variation = 0): { ctx: SystemContext; logged: Logged[]; draws: unknown[][] } {
  const logged: Logged[] = [];
  const draws: unknown[][] = [];
  return {
    logged,
    draws,
    ctx: {
      tick: 31,
      date: '1936-02-01',
      rand: () => 0,
      randInt: (...args) => {
        draws.push(args);
        return variation;
      },
      log: (e) => void logged.push(e),
    },
  };
}

/** Runs the system `months` times directly with variation forced to 0. */
function months(s: GameState, n: number): GameState {
  for (let i = 0; i < n; i++) populationSystem.run(s, ctx(0).ctx);
  return s;
}

it('is a monthly system registered in SYSTEMS', () => {
  expect(populationSystem.id).toBe('population');
  expect(populationSystem.cadence).toBe('monthly');
  expect(SYSTEMS).toContain(populationSystem);
  expect(POPULATION_VARIATION_PPM_GAMEPLAY).toBe(2000);
});

it('createInitialState starts every remainder at 0', () => {
  const s = state({ AAA: { population: 1000, populationGrowthPpm: 1200 } });
  expect(s.polities['AAA']).toMatchObject({ population: 1000, populationGrowthPpm: 1200, populationRemainder: 0 });
});

it('pop 1 000 000 at 12 000 ppm reaches exactly 1 001 000 after one month', () => {
  const s = months(state({ AAA: { population: 1_000_000, populationGrowthPpm: 12_000 } }), 1);
  expect(s.polities['AAA']).toMatchObject({ population: 1_001_000, populationRemainder: 0 });
});

it('pop 1000 at 1200 ppm carries the remainder: 1001 after 12 months, 1012 after 120', () => {
  const s = state({ AAA: { population: 1000, populationGrowthPpm: 1200 } });
  // 1000 * 1200 = 1.2e6 per month, so the first whole person arrives in month 10.
  months(s, 9);
  expect(s.polities['AAA']?.population).toBe(1000);
  months(s, 3);
  expect(s.polities['AAA']?.population).toBe(1001);
  months(s, 108);
  expect(s.polities['AAA']?.population).toBe(1012);
  expect(Number.isInteger(s.polities['AAA']?.populationRemainder)).toBe(true);
});

it('pop 5 at -1 000 000 ppm falls to 0 and never below', () => {
  const s = state({ AAA: { population: 5, populationGrowthPpm: -1_000_000 } });
  const seen: number[] = [];
  for (let i = 0; i < 60; i++) {
    populationSystem.run(s, ctx(-POPULATION_VARIATION_PPM_GAMEPLAY).ctx);
    seen.push(s.polities['AAA']!.population!);
  }
  expect(Math.min(...seen)).toBe(0);
  expect(seen.at(-1)).toBe(0);
  expect(seen.every((p, i) => p >= 0 && (i === 0 || p <= seen[i - 1]!))).toBe(true);
});

it('skips a polity with population null and logs nothing for it', () => {
  const s = state({ AAA: { population: null, populationGrowthPpm: null }, BBB: { population: 1000, populationGrowthPpm: 0 } });
  const c = ctx();
  populationSystem.run(s, c.ctx);
  expect(s.polities['AAA']).toMatchObject({ population: null, populationGrowthPpm: null, populationRemainder: 0 });
  expect(c.logged.map((e) => e.subjects)).toEqual([['BBB']]);
  expect(c.draws.map((d) => d[0])).toEqual(['BBB']);
});

it('createInitialState does not simulate a polity whose population or growth is unknown', () => {
  const s = state({ AAA: { population: 1000, populationGrowthPpm: null }, BBB: { population: null, populationGrowthPpm: 500 } });
  expect(s.polities['AAA']).toMatchObject({ population: null, populationGrowthPpm: null });
  expect(s.polities['BBB']).toMatchObject({ population: null, populationGrowthPpm: null });
});

it('createInitialState rejects a non-integer or negative population and a non-integer rate', () => {
  expect(() => state({ AAA: { population: 1.5, populationGrowthPpm: 0 } })).toThrow(/population/);
  expect(() => state({ AAA: { population: -1, populationGrowthPpm: 0 } })).toThrow(/population/);
  expect(() => state({ AAA: { population: 10, populationGrowthPpm: 0.5 } })).toThrow(/populationGrowthPpm/);
});

it('logs exactly one entry per simulated polity per month, with its factors and effect', () => {
  const s = state({ AAA: { population: 1_000_000, populationGrowthPpm: 12_000 }, BBB: { population: 2_000_000, populationGrowthPpm: -6_000 } });
  const c = ctx(1200);
  populationSystem.run(s, c.ctx);
  expect(c.draws).toEqual([
    ['AAA', 0, -2000, 2000],
    ['BBB', 0, -2000, 2000],
  ]);
  expect(c.logged).toEqual([
    {
      type: 'population.monthly',
      subjects: ['AAA'],
      factors: [
        { id: 'baseGrowth', value: 12_000, source: 'fact:AAA.populationGrowth' },
        { id: 'variation', value: 1200, source: 'gameplay:POPULATION_VARIATION_PPM_GAMEPLAY' },
      ],
      // 1 000 000 * 13 200 / 12e6 = 1100
      effects: [{ target: 'AAA', stat: 'population', from: 1_000_000, to: 1_001_100 }],
    },
    {
      type: 'population.monthly',
      subjects: ['BBB'],
      factors: [
        { id: 'baseGrowth', value: -6_000, source: 'fact:BBB.populationGrowth' },
        { id: 'variation', value: 1200, source: 'gameplay:POPULATION_VARIATION_PPM_GAMEPLAY' },
      ],
      // 2 000 000 * -4800 / 12e6 = -800
      effects: [{ target: 'BBB', stat: 'population', from: 2_000_000, to: 1_999_200 }],
    },
  ]);
});

it('changes nothing on non-monthly ticks and runs on the 1st through advance', () => {
  let s = state({ AAA: { population: 1_000_000, populationGrowthPpm: 12_000 } });
  for (let t = 1; t <= 30; t++) {
    s = advance(s, [], [populationSystem]);
    expect(s.polities['AAA']?.population).toBe(1_000_000);
  }
  expect(s.eventLog).toEqual([]);
  s = advance(s, [], [populationSystem]);
  expect(s.date).toBe('1936-02-01');
  expect(s.eventLog).toHaveLength(1);
  expect(s.eventLog[0]).toMatchObject({ tick: 31, type: 'population.monthly', subjects: ['AAA'] });
  const v = s.eventLog[0]!.factors[1]!.value;
  expect(Math.abs(v)).toBeLessThanOrEqual(POPULATION_VARIATION_PPM_GAMEPLAY);
  expect(s.polities['AAA']?.population).toBe(1_000_000 + Math.trunc((1_000_000 * (12_000 + v)) / 12e6));
});

it('pop * ppm stays below 2^53 at pop 5e8 and ppm 1e5', () => {
  const pop = 5e8;
  const ppm = 1e5 + POPULATION_VARIATION_PPM_GAMEPLAY;
  expect(pop * ppm + 12e6).toBeLessThan(2 ** 53);
  expect(Number.isSafeInteger(pop * ppm + 12e6)).toBe(true);
  const s = state({ AAA: { population: pop, populationGrowthPpm: 1e5 } });
  populationSystem.run(s, ctx(POPULATION_VARIATION_PPM_GAMEPLAY).ctx);
  expect(s.polities['AAA']?.population).toBe(pop + Math.trunc((pop * ppm) / 12e6));
  expect(Number.isSafeInteger(s.polities['AAA']?.populationRemainder)).toBe(true);
});
