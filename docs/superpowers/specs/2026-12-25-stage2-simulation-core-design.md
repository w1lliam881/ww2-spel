# Stage 2: simulation core — design

Status: approved in conversation on 2026-12-25 ("gör så"). The owner picked option A for the first monthly system.
Authority: `docs/proposal-architecture.md` (revision 4), D9–D16 and §1.3, §5.1, §5.2, §5.6. If this design conflicts with the architecture, the architecture wins.

## Intent and why

Today the game is a static map of 1 January 1936. The owner wants to see the world change. Stage 2 makes time run, day by day:
- The player can pause, change speed, save and load.
- Every change can be explained ("Why?").
- Everything is deterministic: the same scenario, seed and commands always give the same result.

The core must be solid enough for Stages 3–6 to add systems without rewrites.

## Goals

1. **Time.**
   - One tick is one day.
   - Pure calendar arithmetic in the engine, with no `Date` (ruling R8).
   - Systems run in a fixed order, each on a declared cadence: daily, weekly (Mondays) or monthly (the 1st).
2. **Controls.**
   - A time bar at the top of the game screen shows the date, a pause/play button and 5 speeds.
   - The space bar toggles pause.
   - The game starts paused.
3. **Web Worker.**
   - The engine runs in a worker.
   - The UI gets throttled read-only snapshots: at most one per animation frame, and the latest one wins.
   - Tests and Node can run the same engine headless.
4. **Determinism (D14).**
   - `GameState` gains `seed` and `tick`.
   - Randomness comes from `rand(seed, systemId, tick, entityId, k)`, a counter-based hash with no mutable generator.
   - Ids are iterated in sorted order.
   - Values that accumulate (population) are integers or fixed-point.
   - A replay test runs (scenario, seed, command log) twice and gets the same state hash.
   - CI checks that hash against a committed golden value.
5. **Commands.**
   - Commands are queued and applied at the start of a tick.
   - The player and the AI use the same commands.
   - Every applied command goes into a command log, which is stored in saves.
   - Stage 2 has no gameplay commands for the player. The pipeline is built and tested with commands that do not change history. The first real player commands come in Stage 3.
   - Pause and speed belong to the host, not the engine.
6. **Saves.**
   - Saves go to IndexedDB with `formatVersion`, `dataVersion` and a migration chain. The chain is tested with at least one fixture migration.
   - There are 3 manual slots and 1 autosave. The autosave is written on the first snapshot of each new month. Snapshots are coalesced, so it can be a day or two after the 1st.
   - Load restores the exact state. A loaded game continues identically to the unsaved one, and a test checks this by hash.
   - A save whose `dataVersion` does not match the current data is refused with a clear message. The game does not crash.
7. **Event-and-cause log (D10).**
   - Each entry is `{tick, type, subjects, factors, effects}`.
   - Each factor is `{id, value, source}`, and the source points to the state or fact that produced it.
   - The log is bounded, with a documented retention rule.
   - A "Why?" view in the UI reads the log directly.
8. **First monthly system: population (option A).**
   - On the 1st of each month, each polity's population changes by its baseline growth rate plus a small seeded variation.
   - **Growth rate.** It is the average annual growth from the MPD 2023 population for 1930 to 1936, taken from the pinned file and computed by the research tool. It is stored in the baseline as an `estimated` fact with a method note. The engine converts it to a monthly rate in fixed point.
   - **Variation.** The variation is a gameplay value, labelled as such, and drawn from the population system's random stream.
   - **Missing data.** A polity with no 1930 or 1936 value gets an `unknown` growth fact and is not simulated. The UI says "not simulated" for it, never 0 %.
   - **Why?** The view for a population lists the factors: the base rate with its Maddison source, and the variation labelled gameplay.
9. **Facts vs simulation (D15; fixes R54).**
   - The info panel shows two labelled values for simulated stats: "1 January 1936 (historical)" from the bundle facts, and "Now (simulated)" from `GameState`.
   - The UI must never show a simulated value as a historical fact, or a historical fact as the current value.
10. **Stage 1 carry-overs.**
    - R55: "Back" from credits during a game returns to the game, not to country selection.
    - The `__proto__` id handling in `GameState` lookups must be safe.
    - Deferred minors on the touched screens are triaged during planning.
11. **Guardrail (D9).**
    - A test bans date-literal conditions in system, event and AI definitions.
    - It also bans engine code that compares the calendar date with a historical date.
    - A cadence check ("is it the 1st of the month?") is allowed. A specific date ("1936-03-07") is not.
12. **Entry checkpoint.**
    - An independent reviewer checks `GameState` v1 against D9–D15 before the save format is frozen. That review comes before any save code is committed.
    - The owner sees the result in the Swedish briefing. It does not block work unless the reviewer finds a defect.

## Non-goals

- Territories and finer regions (Stage 3a).
- Society, economy and other systems beyond population.
- AI, diplomacy and war.
- Historical events of any kind.
- Multiplayer and cloud saves.

## Anti-goals (failure even if it works)

- Any history that is scripted or triggered by a date (D9).
- Simulated numbers shown as historical facts (D15).
- Non-determinism: `Math.random`, `Date`, wall-clock timing inside the engine, or iteration over unsorted ids.
- The UI freezing or the map re-projecting on each tick. Fills must change only when ownership changes.
- A save format that is hard to migrate, such as storing derived or React state.

## Constraints

Every Stage 1 Global Constraint still applies:
- The engine import bans stay in force.
- Facts stay separate from logic.
- Every source is credited.
- Builds are byte-identical.
- Each task is reviewed before it is committed.
- Nothing is pushed or merged without the owner's approval.
- After each piece of work the owner gets a Swedish briefing for beginners.

## Approaches considered

- **A. Population as the first monthly system (chosen).** It is visible and needs the fewest invented numbers: the growth rate comes from data, and the variation is small and labelled as gameplay. The owner chose it.
- **B. GDP growth.** It feels more like a game, but the growth model would be mostly invented.
- **C. Stability or unrest.** It is purely gameplay, and it belongs to the society model in Stage 3.

The engine architecture itself was not reopened: worker, commands, modifiers and saves are already fixed by §1.3.

## Decided

- Speeds: 5 levels.
- Start paused.
- Space toggles pause.
- 3 manual save slots plus a monthly autosave.
- A two-value info panel.
- A "Why?" view.
- Weekly cadence runs on Mondays and monthly cadence on the 1st.

## Left to the builder (plan)

- The exact speed values. My proposal is roughly 1, 2, 5, 10 and 20 days per second, with the top speed as fast as the system allows.
- The hash function (the repo already has a sha256 dependency).
- Worker message protocol details.
- The fixed-point scale.
- The log retention size.
- The visual layout of the time bar, the save dialog and the "Why?" view, following the existing UI style and i18n.
- How the research tool stores the 1930 value and the growth fact: a new fact on each polity file, sourced to `maddison-2023`.

## Controller calls after the builder check

- **Modifiers.** §1.3 requires stats to be computed as base plus modifiers. GameState v1 gets a minimal modifier shape `{target, stat, op, value, source, expires}`. The population system writes no modifiers. The entry checkpoint reviews the shape.
- **Test commands.** They change no simulated value. They exist only to exercise the queue, the log, save/load and replay.
- **Population variation.** It is a small symmetric range, labelled gameplay. The plan gives its size.
- **Deferred minors.** They are triaged from `.superpowers/sdd/stage1-rulings-and-deferred.md` during planning.
