// @vitest-environment node
/** Coverage of the 1 January 1936 polity facts (Task 8) and the data review report built from them. */
import { describe, expect, it } from 'vitest';
import { loadDataBundle } from '../../tools/data/validate-data';
import { reviewBundle } from '../../tools/data/review-report';

const bundle = loadDataBundle();
const polities = Object.values(bundle.polities);
const playable = polities.filter((p) => p.playability.playable);

describe('polity fact coverage', () => {
  it('has playable polities to check', () => expect(playable.length).toBeGreaterThan(50));

  for (const field of ['capital', 'headOfState', 'officialName'] as const) {
    it(`every playable polity has a ${field}, or a note explaining why it is unknown`, () => {
      const missing = playable.filter((p) => p[field].value === null && !(p[field].note ?? '').trim()).map((p) => p.id);
      expect(missing).toEqual([]);
    });
  }

  it('regimeCategory is always a gameplay value', () => {
    expect(polities.filter((p) => p.regimeCategory.confidence !== 'gameplay').map((p) => p.id)).toEqual([]);
  });

  it('the review lists 0 facts marked verified with fewer than 2 independent sources', () => {
    expect(reviewBundle(bundle).weakVerified).toEqual([]);
  });
});
