/**
 * Engine-owned input; produced from content by `src/content/toScenarioInput.ts`.
 * Ids must not be integer-like (e.g. '10'): JS orders such record keys numerically, which would
 * differ from the code-unit order of `polityIds`/`regionIds`. The content schemas enforce this.
 */
export type ScenarioInput = {
  scenarioId: string;
  dataVersion: string;
  startDate: string;
  /**
   * `overlords` = targets of 'overlord' relationships, in data order (overlords[0] is primary).
   * `population` (persons) and `populationGrowthPpm` (annual, parts per million) are the baseline
   * values, `null` when unknown.
   */
  polities: {
    id: string;
    legalStatus: string | null;
    overlords: string[];
    playable: boolean;
    population: number | null;
    populationGrowthPpm: number | null;
  }[];
  regions: { id: string; kind: string; owner: string | null; controller: string | null; claims: string[] }[];
};

export type PolityState = {
  id: string;
  legalStatus: string | null;
  overlords: string[];
  playable: boolean;
  /** Persons, an integer; `null` = not simulated (population or growth unknown). */
  population: number | null;
  /** Baseline annual growth in parts per million, an integer; `null` exactly when `population` is. */
  populationGrowthPpm: number | null;
  /** Integer carry of the population system, in units of person × ppm / 12 (one month at 1 ppm). */
  populationRemainder: number;
};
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
  /** A uint32; with the command log it fully determines every random draw. */
  seed: number;
  /** Days since the scenario start: tick 0 is `startDate`, and each `advance` adds one. */
  tick: number;
  date: string;
  playerPolity: string | null;
  polityIds: string[];
  regionIds: string[];
  polities: Record<string, PolityState>;
  regions: Record<string, RegionState>;
  /** Sorted by `id`. */
  modifiers: Modifier[];
  /** Oldest first, at most `EVENT_LOG_MAX` entries. */
  eventLog: EventEntry[];
  /** Every command ever applied, in order. */
  commandLog: CommandLogEntry[];
};

/**
 * A change to `target`'s `stat` from `source` (§1.3: stats are base plus modifiers).
 * `expires` is a tick: the modifier is removed at the start of that tick (`null` = permanent).
 * No Stage 2 system writes modifiers; `advance` only expires them.
 */
export type Modifier = {
  id: string;
  target: string;
  stat: string;
  op: 'add' | 'mul';
  value: number;
  source: string;
  expires: number | null;
};

/** `source` references, never embeds: `fact:<polityId>.<field>`, `gameplay:<constantName>` or `state:<path>`. */
export type Factor = { id: string; value: number; source: string };
export type Effect = { target: string; stat: string; from: number; to: number };

/** One explained change (D10). `seq` grows by one per entry ever written, so it survives trimming. */
export type EventEntry = { seq: number; tick: number; type: string; subjects: string[]; factors: Factor[]; effects: Effect[] };

/** Everything a player or AI can ask of the engine. Later stages extend the union. */
export type Command = { type: 'debug.mark'; issuer: string; label: string };

/** `tick` is the tick the command was applied on, i.e. the tick the `advance` call produced. */
export type CommandLogEntry = { tick: number; command: Command };
