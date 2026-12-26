# Stage 2 — Simulation Core: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make time run. The game advances day by day in a Web Worker, with pause, 5 speeds and saves to IndexedDB. Each polity's population changes monthly. Every change is explained by an event-and-cause log, and all of it is deterministic and replayable.

**Architecture:**
- The engine stays pure TypeScript.
  - It gains a calendar, counter-based random streams, a canonical state hash, a command queue and log, a bounded event log, and a system registry with daily, weekly and monthly cadences.
  - Its single step function is `advance(state, commands) → state`.
- A `SimHost` is pure TypeScript with injected time. It paces ticks, and a thin worker file wraps it.
- `src/persistence` serialises saves with a migration chain into IndexedDB.
- The Zustand store talks to the sim through a small client interface. The UI adds a time bar, saves, two-value stats and a "Why?" view.

**Tech Stack:**
- Existing: Node 22, TS strict, Vite, React 19, Zustand 5, zod 4, i18next, Vitest, Testing Library, Playwright (preinstalled; never `playwright install`).
- New devDependency: `fake-indexeddb` (Apache-2.0). It is used only in unit tests.

**Spec:** `docs/superpowers/specs/2026-12-25-stage2-simulation-core-design.md`. Its authority is `docs/proposal-architecture.md` revision 4 (D9–D16, §1.3, §5.1, §5.2, §5.6); where they conflict, the architecture wins.

## Global Constraints

- **Branch, review and publishing.**
  - Work on branch `claude/zen-edison-gjznyv`.
  - Commit after each task, and only once its review has passed. Commit messages carry no model names.
  - **No push, merge, pull request or release without the owner's explicit approval (D16).**
  - One task at a time. Each task goes: test-first → task tests and full suite → independent review → fix → re-review → commit.
  - After each task, give the owner a 3–5 sentence briefing in Swedish for a beginner.
- **Test integrity.**
  - Never skip, delete, loosen or rewrite a failing test to make it pass.
  - `.skip`, `.only`, `.todo`, `xit` and `xdescribe` stay banned (guardrail).
  - A golden hash may change only when a task intentionally changes simulated behaviour. The commit message must say why.
- **Gate** (every task):
  - `npm run lint && npm run typecheck && npx vitest run && npm run check:licenses && npm run validate:data && npm run build`
  - plus `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npm run e2e -- --trace off`
- **Engine purity.**
  - `src/engine/**` imports nothing from React, `ui`, `store`, `content`, `persistence`, `worker` or `i18n`.
  - It uses no browser globals and no `node:*` modules.
  - It never uses `Math.random`, and never uses `Date` in any form (ruling R8).
  - The existing ESLint and regex guardrails must keep passing, and must be extended to the `node:` ban.
- **Determinism (D14).**
  - The same (scenario, seed, command log) gives the same `stateHash`, on any machine.
  - Iterate ids only through the sorted `polityIds` and `regionIds`.
  - Simulated quantities are integers: no floating point accumulates in state.
  - `advance` never mutates its input.
- **Open simulation (D9).**
  - No system, event or AI definition may test the game date against a historical date.
  - Cadence checks (day of week, first of month) are the only date logic allowed outside `src/engine/core/calendar.ts`.
- **Facts vs simulation (D15).**
  - `GameState` never carries `Fact` metadata: there are numbers only, and sources are referenced by string id.
  - The UI labels baseline values "1 January 1936 (historical)" and simulated values "Now (simulated)".
- **Never invent a historical fact.** Missing data means `null` / `unknown`, never 0.
  - Gameplay constants are named `*_GAMEPLAY` or live under `src/engine/systems/**/gameplay.ts`.
  - They are documented as gameplay in the code and in the UI.
- **i18n.** No user-visible string literals in `src/ui/**`. Every new key goes into both `en` and `sv`.
- **Calendar.** Dates are ISO strings `YYYY-MM-DD`, proleptic Gregorian. Tick 0 is the scenario start date `1936-01-01`. Each tick adds one day.
- **Cadences.**
  - `daily`: every tick.
  - `weekly`: ticks whose new date is a Monday.
  - `monthly`: ticks whose new date is the 1st.
- **Speeds** (days per real second), indices 1–5: `[1, 2, 5, 10, 30]`. The game starts paused at speed 1. The space bar toggles pause.
- **Saves.** Slots are `'auto' | 'slot1' | 'slot2' | 'slot3'`. The autosave runs after the tick that reaches the 1st of a month. `SAVE_FORMAT_VERSION = 1`.
- **Event log retention.** `EVENT_LOG_MAX = 5000` entries; the oldest are dropped first.

## Review Focus

1. **The tab is hidden, then shown.** The game must not burst hundreds of days in one frame. `SimHost` catches up at most `MAX_CATCHUP_TICKS = 30` ticks per loop. Test in Task 6.
2. **A corrupted save, an old save, or one from other data.** The UI shows a clear message and the running game is untouched. Test in Task 5 (`loadSave` errors) and Task 7 (dialog message).
3. **Space typed in the search box, or space on a focused button.** Space must not toggle pause while focus is in a text field, and must not toggle twice on a focused button. Test in Task 7.
4. **A polity with unknown population, or a tiny one.** It shows "not simulated", never 0 or NaN. A tiny or shrinking population never goes negative and does not stall from lost rounding. Test in Task 3.
5. **Leaving a game while it runs** (Back, or starting a new country). The old sim is disposed and no stale snapshot overwrites the new state. Test in Task 6.

---

### Task 1: Calendar, random streams and state hash

**Files:**
- Create: `src/engine/core/calendar.ts`, `src/engine/core/random.ts`, `src/engine/core/hash.ts`
- Modify: `src/engine/index.ts` (exports), `tests/guardrails/engine-purity.ts` (add a `node:` import ban)
- Test: `tests/engine/calendar.test.ts`, `tests/engine/random.test.ts`, `tests/engine/hash.test.ts`, `tests/guardrails/engine-purity.test.ts`

**Interfaces:**
- Produces:
  - `addDays(date: string, days: number): string`
  - `dayOfWeek(date: string): 0|1|2|3|4|5|6` (0 = Monday)
  - `isFirstOfMonth(date: string): boolean`
  - `daysBetween(a: string, b: string): number`
  - `parseIsoDate(date: string): { y: number; m: number; d: number }`, which throws on an invalid date
  - `rand(seed: number, systemId: string, tick: number, entityId: string, k: number): number` in [0, 1)
  - `randInt(seed, systemId, tick, entityId, k, min: number, max: number): number`, inclusive
  - `stateHash(value: unknown): string`, 16 lowercase hex characters
  - `canonicalJson(value: unknown): string`

- [ ] **Step 1: Write the failing tests.**
  - Calendar:
    - `addDays('1936-02-28', 1) === '1936-02-29'` (1936 is a leap year)
    - `addDays('1936-02-29', 1) === '1936-03-01'`
    - `addDays('1937-02-28', 1) === '1937-03-01'`
    - `addDays('1936-12-31', 1) === '1937-01-01'`
    - `addDays('1936-01-01', 366) === '1937-01-01'`
    - `dayOfWeek('1936-01-01') === 2` (a Wednesday)
    - `dayOfWeek('1936-01-06') === 0`
    - `daysBetween('1936-01-01', '1940-01-01') === 1461`
    - `parseIsoDate('1936-02-30')` throws
    - `addDays(d, n)` matches the result of n single-day steps for n = 0..800
  - Random:
    - The same arguments always give the same value.
    - Changing any one argument changes the value, checked over 1000 samples.
    - Values lie in [0, 1).
    - `randInt` stays within its bounds, and every value in [−3, 3] appears within 1000 draws.
    - The mean of 10 000 draws lies within 0.5 ± 0.02.
    - One pinned value: `rand(1, 'population', 31, 'POL', 0)` equals the constant the implementation produces. Write it into the test once and never change it.
  - Hash:
    - `canonicalJson` sorts object keys and keeps array order.
    - `stateHash({a: 1, b: 2}) === stateHash({b: 2, a: 1})`.
    - `stateHash` differs for `[1, 2]` and `[2, 1]`.
    - It rejects `NaN`, `Infinity`, functions and `undefined` values with a thrown error.
    - One pinned constant for `stateHash({x: [1, 'a', null]})`.
  - Guardrail: a source containing `from 'node:crypto'` is a violation.
- [ ] **Step 2: Run the tests and confirm they fail.**
  - Run: `npx vitest run tests/engine/calendar.test.ts tests/engine/random.test.ts tests/engine/hash.test.ts tests/guardrails/engine-purity.test.ts`
  - Expected: FAIL (the modules are missing; the guardrail does not detect `node:crypto` yet).
- [ ] **Step 3: Implement.**
  - **Calendar:** use days-from-civil integer arithmetic (Howard Hinnant's algorithm). No `Date`.
  - **Random:** hash the strings to uint32 with FNV-1a 32. Mix (seed, systemHash, tick, entityHash, k) with a 32-bit avalanche finaliser in the style of murmur3 `fmix32`, using `Math.imul` and `>>> 0`. Return `u32 / 2**32`.
  - **Hash:** FNV-1a 64 over the UTF-8 code units of `canonicalJson`, using `BigInt` (deterministic and pure).
- [ ] **Step 4: Run the tests and confirm they pass.** Use the same command as Step 2. Expected: PASS.
- [ ] **Step 5: Run the gate, then commit.** Commit message: `Add engine calendar, counter-based random streams and state hash`.

### Task 2: GameState v1, tick pipeline, commands, event log and replay

**Files:**
- Modify:
  - `src/engine/core/types.ts`
  - `src/engine/scenario/createInitialState.ts`
  - `src/engine/index.ts`
- Create:
  - `src/engine/sim/advance.ts`
  - `src/engine/sim/systems.ts` (the registry)
  - `src/engine/sim/commands.ts`
  - `src/engine/sim/eventLog.ts`
  - `tests/guardrails/historical-dates.ts`
- Test:
  - `tests/engine/advance.test.ts`
  - `tests/engine/replay.test.ts`
  - `tests/engine/createInitialState.test.ts` (extended)
  - `tests/guardrails/historical-dates.test.ts`

**Interfaces:**
- Consumes: everything Task 1 produces.
- Produces:
  - **`GameState`**, v1 adds these fields:
    - `seed: number` (a uint32)
    - `tick: number`
    - `modifiers: Modifier[]` (sorted by `id`)
    - `eventLog: EventEntry[]`
    - `commandLog: CommandLogEntry[]`
    - `formatVersion` stays `1`.
  - **`Modifier = { id: string; target: string; stat: string; op: 'add' | 'mul'; value: number; source: string; expires: number | null }`**
    - `expires` is a tick, and modifiers expire at the start of that tick.
    - No system writes modifiers in Stage 2. `advance` removes expired ones.
  - **`EventEntry = { seq: number; tick: number; type: string; subjects: string[]; factors: Factor[]; effects: Effect[] }`**
    - `Factor = { id: string; value: number; source: string }`
    - `Effect = { target: string; stat: string; from: number; to: number }`
    - `source` is a string reference: `fact:<polityId>.<field>`, `gameplay:<constantName>` or `state:<path>`.
  - **`Command = { type: 'debug.mark'; issuer: string; label: string }`**
    - The union is extended in later stages.
    - `debug.mark` changes no simulated value. It only produces an `EventEntry` of type `debug.mark`.
  - **`CommandLogEntry = { tick: number; command: Command }`**
  - **`SystemDef = { id: string; cadence: 'daily' | 'weekly' | 'monthly'; run(state: GameState, ctx: SystemContext): void }`**
    - Each `run` gets a draft copy, and `advance` owns the copying.
    - `SystemContext = { tick: number; date: string; rand(entityId: string, k: number): number; randInt(entityId: string, k: number, min: number, max: number): number; log(e: Omit<EventEntry, 'seq' | 'tick'>): void }`
  - **`SYSTEMS: readonly SystemDef[]`**, run in this fixed order. It is empty in this task.
  - **`advance(state: GameState, commands: readonly Command[], systems?: readonly SystemDef[]): GameState`**
    - It moves exactly one day.
    - Order: tick+1 and the date → drop expired modifiers → apply the commands in the given order and append them to `commandLog` → run the due systems in registry order → trim the log to `EVENT_LOG_MAX`.
  - **`replay(initial: GameState, log: readonly CommandLogEntry[], ticks: number, systems?): GameState`**
  - **`createInitialState(input, opts: { playerPolity: string | null; seed: number })`**
    - It throws on the ids `__proto__`, `constructor` and `prototype`, with the message `reserved id: <id>`.

- [ ] **Step 1: Write the failing tests.**
  - `advance`:
    - One call moves `tick` 0→1 and the date `1936-01-01`→`1936-01-02`.
    - The input is deep-equal to its own earlier clone afterwards (no mutation).
    - A daily test system runs on every tick.
    - A weekly test system first runs at tick 5 (`1936-01-06`, a Monday), then every 7 ticks.
    - A monthly test system runs at tick 31 (`1936-02-01`) and tick 60 (`1936-03-01`).
    - A `debug.mark` command appears in `commandLog` with the new tick, and produces one `EventEntry`.
    - An `expires: 3` modifier is gone after tick 3.
    - With a system that logs 10 entries a tick, the log stays at 5000 after 600 ticks and `seq` stays strictly increasing.
  - `replay`:
    - Fixture: `tests/engine/helpers.ts` scenario, seed 42, `debug.mark` at ticks 3 and 400, and a test system that uses `ctx.rand`.
    - Running 730 ticks live and replaying from the command log give the same `stateHash`.
    - That hash equals a golden constant in `tests/engine/replay.test.ts`.
    - A different seed gives a different hash.
  - `createInitialState`:
    - A polity id `__proto__` throws `reserved id: __proto__`.
    - `seed` is stored.
    - `tick === 0`.
    - The logs are empty.
  - Historical-dates guardrail:
    - It scans `src/engine/**` except `core/calendar.ts`.
    - Flagged: any string literal matching `\d{4}-\d{2}-\d{2}`, and any numeric literal from 1800 to 2099.
    - Self-test: `if (date === '1936-03-07')` and `year >= 1939` are flagged; `isFirstOfMonth(date)` is not.
- [ ] **Step 2: Run the tests and confirm they fail.**
  - Run: `npx vitest run tests/engine tests/guardrails/historical-dates.test.ts`
  - Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Copy-on-write: `structuredClone` of the state once per `advance`. Systems mutate only that draft. Measure it: 365 ticks on the real bundle must take under 1 s in Node. If they don't, copy per field instead.
  - Update the callers: `src/store/gameStore.ts` passes `seed: 1` for the selection-screen preview state. The real seed arrives in Task 6.
- [ ] **Step 4: Run the tests and confirm they pass.** Use the same command, plus `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Run the gate, then commit.** Commit message: `Add GameState v1 tick pipeline, command and event logs, and replay`.

### Task 3: Baseline population growth and the monthly population system

**Files:**
- Modify:
  - `tools/research/maddison-import.ts` (adds the 1930 value and the growth fact)
  - `src/content/schema/polity.ts` (`populationGrowth`)
  - `data/scenarios/1936-01-01/polities/*.json` (regenerated by `npm run research:maddison`)
  - `src/content/toScenarioInput.ts`
  - `src/engine/core/types.ts`
  - `src/engine/scenario/createInitialState.ts`
  - `src/engine/sim/systems.ts`
  - `tools/data/review-report.ts` and its regenerated `docs/reports/stage1-data-review.md`, if they list facts
- Create:
  - `src/engine/systems/population/population.ts`
  - `src/engine/systems/population/gameplay.ts`
- Test:
  - `tests/research/maddison-import.test.ts` (extended)
  - `tests/engine/population.test.ts`
  - `tests/engine/replay.test.ts` (a second golden, on the real bundle)
  - `tests/content/toScenarioInput.test.ts`

**Interfaces:**
- Consumes: from Task 2, `SystemDef`, `SystemContext`, `SYSTEMS` and `EventEntry`.
- Produces:
  - **Polity content.** `populationGrowth: Fact<{ annualPpm: number; fromYear: 1930; toYear: 1936 }>`.
    - Method: `annualPpm = round(((pop1936 / pop1930) ** (1/6) − 1) × 1e6)`, computed offline in the tool.
    - Confidence `estimated`, source `maddison-2023`.
    - The note starts `single source; not cross-checked; derived:` and says that border changes between 1930 and 1936 inside the MPD series are not adjusted.
    - The fact is `unknown` when either year is missing. It is never interpolated.
  - **`ScenarioInput.polities[i]`** adds `population: number | null` and `populationGrowthPpm: number | null`.
  - **`PolityState`** adds:
    - `population: number | null` (`null` = not simulated)
    - `populationGrowthPpm: number | null`
    - `populationRemainder: number` (an integer carry in units of person × ppm/12)
  - **`POPULATION_VARIATION_PPM_GAMEPLAY = 2000`**: each month the polity's annual rate varies by `randInt(polityId, 0, −2000, 2000)`.
  - **`populationSystem: SystemDef`** with id `'population'`, cadence `'monthly'`, and integer-only arithmetic.
    - `numer = pop × (growthPpm + variation) + remainder`
    - `delta = trunc(numer / 12e6)`
    - `remainder = numer − delta × 12e6`
    - `pop = max(0, pop + delta)`
    - `pop × ppm` stays below 2^53. Assert this in a test with pop = 5e8 and ppm = 1e5.
  - **One `EventEntry` per simulated polity per month.**
    - `type: 'population.monthly'`, `subjects: [polityId]`
    - `factors`:
      - `{id: 'baseGrowth', value: growthPpm, source: 'fact:<id>.populationGrowth'}`
      - `{id: 'variation', value: v, source: 'gameplay:POPULATION_VARIATION_PPM_GAMEPLAY'}`
    - `effects`: `[{target: id, stat: 'population', from, to}]`

- [ ] **Step 1: Write the failing tests.**
  - The tool, from rows (POL: 1930 = 30 000, 1936 = 32 000, in thousands):
    - `annualPpm === 10814` (check this value by hand when writing the test).
    - With the 1930 row missing, it is `unknown` with a "not interpolated" note.
  - The system:
    - A polity with pop 1 000 000 and growth 12 000 ppm, with variation forced to 0 (an injected rand), reaches exactly 1 001 000 after one month.
    - A polity with pop 1000 and growth 1200 ppm, variation 0, is exactly 1001 after 12 months and 1012 after 120 months (the remainder carries; without it the population would never change).
    - Pop 5 with growth −1 000 000 ppm never goes below 0.
    - `population: null` is skipped and logs nothing.
    - Each simulated polity gets exactly one log entry per month, with the factors above.
    - No change happens on non-monthly ticks.
  - The real bundle: after 365 ticks from seed 1, `stateHash` equals the golden. The polities with known growth change; the others stay `null`.
- [ ] **Step 2: Run the tests and confirm they fail.**
  - Run: `npx vitest run tests/research tests/engine/population.test.ts tests/engine/replay.test.ts`
  - Expected: FAIL.
- [ ] **Step 3: Implement, regenerate the data, and register the system.**
  - Run `npm run research:maddison`; it is offline and reads the pinned file.
  - Register `populationSystem` in `SYSTEMS`.
  - Record in the task report how many polities have known growth, and list any with |annualPpm| > 30 000 for the owner review in `docs/research/owner-review-stage1.md` §"Population growth".
- [ ] **Step 4: Run the tests, `npm run validate:data` and the full suite, and confirm they pass.**
- [ ] **Step 5: Run the gate, then commit.** Commit message: `Add baseline population growth and monthly population system`.

### Task 4: Entry checkpoint — GameState v1 review and freeze

**Files:**
- Create: `docs/architecture/gamestate-v1.md`, `tests/engine/gamestate-shape.test.ts`

**Interfaces:**
- Consumes: the `GameState` from Tasks 2–3.
- Produces: a frozen v1 shape. From here on, any change to `GameState` needs a save migration (Task 5).

- [ ] **Step 1: Write `gamestate-shape.test.ts`.**
  - It derives a key-and-type skeleton from `createInitialState` on the real bundle: nested key names plus `typeof` at each leaf, with arrays reduced to their first element.
  - It compares the skeleton to an inline snapshot. It fails on any added, removed or retyped field.
- [ ] **Step 2: Write `docs/architecture/gamestate-v1.md`.** For every field it gives the meaning, the unit, the invariants (sorted, integer, bounded), and which of D9–D15 it serves. It lists what Stage 3 is expected to add, and how a migration would add it.
- [ ] **Step 3: Get the independent review.** The controller dispatches a reviewer against D9–D15, the architecture §1.3 and §5, and this plan's Global Constraints. The reviewer's findings are fixed in this task, before Task 5 starts. The review result goes in the doc's last section.
- [ ] **Step 4: Run the gate, then commit.** Commit message: `Document and freeze GameState v1`.

### Task 5: Save format, migration chain and IndexedDB store

**Files:**
- Create:
  - `src/persistence/saveFormat.ts`
  - `src/persistence/migrations.ts`
  - `src/persistence/saveStore.ts`
  - `src/persistence/gameStateSchema.ts` (zod)
- Modify: `package.json` (devDependency `fake-indexeddb`), `tests/setup.ts` if needed
- Test: `tests/persistence/saveFormat.test.ts`, `tests/persistence/saveStore.test.ts`

**Interfaces:**
- Consumes: from Task 4, `GameState` v1; `stateHash`; `advance`.
- Produces:
  - `type SaveSlot = 'auto' | 'slot1' | 'slot2' | 'slot3'`
  - `type SaveMeta = { slot: SaveSlot; formatVersion: number; dataVersion: string; scenarioId: string; date: string; tick: number; playerPolity: string | null; savedAt: string }`
    - `savedAt` is a wall-clock ISO string taken in persistence, never in the engine.
  - `type SaveRecord = { meta: SaveMeta; state: GameState }`
  - `serializeSave(state: GameState, slot: SaveSlot, savedAt: string): SaveRecord`
  - `loadSave(raw: unknown, expected: { dataVersion: string; scenarioId: string }, chain?: MigrationChain): GameState`
    - It throws `SaveLoadError` with `code: 'corrupt' | 'tooNew' | 'dataVersionMismatch' | 'scenarioMismatch'`.
  - `type MigrationChain = Record<number, (raw: unknown) => unknown>`
    - Key `n` migrates v`n` to v`n+1`.
    - `MIGRATIONS` is empty at v1.
  - `interface SaveStore { list(): Promise<SaveMeta[]>; read(slot): Promise<unknown | null>; write(rec: SaveRecord): Promise<void>; remove(slot): Promise<void> }`
  - `createIdbSaveStore(dbName = 'ww2-saves'): SaveStore`
  - `createMemorySaveStore(): SaveStore`
  - `shouldAutosave(prevDate: string, date: string): boolean`

- [ ] **Step 1: Write the failing tests.**
  - Round trip: run 40 ticks, serialise, then `JSON.parse(JSON.stringify(...))`, then `loadSave`, then run 60 more ticks. The result has the same `stateHash` as 100 straight ticks.
  - Corrupt input:
    - `loadSave({})` gives `corrupt`.
    - A missing `tick` gives `corrupt`.
    - A polity key `__proto__` gives `corrupt`.
    - `formatVersion: 2` gives `tooNew`.
    - Another `dataVersion` gives `dataVersionMismatch`.
  - A fixture chain `{1: addFieldX}` with a fake target of v2 migrates a v1 record. That proves the chain is applied in order.
  - `shouldAutosave('1936-01-31', '1936-02-01') === true`; `shouldAutosave('1936-02-01', '1936-02-02') === false`.
  - The IDB store (fake-indexeddb): write `slot1`, then `list()` shows its meta; overwriting the slot replaces it; `remove` deletes it; `read` of an empty slot gives `null`.
- [ ] **Step 2: Run the tests and confirm they fail.**
  - Run: `npx vitest run tests/persistence`
  - Expected: FAIL.
- [ ] **Step 3: Implement.** `gameStateSchema` is a strict zod schema that mirrors `docs/architecture/gamestate-v1.md`. `loadSave` validates it after migrating.
- [ ] **Step 4: Run the tests and confirm they pass.** Then run `npm run check:licenses`. Expected: PASS.
- [ ] **Step 5: Run the gate, then commit.** Commit message: `Add versioned saves with migration chain and IndexedDB store`.

### Task 6: Sim host, Web Worker and store integration

**Files:**
- Create:
  - `src/worker/simHost.ts`
  - `src/worker/protocol.ts`
  - `src/worker/sim.worker.ts`
  - `src/worker/simClient.ts`
- Modify: `src/store/gameStore.ts`
- Test: `tests/worker/simHost.test.ts`, `tests/store/gameStore.test.ts` (extended)

**Interfaces:**
- Consumes:
  - From Task 2: `advance`, `GameState`, `Command`.
  - From Task 5: `serializeSave`, `loadSave`, `SaveStore`, `shouldAutosave`.
- Produces:
  - **`SPEEDS = [1, 2, 5, 10, 30] as const`** and **`MAX_CATCHUP_TICKS = 30`**.
  - **`class SimHost`**
    - Constructor: `{ state: GameState; now(): number; schedule(cb: () => void): () => void; emit(s: GameState): void }`
    - Methods: `play()`, `pause()`, `setSpeed(i: 1|2|3|4|5)`, `submit(c: Command)`, `getState(): GameState`, `replaceState(s: GameState)`, `dispose()`.
    - The commands submitted between ticks are applied at the next tick.
    - It emits at most once per scheduled loop, sending the latest state only.
  - **Protocol:**
    - UI → worker: `{t:'init', state} | {t:'play'} | {t:'pause'} | {t:'speed', i} | {t:'command', c} | {t:'getState', id} | {t:'replace', state}`
    - Worker → UI: `{t:'snapshot', state} | {t:'state', id, state} | {t:'error', message}`
  - **`interface SimClient { play(); pause(); setSpeed(i); submit(c); getState(): Promise<GameState>; replace(s); onSnapshot(cb): () => void; dispose() }`**
    - `createWorkerSimClient(initial)` uses `new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' })`.
    - `createInProcessSimClient(initial, deps)` wraps `SimHost` directly, for tests.
  - **Store additions:**
    - Fields: `running: boolean`, `speed: 1|2|3|4|5`, `saves: SaveMeta[]`, `saveError: string | null`.
    - Actions: `togglePause()`, `setSpeed(i)`, `saveTo(slot)`, `loadFrom(slot)`, `refreshSaves()`.
    - `startGame(id)` creates the client with seed 1 and starts paused.
    - `back()` and a second `startGame` dispose the client.
    - `configureSim({ createClient, saveStore, clock })` injects dependencies for tests.
    - The defaults are the worker client, the IDB store and `() => new Date().toISOString()`.
  - **Autosave:** when a snapshot's date satisfies `shouldAutosave(prev, date)`, the store writes slot `'auto'`.

- [ ] **Step 1: Write the failing tests.**
  - `SimHost` with a fake clock:
    - At speed 3 (5 days/s), 1000 ms of play gives tick 5.
    - Paused, nothing advances.
    - A 60 000 ms gap advances at most 30 ticks in one loop.
    - A submitted command is applied at the next tick.
    - After `dispose`, `emit` is never called again.
  - The store, with the in-process client and the memory store:
    - `startGame('POL')` starts paused at `1936-01-01`, with `running === false`.
    - `togglePause` sets `running`.
    - A snapshot of `1936-02-01` triggers one autosave to `'auto'`.
    - `saveTo('slot1')` followed by `loadFrom('slot1')` restores the same `stateHash`.
    - `loadFrom` of a corrupt record sets `saveError` and leaves `state` unchanged.
    - After `back()`, a snapshot from the disposed client is ignored.
    - `startGame('GER')` right after `startGame('POL')` shows only GER snapshots.
- [ ] **Step 2: Run the tests and confirm they fail.**
  - Run: `npx vitest run tests/worker tests/store`
  - Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The worker file only wires the protocol to a `SimHost`. Its `schedule` is `setTimeout(cb, 16)`, and it uses `performance.now()`.
  - ESLint: allow `self` and worker globals in `src/worker/**` only.
- [ ] **Step 4: Run the tests and confirm they pass.** Then run `npm run build` (Vite must bundle the worker). Expected: PASS.
- [ ] **Step 5: Run the gate, then commit.** Commit message: `Run the simulation in a Web Worker with pacing, speeds and autosave`.

### Task 7: Time bar, saves dialog, simulated stats and the "Why?" view

**Files:**
- Create:
  - `src/ui/game/TimeBar.tsx`
  - `src/ui/game/SavesDialog.tsx`
  - `src/ui/game/WhyPanel.tsx`
  - CSS next to each
- Modify:
  - `src/ui/game/GameScreen.tsx` (remove the Stage 1 notice)
  - `src/ui/polity/PolityInfoPanel.tsx`
  - `src/ui/App.tsx` and `src/store/gameStore.ts` (R55: `creditsFrom`)
  - `src/i18n/locales/{en,sv}/ui.json`
- Test:
  - `tests/ui/timeBar.test.tsx`
  - `tests/ui/savesDialog.test.tsx`
  - `tests/ui/whyPanel.test.tsx`
  - `tests/ui/polityInfoPanel.test.tsx` (extended)
  - `tests/ui/credits.test.tsx` (extended)

**Interfaces:**
- Consumes:
  - From Task 6: the store fields and actions.
  - From Task 2: `EventEntry`.
  - The bundle `sources`, to resolve `fact:` factor sources to citations.
- Produces:
  - **The time bar:**
    - The date, through `formatGameDate`.
    - A play/pause button with `aria-pressed`.
    - 5 speed buttons, each with `aria-label` "Speed N".
    - A Saves button.
  - **The saves dialog:** 4 slots, each with its date, country and save time. Each slot has a Save button (not on `auto`) and a Load button. Errors are shown with a translated message for each `SaveLoadError` code.
  - **The info panel during a game:**
    - It keeps its "1 January 1936 (historical)" section unchanged.
    - It adds a "Now (simulated)" section with the population from `GameState`.
    - It shows "Not simulated" when the population is `null`.
    - It has a "Why?" button that opens `WhyPanel` for that polity.
  - **`WhyPanel`:**
    - It shows the last 12 `population.monthly` entries for the polity, newest first.
    - For each it gives the date, from → to, and the factors.
    - `fact:` sources become source titles from the bundle, labelled "historical estimate".
    - `gameplay:` sources are labelled "gameplay value".
  - **R55:** opening credits from the game and pressing Back returns to the game, with its state and the sim paused but intact.

- [ ] **Step 1: Write the failing tests.**
  - Space:
    - Space toggles pause.
    - Space while the search `<input>` is focused does not.
    - Space on the focused play button toggles exactly once.
  - Speed buttons: clicking "Speed 4" calls `setSpeed(4)` and marks it pressed.
  - Saves dialog:
    - A `dataVersionMismatch` error renders the en text "This save was made with different game data and cannot be loaded."
    - The same in sv: "Sparfilen gjordes med andra speldata och kan inte laddas."
  - Info panel:
    - It shows both labels with different numbers after one simulated month.
    - "Not simulated" appears for a polity with `population: null`.
    - No `NaN` text appears anywhere.
  - `WhyPanel`: it shows the "Maddison" source title and the "gameplay value" label.
  - Credits: credits → Back returns to `screen === 'game'` with the same `tick`.
  - i18n: every new key exists in both `en` and `sv`. The existing i18n test enforces this.
- [ ] **Step 2: Run the tests and confirm they fail.**
  - Run: `npx vitest run tests/ui`
  - Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Follow the existing TopBar, button and panel styles.
  - Deferred minors on touched screens: fix "an empty-string fact renders blank" (show Unknown). Every other Stage 1 deferred minor stays deferred and is listed in the Task 8 acceptance report.
  - The map must not re-project on a snapshot: `WorldMap` already derives fills from the owner. Check this with React Profiler or a render-count test of the projected paths, with paths created once.
- [ ] **Step 4: Run the tests and confirm they pass.** Run them along with lint (the i18n literal rule). Expected: PASS.
- [ ] **Step 5: Run the gate, then commit.** Commit message: `Add time controls, saves dialog, simulated stats and Why view`.

### Task 8: End-to-end check and Stage 2 acceptance

**Files:**
- Modify: `tests/e2e/smoke.spec.ts` (or a new `tests/e2e/time.spec.ts`), `.github/workflows/ci.yml` (only if a new script is needed)
- Create: `docs/reports/stage2-acceptance.md`, `docs/reports/stage2-game.png` (generated by `npm run screenshots`, extended)

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Write the e2e tests** (real browser, real worker, real IndexedDB).
  - Start Poland; the date shows 1 January 1936 and the game is paused.
  - Press Space at speed 5 and wait until the date passes 1 February 1936.
  - Pause; the date stays the same for 1 s.
  - Save to slot 1, reload the page, start Poland, load slot 1. The same date is shown.
  - The info panel shows a "Now (simulated)" population that differs from the historical one.
  - "Why?" lists a Maddison source.
- [ ] **Step 2: Run them.**
  - Run: `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npm run e2e -- --trace off`
  - Expected: PASS, including the 6 Stage 1 tests.
- [ ] **Step 3: Write `stage2-acceptance.md`.**
  - One PASS, FAIL or PENDING row per spec goal (1–12) and per Review Focus item, each with its evidence: the test name or a screenshot.
  - The golden hashes.
  - The timing of 365 ticks on the real bundle.
  - Known limits.
  - A Swedish summary for the owner.
- [ ] **Step 4: Run the gate, then commit.** Commit message: `Add Stage 2 end-to-end test and acceptance report`.
- [ ] **Step 5: STOP.** Present the acceptance report to the owner. Ask for approval to push.
