import { createInitialState, dependenciesOf, regionsOwnedBy, topOverlord } from '../../src/engine';
import { P, R, input } from './helpers';

const state = (polities: ReturnType<typeof P>[], regions: ReturnType<typeof R>[] = []) =>
  createInitialState(input(polities, regions), { playerPolity: null, seed: 1 });

it('topOverlord follows the chain mandate -> sovereign', () => {
  const s = state([P('SAF'), P('SWA', { legalStatus: 'mandate', overlords: ['SAF'], playable: false })]);
  expect(topOverlord(s, 'SWA')).toBe('SAF');
  expect(topOverlord(s, 'SAF')).toBe('SAF');
});

it('topOverlord follows multi-step chains', () => {
  const s = state([P('A'), P('B', { overlords: ['A'] }), P('C', { overlords: ['B'] })]);
  expect(topOverlord(s, 'C')).toBe('A');
});

it('a condominium resolves to overlords[0]', () => {
  const s = state([P('F'), P('E'), P('NH', { overlords: ['F', 'E'] })]);
  expect(topOverlord(s, 'NH')).toBe('F');
  // dependenciesOf means any direct overlord, not only the primary one.
  expect(dependenciesOf(s, 'F')).toEqual(['NH']);
  expect(dependenciesOf(s, 'E')).toEqual(['NH']);
});

it('topOverlord throws on a cycle', () => {
  const s = state([P('X', { overlords: ['Y'] }), P('Y', { overlords: ['X'] })]);
  expect(() => topOverlord(s, 'X')).toThrow(/cycle/);
});

it('topOverlord throws on unknown polity and unknown overlord', () => {
  const s = state([P('A', { overlords: ['GONE'] })]);
  expect(() => topOverlord(s, 'NOPE')).toThrow(/unknown polity/);
  expect(() => topOverlord(s, 'A')).toThrow(/unknown polity/);
});

it('regionsOwnedBy returns all owned regions sorted, [] for unknown', () => {
  const s = state([P('A'), P('B')], [R('R_A_2', 'A'), R('R_B', 'B'), R('R_A_1', 'A')]);
  expect(regionsOwnedBy(s, 'A')).toEqual(['R_A_1', 'R_A_2']);
  expect(regionsOwnedBy(s, 'NOPE')).toEqual([]);
});

it('regionsOwnedBy uses owner, not controller', () => {
  const s = state([P('A'), P('B')], [R('r', 'A', { controller: 'B' })]);
  expect(regionsOwnedBy(s, 'A')).toEqual(['r']);
  expect(regionsOwnedBy(s, 'B')).toEqual([]);
});

it('dependenciesOf lists direct dependents sorted, [] for unknown', () => {
  const s = state([P('A'), P('Z', { overlords: ['A'] }), P('M', { overlords: ['A'] }), P('Q', { overlords: ['M'] })]);
  expect(dependenciesOf(s, 'A')).toEqual(['M', 'Z']);
  expect(dependenciesOf(s, 'NOPE')).toEqual([]);
});

it('a self-overlord is a cycle for topOverlord and its own dependency', () => {
  const s = state([P('A', { overlords: ['A'] })]);
  expect(() => topOverlord(s, 'A')).toThrow(/cycle/);
  expect(dependenciesOf(s, 'A')).toEqual(['A']);
});
