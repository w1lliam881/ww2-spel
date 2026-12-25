/**
 * Versioned saves. A save record is `{ meta, state }`: `state` is a whole `GameState`, `meta` a small
 * copy of what a save list shows, plus `rulesVersion` and the wall-clock `savedAt`.
 * Loading migrates an old record step by step (`migrations.ts`), then validates it strictly.
 */
import { z } from 'zod';
import { parseIsoDate, RULES_VERSION, type GameState } from '../engine';
import { gameStateSchema } from './gameStateSchema';
import { CURRENT_FORMAT_VERSION, MIGRATIONS, type MigrationChain } from './migrations';

export const SAVE_SLOTS = ['auto', 'slot1', 'slot2', 'slot3'] as const;
export type SaveSlot = (typeof SAVE_SLOTS)[number];

export type SaveMeta = {
  slot: SaveSlot;
  formatVersion: number;
  /**
   * `RULES_VERSION` of the build that wrote the save. Informational: `loadSave` accepts any value,
   * because a state is self-contained and continuing it is valid. Only replaying the command log from
   * the initial state needs the same rules.
   */
  rulesVersion: number;
  dataVersion: string;
  scenarioId: string;
  date: string;
  tick: number;
  playerPolity: string | null;
  /** Wall-clock ISO time, given by the caller; never read by persistence or the engine. */
  savedAt: string;
};

export type SaveRecord = { meta: SaveMeta; state: GameState };

export const saveMetaSchema = z.strictObject({
  slot: z.enum(SAVE_SLOTS),
  formatVersion: z.int().min(0),
  rulesVersion: z.int().min(0),
  dataVersion: z.string(),
  scenarioId: z.string(),
  date: z.string(),
  tick: z.int().min(0),
  playerPolity: z.string().nullable(),
  savedAt: z.string().min(1),
}) satisfies z.ZodType<SaveMeta>;

const META_FROM_STATE = ['formatVersion', 'dataVersion', 'scenarioId', 'date', 'tick', 'playerPolity'] as const;

const saveRecordSchema = z
  .strictObject({ meta: saveMetaSchema, state: gameStateSchema })
  .superRefine(({ meta, state }, ctx) => {
    for (const key of META_FROM_STATE) {
      if (meta[key] !== state[key]) ctx.addIssue({ code: 'custom', message: 'must equal the state', path: ['meta', key] });
    }
  });

export type SaveLoadErrorCode = 'corrupt' | 'tooNew' | 'dataVersionMismatch' | 'scenarioMismatch';

export class SaveLoadError extends Error {
  override readonly name = 'SaveLoadError';
  constructor(
    readonly code: SaveLoadErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}

export function serializeSave(state: GameState, slot: SaveSlot, savedAt: string): SaveRecord {
  const { formatVersion, dataVersion, scenarioId, date, tick, playerPolity } = state;
  return { meta: { slot, formatVersion, rulesVersion: RULES_VERSION, dataVersion, scenarioId, date, tick, playerPolity, savedAt }, state };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The record's format version, read from `meta` before anything else is trusted. */
function formatVersionOf(raw: unknown): number {
  const meta = isObject(raw) && Object.hasOwn(raw, 'meta') ? raw['meta'] : undefined;
  const version = isObject(meta) && Object.hasOwn(meta, 'formatVersion') ? meta['formatVersion'] : undefined;
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0) {
    throw new SaveLoadError('corrupt', 'save has no valid meta.formatVersion');
  }
  return version;
}

/** Freezes `value` and everything reachable from it. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

/**
 * Turns an untrusted stored record into a `GameState`: migrate to the current format version, validate
 * strictly, then check that it belongs to the loaded scenario and content. A different `rulesVersion`
 * is accepted (see `SaveMeta.rulesVersion`). The input is never changed; the returned state is a fresh
 * copy whose log entries are deep-frozen, as `advance` expects of shared entries.
 */
export function loadSave(raw: unknown, expected: { dataVersion: string; scenarioId: string }, chain: MigrationChain = MIGRATIONS): GameState {
  let version = formatVersionOf(raw);
  if (version > CURRENT_FORMAT_VERSION) {
    throw new SaveLoadError('tooNew', `save format ${version} is newer than this build's ${CURRENT_FORMAT_VERSION}`);
  }
  let record = raw;
  for (; version < CURRENT_FORMAT_VERSION; version++) {
    const step = Object.hasOwn(chain, version) ? chain[version] : undefined;
    if (!step) throw new SaveLoadError('corrupt', `no migration from save format ${version}`);
    try {
      record = step(record);
    } catch (cause) {
      throw new SaveLoadError('corrupt', `migration from save format ${version} failed`, { cause });
    }
  }

  const parsed = saveRecordSchema.safeParse(record);
  if (!parsed.success) throw new SaveLoadError('corrupt', `invalid save:\n${z.prettifyError(parsed.error)}`, { cause: parsed.error });
  const state: GameState = parsed.data.state;

  if (state.scenarioId !== expected.scenarioId) {
    throw new SaveLoadError('scenarioMismatch', `save is of scenario ${state.scenarioId}, not ${expected.scenarioId}`);
  }
  if (state.dataVersion !== expected.dataVersion) {
    throw new SaveLoadError('dataVersionMismatch', `save is of data version ${state.dataVersion}, not ${expected.dataVersion}`);
  }
  for (const entry of state.eventLog) deepFreeze(entry);
  for (const entry of state.commandLog) deepFreeze(entry);
  return state;
}

/**
 * Autosave once a month: true when `date` is in another month (or year) than `prevDate`. It compares
 * months rather than testing for the 1st, because the UI sees coalesced snapshots: one snapshot can
 * jump from 01-31 to 02-02. The autosaved state is then the first snapshot of the new month, which may
 * lie a day or two after the 1st.
 */
export function shouldAutosave(prevDate: string, date: string): boolean {
  const a = parseIsoDate(prevDate);
  const b = parseIsoDate(date);
  return a.y !== b.y || a.m !== b.m;
}
