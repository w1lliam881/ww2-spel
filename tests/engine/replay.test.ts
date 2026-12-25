import {
  advance,
  createInitialState,
  replay,
  stateHash,
  type Command,
  type GameState,
  type SystemDef,
} from '../../src/engine';
import { toScenarioInput } from '../../src/content/toScenarioInput';
import { loadDataBundle } from '../../tools/data/validate-data';
import { FIXTURE_GOLDEN, REAL_GOLDEN } from './goldens';
import { P, R, input } from './helpers';

const fixture = (seed: number): GameState =>
  createInitialState(
    input(
      [P('AAA'), P('BBB'), P('CCC', { legalStatus: 'colony', overlords: ['AAA'], playable: false })],
      [R('R_A', 'AAA'), R('R_B', 'BBB'), R('R_C', 'CCC')],
    ),
    { playerPolity: 'AAA', seed },
  );

/** Logs one seeded draw per polity each Monday, so the seed reaches the state. */
const dice: SystemDef = {
  id: 'test.dice',
  cadence: 'weekly',
  run: (s, ctx) => {
    for (const id of s.polityIds) {
      ctx.log({ type: 'test.dice', subjects: [id], factors: [{ id: 'roll', value: ctx.randInt(id, 0, 1, 6), source: 'gameplay:TEST_DICE' }], effects: [] });
    }
  },
};
const SYSTEMS = [dice];
const TICKS = 730;
const MARKS: Record<number, Command> = {
  3: { type: 'debug.mark', issuer: 'AAA', label: 'early' },
  400: { type: 'debug.mark', issuer: 'BBB', label: 'late' },
};

function live(seed: number): GameState {
  let s = fixture(seed);
  for (let t = 1; t <= TICKS; t++) {
    const mark = MARKS[t];
    s = advance(s, mark ? [mark] : [], SYSTEMS);
  }
  return s;
}

// Golden (FIXTURE_GOLDEN): changes only when simulated behaviour or the state shape changes on purpose.

it('replaying the command log reproduces the live state hash', () => {
  const played = live(42);
  expect(played.commandLog.map((e) => e.tick)).toEqual([3, 400]);
  const replayed = replay(fixture(42), played.commandLog, TICKS, SYSTEMS);
  expect(replayed).toStrictEqual(played);
  expect(stateHash(replayed)).toBe(stateHash(played));
});

it('matches the golden hash', () => {
  expect(stateHash(live(42))).toBe(FIXTURE_GOLDEN);
});

it('a different seed gives a different hash', () => {
  expect(stateHash(live(43))).not.toBe(stateHash(live(42)));
});

it('replays zero ticks as the initial state', () => {
  const s0 = fixture(42);
  expect(replay(s0, [], 0, SYSTEMS)).toStrictEqual(s0);
});

it('rejects log entries outside the replayed range or out of order', () => {
  const mark = MARKS[3]!;
  expect(() => replay(fixture(42), [{ tick: 0, command: mark }], 10, SYSTEMS)).toThrow(/outside/);
  expect(() => replay(fixture(42), [{ tick: 11, command: mark }], 10, SYSTEMS)).toThrow(/outside/);
  expect(() =>
    replay(fixture(42), [{ tick: 5, command: mark }, { tick: 4, command: mark }], 10, SYSTEMS),
  ).toThrow(/order/);
  expect(() => replay(fixture(42), [], -1, SYSTEMS)).toThrow(/ticks/);
});

describe('the real 1936 bundle with the registered systems', () => {
  // Golden (REAL_GOLDEN): changes only when simulated behaviour, the state shape or the scenario data changes on purpose.
  const s0 = createInitialState(toScenarioInput(loadDataBundle()), { playerPolity: null, seed: 1 });
  let s = s0;
  for (let t = 1; t <= 365; t++) s = advance(s, []);

  it('matches the golden hash after 365 ticks from seed 1', () => {
    expect(s.date).toBe('1936-12-31');
    expect(stateHash(s)).toBe(REAL_GOLDEN);
  });

  it('changes the polities with known growth and leaves the others null', () => {
    const simulated = s0.polityIds.filter((id) => s0.polities[id]!.populationGrowthPpm !== null);
    expect(simulated.length).toBeGreaterThan(0);
    for (const id of s0.polityIds) {
      const before = s0.polities[id]!;
      const after = s.polities[id]!;
      if (before.populationGrowthPpm === null) {
        expect(after.population, id).toBeNull();
      } else {
        expect(after.population, id).not.toBe(before.population);
        expect(Number.isSafeInteger(after.population), id).toBe(true);
      }
    }
    // 11 month starts (February to December) in 365 days from 1 January.
    expect(s.eventLog.filter((e) => e.type === 'population.monthly')).toHaveLength(11 * simulated.length);
  });
});
