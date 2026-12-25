import { stateHash } from '../../src/engine';
import { toScenarioInput } from '../../src/content/toScenarioInput';
import { loadDataBundle } from '../../tools/data/validate-data';

/**
 * `dataVersion` must identify what the engine is given: saves and replays rely on it. It is bumped by
 * hand in data/scenarios/1936-01-01/scenario.json; this pin makes a content change without a bump fail.
 */
const PINNED = { dataVersion: '0.2.0', inputHash: '067f93f553435d89' };

it('pins the scenario input to its dataVersion', () => {
  const input = toScenarioInput(loadDataBundle());
  expect(
    { dataVersion: input.dataVersion, inputHash: stateHash(input) },
    'The scenario input changed: bump dataVersion in scenario.json, then update both values of PINNED.',
  ).toEqual(PINNED);
});
