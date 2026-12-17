// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { mosaic, unionByKey } from '../../tools/map-pipeline/curate/geometry';
import { multi, square } from './fixtures/curation';

// mapshaper answering the way its bbox-only ring grouping can: the hole (20.5..21) of the small
// polygon is grouped with the big one, and (30..31) is a "hole" inside no outer ring (review P-1).
const BAD = {
  type: 'MultiPolygon',
  coordinates: [
    [square(0, 0, 10, 10), square(20.5, 0.5, 21, 1), square(30, 0, 31, 1)],
    [square(20, 0, 22, 2)],
  ],
};
vi.mock('mapshaper', () => ({
  default: {
    applyCommands: async () => ({
      'out.json': JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { rid: 'a', keys: ['a'] }, geometry: BAD }] }),
    }),
  },
}));

describe('geometry regroups the holes of every mapshaper result', () => {
  const expected = multi([square(0, 0, 10, 10)], [square(20, 0, 22, 2), square(20.5, 0.5, 21, 1)]);

  it('unionByKey (and clipAndErase, through the same byKey)', async () => {
    expect((await unionByKey([{ key: 'a', geometry: multi([square(0, 0, 1, 1)]) }])).get('a')).toEqual(expected);
  });

  it('mosaic', async () => {
    expect((await mosaic([{ key: 'a', geometry: multi([square(0, 0, 1, 1)]) }]))[0]!.geometry).toEqual(expected);
  });
});
