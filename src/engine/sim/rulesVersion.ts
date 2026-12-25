/**
 * Version of the simulation rules: the engine code and gameplay constants that turn a state and its
 * commands into the next state. Bump it whenever a golden hash changes on purpose; the pin in
 * `tests/engine/rulesVersion.test.ts` fails until both move together.
 *
 * It is written into every save (`SaveMeta.rulesVersion`), not into `GameState`. A state is
 * self-contained, so a save from other rules still loads and continues. Only replaying its command log
 * from the initial state depends on the rules being the same.
 */
export const RULES_VERSION = 1;
