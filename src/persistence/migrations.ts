/** The `GameState.formatVersion` this build writes and reads. */
export const CURRENT_FORMAT_VERSION = 1;

/**
 * Save migrations: key `n` turns a raw save record (`{ meta, state }`) of format version `n` into one of
 * version `n + 1`, including both `formatVersion` fields. Each step is a pure function of the old
 * record; it never reads the content bundle and never invents a historical value
 * (docs/architecture/gamestate-v1.md). `loadSave` validates the result only after the last step.
 */
export type MigrationChain = Record<number, (raw: unknown) => unknown>;

/** Empty at version 1: there is nothing older to migrate from. */
export const MIGRATIONS: MigrationChain = Object.freeze({});
