import { RULES_VERSION } from '../../src/engine';
import { FIXTURE_GOLDEN, REAL_GOLDEN } from './goldens';

// Saves record RULES_VERSION (SaveMeta.rulesVersion) so that a command-log replay can tell whether it
// runs under the rules it was recorded with. The golden hashes change exactly when the rules (or the
// data) give another result, so this pin makes them move together.
it('pins RULES_VERSION together with the golden hashes', () => {
  expect(
    { RULES_VERSION, fixtureGolden: FIXTURE_GOLDEN, realGolden: REAL_GOLDEN },
    'A golden hash changed: bump RULES_VERSION in src/engine/sim/rulesVersion.ts and update this pin with both.',
  ).toEqual({ RULES_VERSION: 1, fixtureGolden: 'cc5aec4670e34999', realGolden: 'd6af0661b8afc135' });
});
