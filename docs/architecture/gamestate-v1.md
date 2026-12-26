# GameState v1

This is the entry checkpoint of Stage 2 (architecture §4). `GameState` v1 is **frozen** from here on: the save format is built on it, and any change to it needs a save migration.

- Types: `src/engine/core/types.ts` (with `formatVersion: 1`).
- Built by: `createInitialState`. Changed only by: `advance`, on a copy.
- Shape test: `tests/engine/gamestate-shape.test.ts`.
- Authority: `docs/proposal-architecture.md` §1.3 and §5.1–5.6 (decisions D9–D15).

## Rules for the whole state

- **Plain data.** Only objects, arrays, strings, finite numbers, booleans and `null`. No `undefined`, `Map`, `Set`, class instances or functions (`canonicalJson` throws on them). It survives a JSON round trip unchanged (§1.3).
- **Hash.** `stateHash` is FNV-1a 64 over the canonical JSON of the whole state, so every field, logs included, is part of determinism (D14).
- **Ids.** Entities are reached through `polityIds` and `regionIds`, sorted by UTF-16 code units. Ids are unique, are never `__proto__`, `constructor` or `prototype`, and are not integer-like. Check untrusted ids with `Object.hasOwn`.
- **Units.** Simulated quantities are integers. Dates are ISO `YYYY-MM-DD`, proleptic Gregorian. Time is counted in ticks of one day.
- **No fact metadata.** No confidence levels, source lists, notes or names (D15). Sources appear only as string references in the event log and in modifiers.
- **`null` means unknown, none or not simulated**, never 0.
- **References.** Polity ids in `overlords`, `owner`, `controller` and `claims` come from validated content. The engine does not re-check them.

## Fields

"Serves" names the decisions a field exists for.

### Top level

| Field | Type | Meaning and unit | Invariants | Serves |
|---|---|---|---|---|
| `formatVersion` | `1` | Version of this shape. | Always the number 1 in v1. | D14; save migrations (§1.3) |
| `scenarioId` | string | The scenario the game started from. | Never changes. | D9, D14 |
| `dataVersion` | string | Version of the content the baseline was copied from. | Never changes. Bumped by hand whenever the scenario input changes; `tests/content/dataVersion.test.ts` pins it to a hash of that input. A save from another version is refused (Task 5). | D14, D15 |
| `seed` | number | Seed of every random draw. | Integer in [0, 2^32 − 1]. Never changes. There is no other random generator state: draws are `rand(seed, systemId, tick, entityId, k)` (§5.6). | D14 |
| `tick` | number | Days since the scenario start. | Non-negative integer. Starts at 0; `advance` adds exactly 1. | D14 |
| `date` | string | The simulated calendar date. | Equals the start date plus `tick` days. Used only for cadences (Mondays, the 1st) and display, never compared with a historical date. | D9 |
| `playerPolity` | string \| null | The polity the player controls; `null` = none (selection screen). | If set, a member of `polityIds` with `playable: true`. Never changes. The engine treats it like any other polity. | D13 |
| `polityIds` | string[] | All polities, in iteration order. | Sorted, unique; exactly the keys of `polities`. | D14 |
| `regionIds` | string[] | All regions, in iteration order. | Sorted, unique; exactly the keys of `regions`. | D14 |
| `polities` | record | `PolityState` by id. | Ordinary object. Key order carries no meaning (see below). | D12, D13 |
| `regions` | record | `RegionState` by id. | Ordinary object. Key order carries no meaning (see below). | D11, D12 |
| `modifiers` | `Modifier[]` | Lasting changes on top of base stats (§1.3). | See below. Empty in Stage 2. | D10, D12 |
| `eventLog` | `EventEntry[]` | What happened and why. | See below. At most 5000 entries after each tick. | D10, D15 |
| `commandLog` | `CommandLogEntry[]` | Every command passed into `advance`. | See below. Unbounded. | D13, D14 |

**Key order.** Iteration and lookups go through `polityIds`, `regionIds` and `Object.hasOwn`, never through the key order of `polities` or `regions`. A polity added at runtime is inserted into `polityIds` at its sorted place, while its record key lands last. Save validation must not check key order.

### `PolityState`

| Field | Type | Meaning and unit | Invariants | Serves |
|---|---|---|---|---|
| `id` | string | Polity id. | Equals its key in `polities`. | D14 |
| `legalStatus` | string \| null | Formal arrangement (§2.1), copied from the baseline; `null` = unknown. | A content `LegalStatus` value. No Stage 2 system changes it. It seeds the control relations of Stage 4. | D12, D15 |
| `overlords` | string[] | Targets of `overlord` relationships. | Data order, **not** sorted: `overlords[0]` is primary. May be empty. No cycles (content validator; `topOverlord` throws on one). | D12 |
| `playable` | boolean | Gameplay: may a player choose it. | Never changes in Stage 2. | D2, D13 |
| `population` | number \| null | Persons. Starts as the 1 January 1936 value, then simulated. `null` = not simulated. | Non-negative safe integer. `null` if the baseline population or growth is unknown, and stays `null`. | D9, D11, D15 |
| `populationGrowthPpm` | number \| null | Baseline annual growth, parts per million. | Safe integer, may be negative. `null` exactly when `population` is. Constant in Stage 2; the monthly gameplay variation is logged, not stored here. | D10, D15 |
| `populationRemainder` | number | Carry of the fraction of a person, in units of 1 / 12 000 000 of a person (person × ppm / 12). | Integer with absolute value below 12 000 000; may be negative. 0 at the start, and 0 when not simulated. | D14 (§5.6 fixed point) |

The population step throws if `population × (growth + variation) + remainder` leaves the safe integer range.

### `RegionState`

| Field | Type | Meaning and unit | Invariants | Serves |
|---|---|---|---|---|
| `id` | string | Region id. | Equals its key in `regions`. | D14 |
| `kind` | string | `territory`, `disputed_zone` or `undefined_zone`. | Never changes in Stage 2. | D12 |
| `owner` | string \| null | Legal sovereign (polity id). | May be `null`. | D12 |
| `controller` | string \| null | Who holds it (polity id). | May be `null`; may differ from `owner`. | D12 (occupation, Stage 5) |
| `claims` | string[] | Polity ids claiming it. | Data order. May be empty. | D9 (claims as initial conditions), D13 |

### `Modifier`

`{target, stat, op, value, source, expires}` of §1.3, plus an `id`.

| Field | Type | Meaning and unit | Invariants | Serves |
|---|---|---|---|---|
| `id` | string | Identity of the modifier. | The array is sorted by `id` and ids are unique. Every writer must keep this; `advance` only filters, which preserves order. | D14 |
| `target` | string | Id of the entity changed. | | D10 |
| `stat` | string | Name of the changed stat. | | D10 |
| `op` | `'add'` \| `'mul'` | Add to the base, or multiply it. | | §1.3 |
| `value` | number | For `add`: amount in the stat's own integer unit. For `mul`: factor in parts per million (1 000 000 = ×1). | Safe integer. | §5.6 |
| `source` | string | What caused it, as a reference. | Same convention as `Factor.source`. | D10, D15 |
| `expires` | number \| null | Tick at whose start it is removed; `null` = permanent. | After any `advance`, `null` or greater than `tick`. | D10 (lasting effects) |

**Fixed-point rule.** A stat is its base, then all `add` modifiers, then all `mul` modifiers one at a time in `id` order, each result truncated toward zero (`trunc(x × value / 1 000 000)`). Only integers are used.

No Stage 2 system writes or applies modifiers. Stats are still base values only.

### `EventEntry`, `Factor` and `Effect`

| Field | Type | Meaning and unit | Invariants | Serves |
|---|---|---|---|---|
| `seq` | number | Running number of the entry. | One more than the previous entry; the first ever is 0. It survives trimming. | D10, D14 |
| `tick` | number | Tick on which it happened. | From 1 to `tick` of the state; never decreases along the log. | D10 |
| `type` | string | Kind of event (`debug.mark`, `population.monthly`). | | D10 |
| `subjects` | string[] | Ids the event is about. | `population.monthly`: one polity id. `debug.mark`: the command's `issuer`, which is not checked. | D10 |
| `factors` | `Factor[]` | Why it happened. | May be empty (`debug.mark`). | D10 |
| `factors[].id` | string | Name of the factor (`baseGrowth`, `variation`). | | D10 |
| `factors[].value` | number | Value in the factor's unit (both population factors: ppm per year). | Integer for population. | D10 |
| `factors[].source` | string | `fact:<polityId>.<field>`, `gameplay:<constantName>` or `state:<path>`. | A reference, never an embedded fact or citation. | D10, D15 |
| `effects` | `Effect[]` | What changed. | May be empty. | D10 |
| `effects[].target` | string | Id of the entity changed. | | D10 |
| `effects[].stat` | string | Stat changed (`population`). | | D10 |
| `effects[].from`, `effects[].to` | number | Value before and after, in the stat's unit. | Integers for population. | D10 |

- **Retention.** Oldest first. `advance` trims to the newest `EVENT_LOG_MAX = 5000` entries at the end of each tick. During a tick the log may be longer.
- **Sharing.** Entries are frozen when written, and successive states share them: `advance` copies the array, not the entries. Never edit an entry. Freezing is an in-memory guard, not part of the format: entries sent between threads are not frozen, and `loadSave` deep-freezes the entries of a loaded state again.

### `CommandLogEntry`

`commandLog` holds only the commands passed into `advance` (input from outside the engine). A command produced inside a tick, for example by a future AI system, must be submitted for the next tick. It is never applied and logged in the same tick, because `replay` would then apply it twice.

| Field | Type | Meaning and unit | Invariants | Serves |
|---|---|---|---|---|
| `tick` | number | Tick on which the command was applied (the tick `advance` produced). | From 1 to `tick` of the state; never decreases. Entries of one tick are in the order applied. | D14 |
| `command` | `Command` | The command as applied. | Frozen copy with only the fields of its type. | D13, D14 |
| `command.type` | `'debug.mark'` | The only v1 command. It changes no simulated value. | | D14 |
| `command.issuer` | string | Who issued it. Player and AI use the same commands (§1.3). | | D13 |
| `command.label` | string | Free text. | | D14 (part of the replayed input) |

**Replay.** `replay(initial, log, ticks)` applies each entry on its tick. It rejects an entry at or before `initial.tick`, after `initial.tick + ticks`, or out of order. Replaying a whole game needs the same content (`dataVersion`), `seed`, `playerPolity` and engine code.

## Saves (Task 5)

- A save record is `{ meta, state }` (`src/persistence/saveFormat.ts`). `meta` repeats `formatVersion`, `dataVersion`, `scenarioId`, `date`, `tick` and `playerPolity` of the state, and adds `slot`, `rulesVersion` and the wall-clock `savedAt` given by the caller.
- `loadSave` reads `meta.formatVersion`, refuses a newer one (`tooNew`), migrates an older one with the chain (key `n` turns version `n` into `n + 1`), then validates the whole record with the strict schema in `src/persistence/gameStateSchema.ts` (`corrupt`). Last it refuses another scenario (`scenarioMismatch`) or `dataVersion` (`dataVersionMismatch`).
- The schema checks the invariants of this document, but never the key order of `polities` or `regions`: only that their keys are exactly `polityIds` / `regionIds`, which are sorted, unique and free of reserved or integer-like ids. An own `__proto__` key, as `JSON.parse` creates, is rejected.

## What is deliberately not in the state

- Pause and speed (they belong to the sim host).
- Names, colours, map geometry, sources, confidence and GDP (content, read from the bundle).
- Anything derived, such as dependencies or top overlords (`src/engine/queries.ts`), and any UI state.

## Known limits of v1

- The `population.monthly` factors do not include the carry, so `to` can differ by one person from what `from` and the factors alone give.
- There is no engine or rules version in the state. Saves carry `RULES_VERSION` in `SaveMeta.rulesVersion` (pinned beside the golden hashes in `tests/engine/rulesVersion.test.ts`). A save from other rules still loads and continues exactly, because the state is self-contained; only replaying its command log may then give another result, so `loadSave` does not refuse it.
- `dataVersion` is changed by hand. The pin test fails on a changed scenario input, but cannot stop someone updating the hash without bumping the version.
- `commandLog` grows without limit. This is small while there are no player commands.

## The shape test

The test builds states from the real bundle and lists every path with its leaf types. It merges **all** array items and all polities and regions, not only the first, so that a field present on some entries is still seen. A second snapshot covers log entries and modifiers, which are empty at the start.

It sees runtime values only. It does not see a type that is wider than the data: for example, `legalStatus` may be `null` although no 1936 polity has `null`, and `op` shows as `string`. Where they differ, the types and this document decide, and the save schema (Task 5) follows them.

## What Stage 3 is expected to add, and how

| Addition (architecture §5) | Likely place | Value for an old save |
|---|---|---|
| Finer regions (3a, D1) | More entries in `regions` and `regionIds` | Not a shape change. It is new content, so a new `dataVersion`. |
| Population groups, economy, control per territory (§5.3) | New fields on regions | `null` or `[]` (not simulated) |
| Movements (D11) | New top-level record with a sorted id list | Empty |
| Government: power blocs, leader, legitimacy, state capacity, policies | New fields on polities | `null` (not simulated) |
| Population moves from polities to territories | `population`, `populationGrowthPpm` and `populationRemainder` leave `PolityState`, or become sums over its territories | A change of meaning, not an addition: it needs a migration. Splitting a population needs baseline data, so `dataVersion` changes too. |
| New polities at runtime (potential polities) | `polities`, with `polityIds` kept sorted | No change |
| New commands | New variants of `Command` | No data change |
| Control relations (Stage 4, D12) | New top-level list, seeded from `overlords` and `legalStatus` | Derived from those two fields |

To make any such change:

1. Change the types and `createInitialState`, and raise `formatVersion` to 2.
2. Add the migration from 1 to 2 to the chain that Task 5 builds (key `n` turns version `n` into `n + 1`). A migration is a pure function of the old state. For a new command variant alone it changes only `formatVersion`, so that an older build answers "too new" rather than "corrupt".
3. Update the save schema, this document and the shape snapshot.
4. Update the golden hashes, and say why in the commit message.

A migration gets only the old save, not the content bundle. It can derive values from the state or mark them as not simulated; it must never invent a historical value. A change that also needs new baseline data changes `dataVersion`, and saves from the old version are then refused.

## Entry checkpoint review

An independent reviewer checked commits `eb38888..6b25cb5` against D9–D16, architecture §1.3, §4 and §5, the plan's Global Constraints and Task 5. No tests were re-run.

**Verdicts.**

- Spec compliance: compliant, for everything verifiable from the diff.
- `stateHash`: platform-independent.
- Task quality: needs fixes. GameState v1 is fit to freeze once I1 is fixed.
- Issues: 0 critical, 1 important (I1), 9 minor (M1–M9).

**I1, fixed in `bbeb592`.** `dataVersion` was still `0.1.0` although the scenario input had changed, and nothing enforced a bump. It is now `0.2.0`, and `tests/content/dataVersion.test.ts` pins it next to a hash of the scenario input. The real-bundle golden hash changed only because `dataVersion` is part of the state. The limit of the pin is listed under "Known limits of v1".

**Design points.** Important meant that a later fix would need a breaking save migration, or would break replay or determinism.

| # | Point | Rating | Outcome |
|---|---|---|---|
| 1 | No fixed-point rule for `mul` modifiers | Minor | Rule written in this document and on the `Modifier` type (`bbeb592`). The integer check in the save schema is for Task 5. |
| 2 | No engine or rules version | Minor for GameState | Kept out of `GameState`. For Task 5, see below. |
| 3 | Population factors omit the carry | Minor | Deferred. Worth doing before the "Why?" view of Task 7. |
| 4 | Migrations cannot read the content bundle | Minor | No change. The policy depends on `dataVersion` identifying the content (point 5). |
| 5 | `dataVersion` bump not enforced | Important | I1, fixed. |

**For Task 5.**

- Put `rulesVersion` in `SaveMeta`, not in `GameState`, and pin it next to the golden hashes, so that a golden change without a bump fails.
- The save schema must not check the key order of `polities` or `regions`.

**Minors.**

- Fixed in `bbeb592`: M1 (record key order), M2 (what `commandLog` holds), M5 (population moving to territories) and the empty "Serves" cell of `command.label`.
- Still deferred:
  - M3: the shape test does not freeze value domains or types. Recommended for Task 5: a compile-time equality check between the save schema's type and `GameState`.
  - M4: the shape snapshot can change from data alone, when a `null` variant appears or disappears.
  - M6: `Effect.from` and `to` are numbers only, and no `event:<seq>` source prefix is reserved.
  - M7: the rule for ids of entities created at runtime is not written down.
  - M8: the unit of `populationRemainder` is tied to the monthly cadence, and its row does not say so.
  - M9: the `debug.mark` issuer is not validated.
