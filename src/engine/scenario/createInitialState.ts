import { compareIds } from '../core/ids';
import type { GameState, PolityState, RegionState, ScenarioInput } from '../core/types';

/** Ids that would reach or shadow `Object.prototype` machinery when used as record keys. */
const RESERVED_IDS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

/** Copies items into an id-keyed record in sorted order; throws on reserved or duplicate ids (deterministic message). */
function indexSorted<T extends { id: string }>(
  items: readonly T[],
  what: string,
  copy: (item: T) => T,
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
 * Precondition: `input` is validated content. Referential integrity (region owners/controllers/claims,
 * overlord targets, overlord cycles) is NOT re-checked here; that is the content validator's job, and
 * `topOverlord` fails loudly if it is violated. Only `opts`, reserved ids and duplicate ids are checked.
 */
export function createInitialState(input: ScenarioInput, opts: { playerPolity: string | null; seed: number }): GameState {
  const { seed } = opts;
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error(`seed must be a uint32: ${seed}`);

  const polities = indexSorted<PolityState>(input.polities, 'polity', (p) => ({ ...p, overlords: [...p.overlords] }));
  const regions = indexSorted<RegionState>(input.regions, 'region', (r) => ({ ...r, claims: [...r.claims] }));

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
