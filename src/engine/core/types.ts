/**
 * Engine-owned input; produced from content by `src/content/toScenarioInput.ts`.
 * Ids must not be integer-like (e.g. '10'): JS orders such record keys numerically, which would
 * differ from the code-unit order of `polityIds`/`regionIds`. The content schemas enforce this.
 */
export type ScenarioInput = {
  scenarioId: string;
  dataVersion: string;
  startDate: string;
  /** `overlords` = targets of 'overlord' relationships, in data order (overlords[0] is primary). */
  polities: { id: string; legalStatus: string | null; overlords: string[]; playable: boolean }[];
  regions: { id: string; kind: string; owner: string | null; controller: string | null; claims: string[] }[];
};

export type PolityState = { id: string; legalStatus: string | null; overlords: string[]; playable: boolean };
export type RegionState = {
  id: string;
  kind: string;
  owner: string | null;
  controller: string | null;
  claims: string[];
};

/**
 * Serialisable game state. `polities`/`regions` are ordinary objects (normal prototype, key order
 * equal to `polityIds`/`regionIds`): look ids up via those lists or guard with `Object.hasOwn`,
 * never with a bare `in` or an unchecked index on untrusted ids.
 */
export type GameState = {
  formatVersion: 1;
  scenarioId: string;
  dataVersion: string;
  date: string;
  playerPolity: string | null;
  polityIds: string[];
  regionIds: string[];
  polities: Record<string, PolityState>;
  regions: Record<string, RegionState>;
};
