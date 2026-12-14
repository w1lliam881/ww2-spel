// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { clipAndErase, mosaic, unionByKey } from '../../tools/map-pipeline/curate/geometry';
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
});
