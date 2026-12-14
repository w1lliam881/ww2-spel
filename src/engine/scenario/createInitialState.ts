import type { GameState, PolityState, RegionState, ScenarioInput } from '../core/types';

/** Plain code-unit ordering; locale-independent so results are deterministic everywhere. */
export const compareIds = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function indexById<T extends { id: string }>(items: T[], what: string, copy: (item: T) => T): Record<string, T> {
  const out: Record<string, T> = Object.create(null) as Record<string, T>;
  for (const item of [...items].sort((a, b) => compareIds(a.id, b.id))) {
    if (item.id in out) throw new Error(`duplicate ${what} id: ${item.id}`);
    out[item.id] = copy(item);
  }
  return out;
}

export function createInitialState(input: ScenarioInput, opts: { playerPolity: string | null }): GameState {
  const polities = indexById<PolityState>(input.polities, 'polity', (p) => ({ ...p, overlords: [...p.overlords] }));
  const regions = indexById<RegionState>(input.regions, 'region', (r) => ({ ...r, claims: [...r.claims] }));

  const { playerPolity } = opts;
  if (playerPolity !== null) {
    const p = polities[playerPolity];
    if (!p) throw new Error(`unknown polity: ${playerPolity}`);
    if (!p.playable) throw new Error(`polity not playable: ${playerPolity}`);
  }

  const polityIds = Object.keys(polities).sort(compareIds);
  const regionIds = Object.keys(regions).sort(compareIds);
  return {
    formatVersion: 1,
    scenarioId: input.scenarioId,
    dataVersion: input.dataVersion,
    date: input.startDate,
    playerPolity,
    polityIds,
    regionIds,
    polities: Object.fromEntries(polityIds.map((id) => [id, polities[id] as PolityState])),
    regions: Object.fromEntries(regionIds.map((id) => [id, regions[id] as RegionState])),
  };
}
