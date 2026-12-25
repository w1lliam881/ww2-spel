import { createInitialState } from '../../src/engine';
import { P, R, input } from './helpers';

const base = () =>
  input(
    [P('CCC', { legalStatus: 'colony', overlords: ['AAA'], playable: false }), P('BBB'), P('AAA')],
    [R('R_C', 'CCC'), R('R_B', 'BBB'), R('R_A', 'AAA')],
  );

it('is deterministic and JSON round-trips', () => {
  const a = createInitialState(base(), { playerPolity: 'AAA', seed: 1 });
  const b = createInitialState(base(), { playerPolity: 'AAA', seed: 1 });
  expect(a).toStrictEqual(b);
  expect(JSON.parse(JSON.stringify(a))).toStrictEqual(a);
  expect(JSON.stringify(JSON.parse(JSON.stringify(a)))).toBe(JSON.stringify(a));
});

it('sets metadata and date from the input', () => {
  const s = createInitialState(base(), { playerPolity: null, seed: 1 });
  expect(s.formatVersion).toBe(1);
  expect(s.date).toBe('1936-01-01');
  expect(s.scenarioId).toBe('1936-01-01');
  expect(s.dataVersion).toBe('0.1.0');
  expect(s.playerPolity).toBeNull();
});

it('sorts ids with a code-unit comparison even when the input is shuffled', () => {
  const i = input([P('b'), P('B'), P('a'), P('AAA')], [R('r2', null), R('R1', null), R('r1', null)]);
  const s = createInitialState(i, { playerPolity: null, seed: 1 });
  expect(s.polityIds).toEqual(['AAA', 'B', 'a', 'b']);
  expect(s.regionIds).toEqual(['R1', 'r1', 'r2']);
});

it('rejects a non-playable player polity', () => {
  expect(() => createInitialState(base(), { playerPolity: 'CCC', seed: 1 })).toThrow(/not playable/);
});

it('rejects an unknown player polity', () => {
  expect(() => createInitialState(base(), { playerPolity: 'ZZZ', seed: 1 })).toThrow(/unknown polity/);
});

it('rejects duplicate polity or region ids', () => {
  expect(() => createInitialState(input([P('A'), P('A')], []), { playerPolity: null, seed: 1 })).toThrow(/duplicate/);
  expect(() => createInitialState(input([P('A')], [R('r', 'A'), R('r', 'A')]), { playerPolity: null, seed: 1 })).toThrow(
    /duplicate/,
  );
});

it('shares no mutable references with the input', () => {
  const i = base();
  const s = createInitialState(i, { playerPolity: null, seed: 1 });
  const before = JSON.stringify(s);
  i.polities[0]?.overlords.push('XXX');
  i.regions[0]?.claims.push('XXX');
  if (i.regions[0]) i.regions[0].owner = 'XXX';
  if (i.polities[0]) i.polities[0].legalStatus = 'changed';
  expect(JSON.stringify(s)).toBe(before);
});

it('keeps owner and controller separate and supports many regions per polity', () => {
  const i = input(
    [P('A'), P('B')],
    [R('R_A_1', 'A'), R('R_A_2', 'A'), R('R_B_1', 'B', { controller: 'A', claims: ['A'] })],
  );
  const s = createInitialState(i, { playerPolity: 'A', seed: 1 });
  expect(s.regions['R_B_1']).toMatchObject({ owner: 'B', controller: 'A', claims: ['A'] });
  expect(s.regionIds).toHaveLength(3);
});

it('produces identical bytes and key order for shuffled and sorted input', () => {
  const polities = [P('AAA'), P('BBB'), P('CCC', { overlords: ['AAA'] })];
  const regions = [R('R_A', 'AAA'), R('R_A_1', 'AAA'), R('R_AB', 'BBB'), R('R_B', 'BBB')];
  const sorted = createInitialState(input(polities, regions), { playerPolity: 'AAA', seed: 1 });
  const shuffled = createInitialState(input([polities[2]!, polities[0]!, polities[1]!], [regions[3]!, regions[1]!, regions[0]!, regions[2]!]), {
    playerPolity: 'AAA',
    seed: 1,
  });
  expect(JSON.stringify(shuffled)).toBe(JSON.stringify(sorted));
  expect(Object.keys(sorted.polities)).toEqual(sorted.polityIds);
  expect(Object.keys(sorted.regions)).toEqual(sorted.regionIds);
  expect(sorted.regionIds).toEqual(['R_A', 'R_AB', 'R_A_1', 'R_B']);
});

it('accepts empty input', () => {
  const s = createInitialState(input([], []), { playerPolity: null, seed: 1 });
  expect(s.polityIds).toEqual([]);
  expect(s.regions).toStrictEqual({});
});

it('starts at tick 0 with the given seed and empty logs', () => {
  const s = createInitialState(base(), { playerPolity: null, seed: 42 });
  expect(s.seed).toBe(42);
  expect(s.tick).toBe(0);
  expect(s.modifiers).toEqual([]);
  expect(s.eventLog).toEqual([]);
  expect(s.commandLog).toEqual([]);
});

it.each(['__proto__', 'constructor', 'prototype'])('rejects the reserved id %s', (id) => {
  expect(() => createInitialState(input([P(id)], []), { playerPolity: null, seed: 1 })).toThrow(`reserved id: ${id}`);
  expect(() => createInitialState(input([P('A')], [R(id, 'A')]), { playerPolity: null, seed: 1 })).toThrow(
    `reserved id: ${id}`,
  );
});

it.each([-1, 1.5, 2 ** 32, Number.NaN])('rejects the seed %s, which is not a uint32', (seed) => {
  expect(() => createInitialState(base(), { playerPolity: null, seed })).toThrow(/seed/);
});

it('accepts the uint32 bounds as seeds', () => {
  expect(createInitialState(base(), { playerPolity: null, seed: 0 }).seed).toBe(0);
  expect(createInitialState(base(), { playerPolity: null, seed: 2 ** 32 - 1 }).seed).toBe(2 ** 32 - 1);
});
