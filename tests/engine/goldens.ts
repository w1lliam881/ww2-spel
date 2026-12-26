/**
 * Golden state hashes of the replay tests, shared with the `RULES_VERSION` pin
 * (`rulesVersion.test.ts`). A golden may change only on purpose; when one does, bump `RULES_VERSION`.
 */

/** The three-polity fixture with a seeded test system, 730 ticks from seed 42 (`replay.test.ts`). */
export const FIXTURE_GOLDEN = 'cc5aec4670e34999';

/** The real 1936 bundle with the registered systems, 365 ticks from seed 1 (`replay.test.ts`). */
export const REAL_GOLDEN = 'd6af0661b8afc135';
