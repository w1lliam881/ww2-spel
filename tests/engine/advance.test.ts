import { advance, createInitialState, EVENT_LOG_MAX, type GameState, type SystemDef } from '../../src/engine';
import { P, R, input } from './helpers';

const start = (): GameState =>
  createInitialState(input([P('AAA'), P('BBB')], [R('R_A', 'AAA'), R('R_B', 'BBB')]), { playerPolity: 'AAA', seed: 1 });

/** A system that records the ticks it ran on, outside the state. */
function recorder(id: string, cadence: SystemDef['cadence']): { system: SystemDef; ticks: number[] } {
  const ticks: number[] = [];
  return { ticks, system: { id, cadence, run: (_s, ctx) => void ticks.push(ctx.tick) } };
}

function run(state: GameState, n: number, systems: readonly SystemDef[]): GameState {
  let s = state;
  for (let i = 0; i < n; i++) s = advance(s, [], systems);
  return s;
}

it('moves exactly one day', () => {
  const s = advance(start(), []);
  expect(s.tick).toBe(1);
  expect(s.date).toBe('1936-01-02');
});

it('does not mutate its input', () => {
  const s0 = start();
  s0.modifiers.push({ id: 'm', target: 'AAA', stat: 'x', op: 'add', value: 1, source: 'gameplay:TEST', expires: 1 });
  const before = structuredClone(s0);
  const writer: SystemDef = {
    id: 'writer',
    cadence: 'daily',
    run: (s, ctx) => {
      s.polities['AAA']!.overlords.push('BBB');
      ctx.log({ type: 'test', subjects: ['AAA'], factors: [], effects: [] });
    },
  };
  advance(s0, [{ type: 'debug.mark', issuer: 'AAA', label: 'x' }], [writer]);
  expect(s0).toStrictEqual(before);
});

it('runs a daily system on every tick', () => {
  const { system, ticks } = recorder('daily', 'daily');
  run(start(), 10, [system]);
  expect(ticks).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

it('runs a weekly system on Mondays only', () => {
  const { system, ticks } = recorder('weekly', 'weekly');
  run(start(), 30, [system]);
  // Tick 5 is the first Monday after the start date.
  expect(ticks).toEqual([5, 12, 19, 26]);
});

it('runs a monthly system on the 1st only', () => {
  const { system, ticks } = recorder('monthly', 'monthly');
  const s = run(start(), 60, [system]);
  expect(ticks).toEqual([31, 60]);
  expect(s.date).toBe('1936-03-01');
});

it('runs due systems in registry order and passes the new date', () => {
  const order: string[] = [];
  const mk = (id: string): SystemDef => ({ id, cadence: 'daily', run: (_s, ctx) => void order.push(`${id}@${ctx.date}`) });
  advance(start(), [], [mk('b'), mk('a')]);
  expect(order).toEqual(['b@1936-01-02', 'a@1936-01-02']);
});

it('logs a debug.mark command and produces one event entry, changing nothing else', () => {
  const s0 = start();
  const s = advance(s0, [{ type: 'debug.mark', issuer: 'AAA', label: 'hello' }]);
  expect(s.commandLog).toEqual([{ tick: 1, command: { type: 'debug.mark', issuer: 'AAA', label: 'hello' } }]);
  expect(s.eventLog).toHaveLength(1);
  expect(s.eventLog[0]).toMatchObject({ tick: 1, type: 'debug.mark', subjects: ['AAA'] });
  expect(s.polities).toStrictEqual(s0.polities);
  expect(s.regions).toStrictEqual(s0.regions);
});

it('applies commands in the given order', () => {
  const s = advance(start(), [
    { type: 'debug.mark', issuer: 'BBB', label: 'first' },
    { type: 'debug.mark', issuer: 'AAA', label: 'second' },
  ]);
  expect(s.commandLog.map((e) => e.command.label)).toEqual(['first', 'second']);
  expect(s.eventLog.map((e) => e.subjects[0])).toEqual(['BBB', 'AAA']);
});

it('applies commands before systems run', () => {
  let seen = -1;
  const probe: SystemDef = { id: 'probe', cadence: 'daily', run: (s) => void (seen = s.commandLog.length) };
  advance(start(), [{ type: 'debug.mark', issuer: 'AAA', label: 'x' }], [probe]);
  expect(seen).toBe(1);
});

it('copies commands into the log', () => {
  const command = { type: 'debug.mark' as const, issuer: 'AAA', label: 'x' };
  const s = advance(start(), [command]);
  command.label = 'changed';
  expect(s.commandLog[0]?.command.label).toBe('x');
});

it('rejects an unknown command type', () => {
  const bad = { type: 'nope', issuer: 'AAA', label: 'x' } as unknown as Parameters<typeof advance>[1][number];
  expect(() => advance(start(), [bad])).toThrow(/unknown command type: nope/);
});

it('drops a modifier at the start of its expiry tick', () => {
  const s0 = start();
  s0.modifiers.push(
    { id: 'a', target: 'AAA', stat: 'x', op: 'add', value: 1, source: 'gameplay:TEST', expires: 3 },
    { id: 'b', target: 'AAA', stat: 'x', op: 'mul', value: 2, source: 'gameplay:TEST', expires: null },
  );
  let seen: string[] = [];
  const probe: SystemDef = { id: 'probe', cadence: 'daily', run: (s) => void (seen = s.modifiers.map((m) => m.id)) };
  const s2 = run(s0, 2, [probe]);
  expect(s2.modifiers.map((m) => m.id)).toEqual(['a', 'b']);
  const s3 = advance(s2, [], [probe]);
  expect(seen).toEqual(['b']);
  expect(s3.modifiers.map((m) => m.id)).toEqual(['b']);
});

it('bounds the event log and keeps seq strictly increasing', () => {
  const noisy: SystemDef = {
    id: 'noisy',
    cadence: 'daily',
    run: (_s, ctx) => {
      for (let i = 0; i < 10; i++) ctx.log({ type: 'test', subjects: [], factors: [], effects: [] });
    },
  };
  const s = run(start(), 600, [noisy]);
  expect(EVENT_LOG_MAX).toBe(5000);
  expect(s.eventLog).toHaveLength(5000);
  for (let i = 1; i < s.eventLog.length; i++) expect(s.eventLog[i]!.seq).toBeGreaterThan(s.eventLog[i - 1]!.seq);
  // The oldest entries were dropped: the last entry is the 6000th ever written.
  expect(s.eventLog[0]?.tick).toBe(101);
  expect(s.eventLog.at(-1)?.seq).toBe(5999);
});

it('stamps logged entries with seq and tick and copies them', () => {
  const factors = [{ id: 'f', value: 2, source: 'gameplay:TEST' }];
  const logger: SystemDef = {
    id: 'logger',
    cadence: 'daily',
    run: (_s, ctx) => ctx.log({ type: 't', subjects: ['AAA'], factors, effects: [{ target: 'AAA', stat: 'x', from: 1, to: 2 }] }),
  };
  const s = advance(advance(start(), [], [logger]), [], [logger]);
  expect(s.eventLog.map((e) => [e.seq, e.tick])).toEqual([
    [0, 1],
    [1, 2],
  ]);
  factors[0]!.value = 99;
  expect(s.eventLog[0]?.factors[0]?.value).toBe(2);
});

it('gives each system its own random stream', () => {
  const draws: Record<string, number> = {};
  const mk = (id: string): SystemDef => ({
    id,
    cadence: 'daily',
    run: (_s, ctx) => {
      draws[id] = ctx.rand('AAA', 0);
      const n = ctx.randInt('AAA', 0, 1, 6);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(6);
    },
  });
  advance(start(), [], [mk('a'), mk('b')]);
  expect(draws['a']).not.toBe(draws['b']);
});

it('shares log entries between states only as frozen values', () => {
  const logger: SystemDef = { id: 'logger', cadence: 'daily', run: (_s, ctx) => ctx.log({ type: 't', subjects: ['AAA'], factors: [], effects: [] }) };
  const s1 = advance(start(), [{ type: 'debug.mark', issuer: 'AAA', label: 'x' }], [logger]);
  const before = structuredClone(s1);
  const vandal: SystemDef = {
    id: 'vandal',
    cadence: 'daily',
    run: (s) => {
      s.eventLog[0]!.subjects.push('BBB');
    },
  };
  expect(() => advance(s1, [], [vandal])).toThrow(TypeError);
  expect(() => advance(s1, [], [{ id: 'v2', cadence: 'daily', run: (s) => void (s.commandLog[0]!.command.label = 'y') }])).toThrow(
    TypeError,
  );
  expect(s1).toStrictEqual(before);
  // The logs themselves are fresh arrays, so trimming or appending never touches the input.
  const s2 = advance(s1, [], [logger]);
  expect(s2.eventLog).not.toBe(s1.eventLog);
  expect(s1.eventLog).toHaveLength(2);
});
