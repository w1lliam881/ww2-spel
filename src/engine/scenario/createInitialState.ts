import { compareIds } from '../core/ids';
import type { GameState, PolityState, RegionState, ScenarioInput } from '../core/types';

type PolityInput = ScenarioInput['polities'][number];

/** Ids that would reach or shadow `Object.prototype` machinery when used as record keys. */
const RESERVED_IDS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

/** Copies items into an id-keyed record in sorted order; throws on reserved or duplicate ids (deterministic message). */
function indexSorted<I extends { id: string }, T>(
  items: readonly I[],
  what: string,
  copy: (item: I) => T,
): { ids: string[]; byId: Record<string, T> } {
  const sorted = [...items].sort((a, b) => compareIds(a.id, b.id));
  const ids: string[] = [];
  const byId: Record<string, T> = {};
  for (const item of sorted) {
    if (RESERVED_IDS.has(item.id)) throw new Error(`reserved id: ${item.id}`);
    if (ids[ids.length - 1] === item.id) throw new Error(`duplicate ${what} id: ${item.id}`);
    ids.push(item.id);
    byId[item.id] = copy(item);
  }
  return { ids, byId };
}

/**
 * A polity is simulated only when both its population and its growth are known; otherwise both are
 * `null` in the state. Simulated quantities are integers, so non-integer input fails loudly here.
 */
function polityState(p: PolityInput): PolityState {
  const { population, populationGrowthPpm } = p;
  const simulated = population !== null && populationGrowthPpm !== null;
  if (simulated) {
    if (!Number.isSafeInteger(population) || population < 0) throw new Error(`population must be a non-negative safe integer: ${p.id} ${population}`);
    if (!Number.isSafeInteger(populationGrowthPpm)) throw new Error(`populationGrowthPpm must be a safe integer: ${p.id} ${populationGrowthPpm}`);
  }
  return {
    id: p.id,
    legalStatus: p.legalStatus,
    overlords: [...p.overlords],
    playable: p.playable,
    population: simulated ? population : null,
    populationGrowthPpm: simulated ? populationGrowthPpm : null,
    populationRemainder: 0,
  };
}

/**
 * Precondition: `input` is validated content. Referential integrity (region owners/controllers/claims,
 * overlord targets, overlord cycles) is NOT re-checked here; that is the content validator's job, and
 * `topOverlord` fails loudly if it is violated. Only `opts`, reserved ids and duplicate ids are checked.
 */
export function createInitialState(input: ScenarioInput, opts: { playerPolity: string | null; seed: number }): GameState {
  const { seed } = opts;
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error(`seed must be a uint32: ${seed}`);

  const polities = indexSorted(input.polities, 'polity', polityState);
  const regions = indexSorted<RegionState, RegionState>(input.regions, 'region', (r) => ({ ...r, claims: [...r.claims] }));

  const { playerPolity } = opts;
  if (playerPolity !== null) {
    const p = Object.hasOwn(polities.byId, playerPolity) ? polities.byId[playerPolity] : undefined;
    if (!p) throw new Error(`unknown polity: ${playerPolity}`);
    if (!p.playable) throw new Error(`polity not playable: ${playerPolity}`);
  }

  return {
    formatVersion: 1,
    scenarioId: input.scenarioId,
    dataVersion: input.dataVersion,
    seed,
    tick: 0,
    date: input.startDate,
    playerPolity,
    polityIds: polities.ids,
    regionIds: regions.ids,
    polities: polities.byId,
    regions: regions.byId,
    modifiers: [],
    eventLog: [],
    commandLog: [],
  };
}
