/** Engine-owned input; produced from content by `src/content/toScenarioInput.ts`. */
export type ScenarioInput = {
  scenarioId: string;
  dataVersion: string;
  startDate: string;
  /** `overlords` = targets of 'overlord' relationships, in data order (overlords[0] is primary). */
  polities: { id: string; legalStatus: string | null; overlords: string[]; playable: boolean }[];
  regions: { id: string; kind: string; owner: string | null; controller: string | null; claims: string[] }[];
};

export type PolityState = ScenarioInput['polities'][number];
export type RegionState = ScenarioInput['regions'][number];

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
