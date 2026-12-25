import type { ScenarioInput } from '../../src/engine';

type P = ScenarioInput['polities'][number];
type R = ScenarioInput['regions'][number];

export const P = (id: string, over: Partial<P> = {}): P => ({
  id,
  legalStatus: 'sovereign_state',
  overlords: [],
  playable: true,
  population: null,
  populationGrowthPpm: null,
  ...over,
});

export const R = (id: string, owner: string | null, over: Partial<R> = {}): R => ({
  id,
  kind: 'territory',
  owner,
  controller: owner,
  claims: [],
  ...over,
});

export const input = (polities: P[], regions: R[]): ScenarioInput => ({
  scenarioId: '1936-01-01',
  dataVersion: '0.1.0',
  startDate: '1936-01-01',
  polities,
  regions,
});
