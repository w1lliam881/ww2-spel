import { rand, randInt } from '../../src/engine/core/random';

type Args = [seed: number, systemId: string, tick: number, entityId: string, k: number];

const SAMPLES = 1000;

it('returns the same value for the same arguments', () => {
  expect(rand(7, 'population', 3, 'SWE', 2)).toBe(rand(7, 'population', 3, 'SWE', 2));
});

it.each<[string, (i: number) => [Args, Args]]>([
  ['seed', (i) => [[i, 's', 1, 'e', 0], [i + 1, 's', 1, 'e', 0]]],
  ['systemId', (i) => [[1, `s${i}`, 1, 'e', 0], [1, `t${i}`, 1, 'e', 0]]],
  ['tick', (i) => [[1, 's', i, 'e', 0], [1, 's', i + 1, 'e', 0]]],
  ['entityId', (i) => [[1, 's', 1, `e${i}`, 0], [1, 's', 1, `f${i}`, 0]]],
  ['k', (i) => [[1, 's', 1, 'e', i], [1, 's', 1, 'e', i + 1]]],
])('changing %s changes the value', (_name, pair) => {
  for (let i = 0; i < SAMPLES; i++) {
    const [a, b] = pair(i);
    expect(rand(...a)).not.toBe(rand(...b));
  }
});

it('stays in [0, 1) with a mean near 0.5', () => {
  let sum = 0;
  for (let i = 0; i < 10_000; i++) {
    const v = rand(1, 'mean', i, 'POL', 0);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThan(1);
    sum += v;
  }
  expect(Math.abs(sum / 10_000 - 0.5)).toBeLessThanOrEqual(0.02);
});

it('randInt is inclusive, bounded and covers the range', () => {
  const seen = new Set<number>();
  for (let i = 0; i < SAMPLES; i++) seen.add(randInt(1, 'range', i, 'POL', 0, -3, 3));
  expect([...seen].sort((a, b) => a - b)).toEqual([-3, -2, -1, 0, 1, 2, 3]);
});

// Pinned: a change here breaks replay of every existing game.
it('has a pinned value', () => {
  expect(rand(1, 'population', 31, 'POL', 0)).toBe(0.7557996793184429);
});

it.each<[string, Args]>([
  ['a fractional seed', [1.5, 's', 1, 'e', 0]],
  ['an unsafe seed', [2 ** 53, 's', 1, 'e', 0]],
  ['a NaN tick', [1, 's', Number.NaN, 'e', 0]],
  ['a fractional tick', [1, 's', 0.5, 'e', 0]],
  ['a fractional k', [1, 's', 1, 'e', 1.5]],
  ['an infinite k', [1, 's', 1, 'e', Number.POSITIVE_INFINITY]],
])('rand rejects %s', (_name, args) => {
  expect(() => rand(...args)).toThrow(/safe integer/);
});

it.each<[string, number, number]>([
  ['a fractional min', 0.5, 3],
  ['a fractional max', 0, 2.5],
  ['a NaN bound', Number.NaN, 3],
  ['min above max', 4, 3],
])('randInt rejects %s', (_name, min, max) => {
  expect(() => randInt(1, 's', 1, 'e', 0, min, max)).toThrow();
});

it('randInt accepts min equal to max', () => {
  expect(randInt(1, 's', 1, 'e', 0, 5, 5)).toBe(5);
});
