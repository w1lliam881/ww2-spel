import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mapAttributionsFrom } from '../../tools/data/build-bundle';
import { DATA_DIR } from '../../tools/data/validate-data';
import { parseBundle } from '../../src/content/validate';
import { minimalBundle } from '../content/fixtures/minimalBundle';

describe('mapAttributionsFrom', () => {
  it('turns provenance attributions into bundle attributions, dropping the way bookkeeping', () => {
    const out = mapAttributionsFrom({
      attributions: [
        { ruleId: 'a', licenseId: 'CC-BY-4.0', attributionText: 'A text', commercialUse: true, verified: true, displayOnMap: true, ways: 3, relations: ['X'] },
        { ruleId: 'b', licenseId: 'unknown', attributionText: 'B text', commercialUse: null, verified: false, displayOnMap: false, ways: 1, relations: [] },
      ],
    });
    expect(out).toEqual([
      { ruleId: 'a', licenseId: 'CC-BY-4.0', text: 'A text', displayOnMap: true, verified: true },
      { ruleId: 'b', licenseId: 'unknown', text: 'B text', displayOnMap: false, verified: false },
    ]);
  });

  it('rejects a provenance without an attributions array', () => {
    expect(() => mapAttributionsFrom({})).toThrow(/attributions/);
  });

  it('keeps the IGN and Kartverket attributions of the real OHM snapshot on the map', () => {
    const prov = JSON.parse(readFileSync(join(DATA_DIR, 'raw', 'ohm', '1936-01-01', 'provenance.json'), 'utf8')) as unknown;
    const onMap = mapAttributionsFrom(prov).filter((a) => a.displayOnMap);
    expect(onMap.map((a) => a.ruleId).sort()).toEqual(['cc-by-4.0-ign-es', 'cc-by-4.0-kartverket']);
    expect(onMap.find((a) => a.ruleId === 'cc-by-4.0-kartverket')?.text).toContain('Kartverket');
  });

  it('is accepted by the bundle schema', () => {
    const b = { ...minimalBundle(), attributions: [{ ruleId: 'a', licenseId: 'CC-BY-4.0', text: 'A', displayOnMap: true, verified: true }] };
    expect(parseBundle(b).issues).toEqual([]);
  });
});
