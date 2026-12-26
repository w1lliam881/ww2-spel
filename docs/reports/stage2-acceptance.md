# Stage 2 acceptance package: simulation core

## Sammanfattning på svenska (för ägaren)

Nu går tiden i spelet: du kan starta och pausa med mellanslag, välja fem hastigheter och se datumet ticka fram dag för dag.
Du kan spara på tre platser, det finns också en autosparning, och en sparning kan laddas igen efter att sidan har laddats om.
Den första i varje månad ändras befolkningen, och panelen visar både "nu (simulerat)" och den historiska siffran för 1 januari 1936.
Knappen "Why?" förklarar ändringen: en tillväxttakt från Maddison-databasen och en liten slumpvariation som är ett rent spelvärde.
Bara 51 av 221 länder har tillräckliga data för att simuleras; övriga visar "Not simulated".
En oberoende granskare kontrollerade spelets sparformat innan det låstes och hittade ett viktigt fel, som rättades.
Alla kontroller går igenom här på datorn, men de har inte körts på GitHub eftersom inget är pushat utan ditt godkännande.
Nästa steg är Stage 3: territorier och samhälle.

## Tally

12 spec goals and 5 Review Focus items.

| Result | Count |
|---|---|
| PASS | 16 |
| FAIL | 0 |
| PENDING | 1 (goal 4: the golden hash has not been checked in CI yet) |

Gate run for this package (2026-12-26, local, Node 22.23.5; re-run after the final-review fixes): `npm run lint && npm run typecheck && npx vitest run && npm run check:licenses && npm run validate:data && npm run build`, then `npm run e2e`, all green.

- Vitest: 73 files, 1211 tests passed (1199 before the final-review fixes).
- Playwright: 9 tests passed against `vite preview` (6 from Stage 1, 1 for Space, 2 new in `tests/e2e/time.spec.ts`). Before the final-review fixes they passed twice, and the two new tests 10 times each in a row (`--repeat-each=10`).
- `check:licenses`: all production dependency licences are on the allow-list.
- `validate:data`: 0 errors, 4 warnings (the unverified OHM licences of the Stage 1 release gate, which is still open).
- Build: OK, no chunk-size warning (vendor code is split into its own chunks; see "Build" under "Known limits").

## Spec goals

| # | Goal | Result | Evidence |
|---|---|---|---|
| 1 | Time: one tick is one day, pure calendar, fixed system order and cadences | PASS | `tests/engine/calendar.test.ts` (`addDays`, `matches n single-day steps for n = 0..800`, `dayOfWeek counts from Monday = 0`, `isFirstOfMonth`); `tests/engine/advance.test.ts` `moves exactly one day`, `runs a daily system on every tick`, `runs a weekly system on Mondays only`, `runs a monthly system on the 1st only`, `runs due systems in registry order and passes the new date`. |
| 2 | Controls: time bar, pause/play, 5 speeds, Space, starts paused | PASS | `tests/ui/game/TimeBar.test.tsx` `shows the game date, a play button that is not pressed, five speed buttons and a Saves button`, `clicking "Speed 4" calls setSpeed(4) and marks it pressed`, `Space toggles pause`; e2e `Space toggles pause in a real browser, …`, `time runs past 1 February 1936, …`; screenshot `stage2-game.png`. |
| 3 | Web Worker: engine off the UI thread, at most one snapshot per frame, headless in Node | PASS | e2e `time runs past 1 February 1936, …` (real worker); `tests/store/gameStore.test.ts` `coalesces snapshots: five before one flush give one state update, with the last state`; `tests/worker/simHost.test.ts` `emits at most once per loop, with the latest state only`, `emits at most one snapshot per 100 ms`, `pause emits the latest state at once, equal to getState`, `runs the same ticks as without pacing: only reporting is throttled`; `tests/worker/simClient.test.ts` (worker client with a fake worker, and the in-process client). |
| 4 | Determinism: seed and tick, counter-based random, replay, golden hash in CI | **PENDING** | Locally all pass: `tests/engine/random.test.ts`, `hash.test.ts`; `replay.test.ts` `replaying the command log reproduces the live state hash`, `matches the golden hash`, `matches the golden hash after 365 ticks from seed 1`; `rulesVersion.test.ts` `pins RULES_VERSION together with the golden hashes`; `tests/guardrails/engine-purity.test.ts`. The CI job `verify` runs these through `npm test`, but it has not run on these commits, because nothing is pushed without your approval. |
| 5 | Commands: queued, applied at tick start, logged | PASS | `advance.test.ts` `applies commands before systems run`, `applies commands in the given order`, `copies commands into the log`, `rejects an unknown command type`; `simHost.test.ts` `a submitted command is applied at the next tick`, `commands submitted while paused wait for the next tick`. There is one command pipeline. There is no AI yet and the only command is the test command `debug.mark`. |
| 6 | Saves: IndexedDB, versions and migration chain, 3 slots and autosave, exact restore, other data refused | PASS | `tests/persistence/saveFormat.test.ts` `40 ticks, save, JSON, load, 60 more ticks gives the hash of 100 straight ticks`, `applies key n to a version n record, then validates the result`, `another dataVersion as dataVersionMismatch`; `saveStore.test.ts` `the IndexedDB store keeps its slots across store instances of the same database`; `gameStore.test.ts` `a snapshot of 1936-02-01 triggers one autosave to auto`; `tests/ui/game/SavesDialog.test.tsx` `lists the four slots, …`, `a dataVersionMismatch error renders the en text and leaves the running game untouched`; e2e `… slot 1 brings the date back after a reload`. |
| 7 | Event-and-cause log, bounded, and a "Why?" view | PASS | `advance.test.ts` `bounds the event log and keeps seq strictly increasing` (newest 5000 kept, `src/engine/sim/eventLog.ts`); `tests/engine/population.test.ts` `logs exactly one entry per simulated polity per month, with its factors and effect`; `tests/ui/game/WhyPanel.test.tsx` (3 tests); e2e `… "Why?" cites Maddison`; screenshot `stage2-game.png`. |
| 8 | Monthly population: Maddison growth rate, seeded gameplay variation, "not simulated" for missing data | PASS | `population.test.ts` `pop 1 000 000 at 12 000 ppm reaches exactly 1 001 000 after one month`, `createInitialState does not simulate a polity whose population or growth is unknown`; `tests/research/maddison-import.test.ts` `importMaddison populationGrowth (1930 -> 1936)`; `PolityInfoPanel.test.tsx` `shows "Not simulated" for a polity whose population is null, and no NaN`; `replay.test.ts` `changes the polities with known growth and leaves the others null`. 51 of 221 polities are simulated. |
| 9 | Facts and simulation shown as two labelled values | PASS | `PolityInfoPanel.test.tsx` `shows the historical and the simulated population, different after one simulated month`, `keeps the historical section exactly as on the selection screen`, `has no "Now (simulated)" section on the selection screen`; e2e `the panel shows a simulated population next to the historical one, …`; screenshot `stage2-game.png`. |
| 10 | Stage 1 carry-overs: Back from credits, `__proto__` ids | PASS | `tests/ui/credits/CreditsScreen.test.tsx` `credits → Back returns to the running game with the same tick, the sim paused but intact`; `tests/engine/createInitialState.test.ts` `rejects the reserved id %s`; `saveFormat.test.ts` `an extra own polity key __proto__ as corrupt`, `a polity id __proto__ that is listed in polityIds as corrupt`. |
| 11 | Guardrail: no date-literal conditions in the engine (D9) | PASS | `tests/guardrails/historical-dates.test.ts` `engine code never compares against a historical date`, plus the planted `flags %s` and `does not flag %s` cases. It flags `YYYY-MM-DD` strings and the years 1900–1999 (`core/calendar.ts` is exempt). |
| 12 | Entry checkpoint: independent review of GameState v1 before the save format | PASS | `docs/architecture/gamestate-v1.md`, "Entry checkpoint review": 0 critical, 1 important (`dataVersion` not bumped or enforced, fixed in `bbeb592`), 9 minor. Recorded in `94a268e`, before the first save code (`672d6be`). Shape frozen by `tests/engine/gamestate-shape.test.ts`. |

## Review Focus

| # | Item | Result | Evidence |
|---|---|---|---|
| R1 | A hidden tab, then shown: no burst of hundreds of days | PASS | `simHost.test.ts` `a 60 000 ms gap advances at most 30 ticks in one loop, and the backlog is dropped`; `gameStore.test.ts` `in a hidden tab (rAF never fires) the store still applies snapshots and autosaves every month`. |
| R2 | Corrupted, newer or other-data save: clear message, running game untouched | PASS | `saveFormat.test.ts` `loadSave rejects` (corrupt, `formatVersion 2 as tooNew`, `dataVersionMismatch`, `scenarioMismatch`) and `the migration chain`; `gameStore.test.ts` `loadFrom of a corrupt record sets saveError and leaves state unchanged`; `SavesDialog.test.tsx` `shows an unreadable slot as occupied …`, `a dataVersionMismatch error renders the en text and leaves the running game untouched`, `has an en and an sv message for every save error code`. |
| R3 | Space in the search box or on a focused button | PASS | `TimeBar.test.tsx` `Space while the search <input> is focused does not toggle pause`, `Space on the focused play button toggles exactly once`, `focus Change country, Space toggles pause and the game is still running`, `Space while the Saves dialog is open does not toggle pause`; e2e `Space toggles pause in a real browser, …`. |
| R4 | Unknown, tiny or shrinking population: never 0 by mistake, NaN or negative; no lost rounding | PASS | `population.test.ts` `pop 1000 at 1200 ppm carries the remainder: 1001 after 12 months, 1012 after 120`, `pop 5 at -1 000 000 ppm falls to 0 and never below`, `skips a polity with population null and logs nothing for it`; `PolityInfoPanel.test.tsx` `shows "Not simulated" …`. |
| R5 | Leaving a running game: old sim disposed, no stale snapshot | PASS | `gameStore.test.ts` `after back(), a snapshot from the disposed client is ignored`, `startGame for another polity right after the first shows only its snapshots`, `a flush already scheduled applies nothing after back() or a new game …`; `simHost.test.ts` `after dispose, emit is never called again`; `simClient.test.ts` `after dispose: the worker is terminated, …`. |

## Golden hashes

`RULES_VERSION` = 1 (`tests/engine/goldens.ts`). `dataVersion` = 0.2.0.

| Golden | Scenario | Hash |
|---|---|---|
| `FIXTURE_GOLDEN` | three-polity fixture with a seeded test system, 730 ticks, seed 42 | `cc5aec4670e34999` |
| `REAL_GOLDEN` | real 1936 bundle with the registered systems, 365 ticks, seed 1 | `d6af0661b8afc135` |

## Timing

365 ticks of `advance` on the real bundle (221 polities, 51 simulated), measured on 2026-12-26 with Node 22.23.5 on the 4-core build machine: two runs of 7 passes each gave a median of about 116 ms (range 114–125 ms, with one pass of 191 ms). That is about 0.3 ms per game day, against about 33 ms available per day at the top speed (30 days per second). Each run reproduced `REAL_GOLDEN`. Browser timing was not measured separately.

## Screenshot

`docs/reports/stage2-game.png` (3200×2000): Poland at speed 5, paused after about a month, with the info panel and "Why?" open. Written by `npm run screenshots` (`tools/data/screenshots.ts`). The exact day can differ between runs.

## Known limits

Behaviour you might notice:

- Only 51 of 221 polities have the Maddison data needed to be simulated. The others show "Not simulated".
- Only population changes. There are no player commands yet, and every new game uses seed 1, so two new games develop identically.
- The autosave is written on the first snapshot of a new month, so it can be a few days after the 1st. The Saves dialog says "Saved automatically once a month".
- The game keeps running in a hidden tab (browsers may slow it down).
- The event log keeps the newest 5000 entries, which is about 8 years of population entries. Later systems will share that space.

Build (ruling R13): the main chunk was 517.16 kB (161.79 kB gzipped), over Vite's 500 kB warning. Vendor code now has its own chunks (`codeSplitting.groups` in `vite.config.ts`), and the warning is gone: `index` 72.64 kB (22.66 kB gzipped), `vendor-react` 218.78 kB (68.42 kB), `vendor-data-i18n` (zod, i18next) 147.37 kB (43.68 kB), `vendor-map` (d3, topojson) 77.29 kB (27.28 kB), Rolldown runtime 0.59 kB, worker 5.82 kB (unchanged). The total is the same; only the split changed.

Snapshot rate: the sim worker reports at most one snapshot per 100 ms while running, and at once on pause, a speed change or a load. Measured in Chromium at speed 5 against `vite preview`, the UI thread now receives 8.6 snapshot messages a second, down from 30.0. The game date reached after the same play time was the same (late June 1936 after 6 s).

Deferred minors from the task reviews:

- Engine: `addDays` does not throw beyond the years 0000–9999; the state hash silently drops symbol-keyed and non-enumerable properties; `structuredClone` is a host global (ruling R7).
- Guardrail: the date-string rule misses multi-line templates and has one false positive; `numericLiteralValue` is exported without need.
- Population: the real-bundle replay test does its work at collection time.
- GameState v1 (entry checkpoint): the population factors omit the carried remainder (design point 3); the shape test does not freeze value domains; its snapshot can change from data alone; `Effect` values are numbers only; no rule for ids created at runtime; the unit of `populationRemainder` is tied to the monthly cadence; the `debug.mark` issuer is not validated; the review record words one Stage 3 point incompletely.
- Saves: a failed second write could leave the two IndexedDB stores out of step; the slot list does not check the date format of a save's summary; the load check does not tie `date` to `tick`; a data-only change to the real golden hash also asks for a `RULES_VERSION` bump; one weak test assertion.
- Sim host: queued commands are kept when a tick throws, but no test covers it.
- UI: no focus trap in the Saves dialog; an old save error stays when the dialog is reopened; a failed read of the save list or a slot also shows "Saving failed" in the time bar; unknown factors in "Why?" would show raw ids; a ref is written during render in the map; no test for Space in `textarea`, `select` or editable text, or for focus after "Replace".
- Language: the Swedish catalogue lacks the Stage 1 keys, so the Stage 1 screens fall back to English.
