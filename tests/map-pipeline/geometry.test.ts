// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { clipAndErase, mosaic, partKey, unionByKey } from '../../tools/map-pipeline/curate/geometry';
import { multi, planarArea, square } from './fixtures/curation';

describe('geometry (mapshaper wrapper)', () => {
  it('unionByKey keeps the overlap of two different keys in both (allow-overlaps)', async () => {
    const out = await unionByKey([
      { key: 'AAA', geometry: multi([square(0, 0, 2, 1)]) },
      { key: 'AAA', geometry: multi([square(0, 1, 2, 2)]) },
      { key: 'BBB', geometry: multi([square(1, 0, 3, 1)]) },
      { key: 'BBB', geometry: multi([square(1, 1, 3, 2)]) },
    ]);
    expect(planarArea(out.get('AAA')!)).toBeCloseTo(4, 9);
    expect(planarArea(out.get('BBB')!)).toBeCloseTo(4, 9);
    expect(out.get('AAA')!.coordinates).toHaveLength(1);
  });

  it('clipAndErase and mosaic reject duplicate keys', async () => {
    const g = multi([square(0, 0, 1, 1)]);
    await expect(clipAndErase([{ key: 'a', geometry: g }, { key: 'a', geometry: g }], [g], [])).rejects.toThrow('geometry: duplicate keys');
    await expect(mosaic([{ key: 'a', geometry: g }, { key: 'a', geometry: g }])).rejects.toThrow('geometry: duplicate keys');
  });

  it('erase leaves no hole outside its outer ring (mapshaper groups holes by bbox, review P-1)', async () => {
    const C = [[0, 0], [10, 0], [10, 2], [2, 2], [2, 8], [10, 8], [10, 10], [0, 10], [0, 0]] as [number, number][];
    const island = square(5, 4, 6, 5);
    const out = (await clipAndErase([{ key: 'land', geometry: multi([C], [island]) }], null, [multi([island])])).get('land')!;
    expect(out.coordinates).toHaveLength(1);
    expect(out.coordinates[0]).toHaveLength(1);
    expect(planarArea(out)).toBeCloseTo(52, 9);
  });

  it('erasing one part of a MultiPolygon exactly keeps its other parts (mapshaper drops them when the target is one feature)', async () => {
    const islet = square(5, 5, 5.05, 5.05);
    const land = multi([square(0, 0, 2, 2)], [islet]);
    const out = (await clipAndErase([{ key: 'land', geometry: land }], null, [multi([square(0, 0, 2, 2)])])).get('land')!;
    expect(out.coordinates).toEqual([[islet]]);
    const three = multi([square(0, 0, 2, 2)], [square(10, 0, 12, 2)], [islet]);
    const rest = (await clipAndErase([{ key: 'land', geometry: three }], null, [multi([square(0, 0, 2, 2)], [square(10, 0, 11, 2)])])).get('land')!;
    expect(planarArea(rest)).toBeCloseTo(2 + 0.0025, 9);
  });
  it('erases a part that two targets share exactly from both (mapshaper keeps both when they are cut in one layer)', async () => {
    const island = square(5, 5, 6, 6);
    const out = await clipAndErase(
      [
        { key: 'a', geometry: multi([square(0, 0, 2, 2)], [island]) },
        { key: 'b', geometry: multi([island], [square(10, 10, 11, 11)]) },
      ],
      null,
      [multi([island])],
    );
    expect(out.get('a')!.coordinates).toEqual([[square(0, 0, 2, 2)]]);
    expect(planarArea(out.get('b')!)).toBeCloseTo(1, 9);
    expect(planarArea(out.get('a')!)).toBeCloseTo(4, 9);
    const clipped = await clipAndErase([{ key: 'a', geometry: multi([island]) }, { key: 'b', geometry: multi([island]) }], [multi([square(0, 0, 20, 20)])], [multi([island])]);
    expect(clipped.get('a')!.coordinates).toEqual([]);
    expect(clipped.get('b')!.coordinates).toEqual([]);
  });
  it('erases a mask part equal to an island of one target while another target covers it (Nahwa inside Madha)', async () => {
    // B has a hole with its own island inside; A covers the whole hole. The overlap A ∩ B holds
    // the island as a part, and erasing that overlap must take the island out of B.
    const island = square(2.8, 1.8, 3.2, 2.2);
    const a = multi([square(0, 0, 4, 4)]);
    const b = multi([square(2, 0, 6, 4), [...square(2.5, 1, 3.5, 3)].reverse()], [island]);
    const overlap = (await clipAndErase([{ key: 'a', geometry: a }], [b], [])).get('a')!;
    const out = await clipAndErase([{ key: 'a', geometry: a }, { key: 'b', geometry: b }], null, [overlap]);
    expect(planarArea(out.get('b')!)).toBeCloseTo(8, 9);
    expect(planarArea(out.get('a')!)).toBeCloseTo(8 + 2 - 0.16, 9);
  });

  it('clip does not fill a hole that is exactly an island of the mask (carving by Natural Earth admin areas left PNG islands in AUS)', async () => {
    // A box of sea round a Natural Earth island, with the island as its hole: what is left of a territory
    // once an admin area is carved out of it. mapshaper 0.8 -clip returns the island for it.
    const island = (JSON.parse(readFileSync(join(__dirname, 'fixtures', 'ne-island-kiriwina.json'), 'utf8')) as { ring: [number, number][] }).ring;
    const box: [number, number][] = [[149.9, -9.1], [151.3, -9.1], [151.3, -8.2], [149.9, -8.2], [149.9, -9.1]];
    const out = await clipAndErase([{ key: 'rest', geometry: multi([box, island]) }, { key: 'kept', geometry: multi([square(152, -9, 152.5, -8.5)]) }], [multi([island], [square(152, -9, 152.5, -8.5)])], []);
    expect(out.get('rest')!.coordinates).toEqual([]);
    expect(planarArea(out.get('kept')!)).toBeCloseTo(0.25, 9);
  });

  it('keeps a part of the result that is exactly a hole of the target when the target also has that part (an island in its own lake)', async () => {
    const lake = square(4, 4, 6, 6);
    const target = multi([square(0, 0, 10, 10), lake], [lake]);
    const out = (await clipAndErase([{ key: 't', geometry: target }], [multi([square(-1, -1, 11, 11)])], [])).get('t')!;
    expect(planarArea(out)).toBeCloseTo(100, 9);
  });

  it('partKey is the same for every rotation and direction of a ring that touches itself at its smallest vertex (review m-3)', () => {
    // A ring through (0,0) twice: its smallest vertex occurs at two positions.
    const open: [number, number][] = [
      [0, 0],
      [2, 1],
      [2, 2],
      [0, 0],
      [1, 3],
      [0, 3],
    ];
    const keys = new Set<string>();
    for (let r = 0; r < open.length; r++) {
      const rotated = [...open.slice(r), ...open.slice(0, r)];
      for (const ring of [rotated, [...rotated].reverse()]) keys.add(partKey([[...ring, ring[0]!]]));
    }
    expect(keys.size).toBe(1);
  });
});
