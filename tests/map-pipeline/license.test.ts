// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { checkLicenseTags } from '../../tools/map-pipeline/ohm/license';

describe('checkLicenseTags', () => {
  it('flags a CC-BY-SA way and accepts a missing tag and CC0-1.0', () => {
    const violations = checkLicenseTags([
      { type: 'way', id: 1, tags: { license: 'CC-BY-SA-2.0' } },
      { type: 'way', id: 2, tags: { highway: 'road' } },
      { type: 'way', id: 3 },
      { type: 'relation', id: 4, tags: { license: 'CC0-1.0' } },
    ]);
    expect(violations).toEqual([{ type: 'way', id: 1, license: 'CC-BY-SA-2.0' }]);
  });

  it('the allow-list is case-insensitive and covers cc0, cc0-1.0, pd and public domain', () => {
    const ok = ['cc0', 'CC0', 'cc0-1.0', 'PD', 'pd', 'Public Domain', 'public domain'];
    expect(checkLicenseTags(ok.map((license, i) => ({ type: 'relation', id: i, tags: { license } })))).toEqual([]);
  });

  it('flags any other license on a relation, including CC-BY and an empty value', () => {
    expect(
      checkLicenseTags([
        { type: 'relation', id: 7, tags: { license: 'CC-BY-4.0' } },
        { type: 'relation', id: 8, tags: { license: '' } },
      ]),
    ).toEqual([
      { type: 'relation', id: 7, license: 'CC-BY-4.0' },
      { type: 'relation', id: 8, license: '' },
    ]);
  });
});
