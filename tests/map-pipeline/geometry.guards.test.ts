// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { unionByKey } from '../../tools/map-pipeline/curate/geometry';
import { multi, square } from './fixtures/curation';

// mapshaper answering with a key the caller never gave.
vi.mock('mapshaper', () => ({
  default: {
    applyCommands: async () => ({
      'out.json': JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { rid: 'zzz' }, geometry: { type: 'Polygon', coordinates: [square(0, 0, 1, 1)] } }] }),
    }),
  },
}));

describe('geometry guards', () => {
  it('throws when mapshaper returns an unknown key', async () => {
    await expect(unionByKey([{ key: 'a', geometry: multi([square(0, 0, 1, 1)]) }])).rejects.toThrow('mapshaper returned an unknown key zzz');
  });
});
