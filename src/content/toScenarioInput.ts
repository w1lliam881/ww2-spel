import type { ScenarioInput } from '../engine';
import type { ScenarioBundle } from './schema';

const byId = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function toScenarioInput(b: ScenarioBundle): ScenarioInput {
  return {
    scenarioId: b.manifest.id,
    dataVersion: b.manifest.dataVersion,
    startDate: b.manifest.startDate,
    polities: Object.values(b.polities)
      .map((p) => ({
        id: p.id,
        legalStatus: p.legalStatus.value,
        overlords: p.relationships.filter((r) => r.type === 'overlord').map((r) => r.with),
        playable: p.playability.playable,
      }))
      .sort(byId),
    regions: Object.values(b.regions)
      .map((r) => ({ id: r.id, kind: r.kind, owner: r.owner, controller: r.controller, claims: [...r.claims] }))
      .sort(byId),
  };
}
