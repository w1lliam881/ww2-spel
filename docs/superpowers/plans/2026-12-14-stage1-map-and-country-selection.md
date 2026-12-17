# Stage 1 — Historical Map & Country Selection: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A browser app that shows the world as it was on 1 January 1936. Every polity is clickable and every playable polity is selectable. Each polity shows facts with their sources and a confidence label. Nothing is invented, and the engine layer is ready for Stage 2.

**Architecture:** Offline Node tools turn pinned CC0/PD sources into validated scenario data and TopoJSON. A pure-TS engine builds the initial `GameState` from that data. A React + Zustand UI renders an SVG map and a selection screen. Every string goes through i18next. There is no time progression yet: ticks, the worker and saves are Stage 2.

**Tech Stack:**
- App: Node 22, TypeScript (strict), Vite, React, Zustand, zod, i18next + react-i18next, d3-geo, d3-geo-projection, d3-zoom, topojson-client
- Tests: Vitest, Testing Library, Playwright (preinstalled; do not run `playwright install`)
- Tools: tsx, mapshaper, osmtogeojson

**Spec:** `docs/proposal-architecture.md` (revision 2) and `docs/data-licenses.md`

## Global Constraints

- **Branch:** `claude/zen-edison-gjznyv`. Commit after each task, and only after its review has passed. Commit messages carry no model names.
- **Never merge into `main`, open a pull request, deploy or publish a release without the owner's explicit approval.**
- **No pushes without approval (owner decision, 2026-12-14; D16).** The repository is public. Reviewed tasks are committed locally. New commits are pushed to the work branch only after the owner explicitly approves it. `main` is protected by the owner in GitHub settings (no direct pushes, CI required).
- **Workflow per task:**
  1. implement (test-first)
  2. run the task's tests and the full suite
  3. independent review covering correctness, architecture, code quality, edge cases and test coverage
  4. fix every finding
  5. re-review
  6. commit

  Only one task is in progress at a time.
- **Test integrity:**
  - A failing test is never skipped, deleted, loosened or rewritten to pass. Fix the code. If the test itself is wrong, say so explicitly in the review and get it acknowledged.
  - `.skip`, `.only`, `.todo`, `xit` and `xdescribe` are banned; a guardrail test enforces this.
- **Reproducibility:**
  - Node version is pinned (`.nvmrc` = 22, `engines` in package.json).
  - `npm ci` uses the committed lockfile.
  - Network fetches (`map:fetch`, `research:*`) are separate from builds.
  - Builds (`map:build`, `build:data`) run offline from pinned inputs whose SHA-256 is recorded in `provenance.json`. They produce byte-identical outputs on repeated runs.
- **Facts vs gameplay:**
  - Historical facts live in `Fact<T>` fields with sources.
  - Gameplay values (`color`, `regimeCategory`, `playability`, `area`) are typed or named so they can never be confused with facts.
- **Historical baseline, open simulation (D9).** Content describes 1 Jan 1936 only. No code or data may schedule, trigger or steer towards a real post-1936 event, or compare the game date with a historical date. Agreements signed after 1 Jan 1936, such as the 1936 Soviet–Mongolian protocol, are not part of the baseline.
- **Facts vs simulated outcomes (D15).** `GameState` never carries `Fact` metadata. The UI labels baseline values as "1 January 1936 (historical)" and never labels a simulated value as history.
- **Never invent a historical fact.** If no source is found, the value is `null` with confidence `unknown`.
- Confidence rules:
  - `verified`: ≥ 2 independent agreeing sources. Wikidata and Wikipedia together count as **one** (Wikimedia) source.
  - `estimated`: ≥ 1 source plus a `note`. Single-source facts are `estimated` with the note `single source; not cross-checked`.
  - `gameplay`: design value, no sources required.
  - `unknown`: value is `null`.
- Only sources recorded in `docs/data-licenses.md` as **Adopted** may feed shipped data:
  - OpenHistoricalMap (CC0 features only)
  - Natural Earth (PD)
  - Wikidata (CC0, draft input)
  - Maddison 2023 (CC BY 4.0, credited)
  - Reference works (Wikipedia, WorldStatesmen, Rulers.org, books) may be **cited** for facts we type in ourselves. Their text and tables are never copied.
  - CShapes, historical-basemaps and COW data are never downloaded into the repo or used by any tool.
- **Production npm dependencies** must have licenses in: MIT, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0, 0BSD, MPL-2.0, CC0-1.0, Unlicense, BlueOak-1.0.0, CC-BY-4.0. Dev dependencies are reported but not blocked.
- `src/engine/**` must not import React, `src/ui`, `src/store`, `src/content`, browser globals (`window`, `document`, `localStorage`, `indexedDB`), `Math.random`, `Date.now` or `new Date(`.
- No user-visible string literals in `src/ui/**`. Every UI string goes through `t()`. Data names use `LocalizedText = { en: string; sv?: string }`.
- Constructed or approximate boundaries are always labelled in the UI ("Approximate boundary" / "Game region"), never presented as historical provinces.
- Map projection: Miller cylindrical (`geoMiller` from d3-geo-projection), latitude −58° to 84°.
- Flags are not shown in Stage 1. Colour swatches are used instead.
- Scenario id is `1936-01-01` and the start date is `1936-01-01`.

## Review Focus

1. **Polity name variants.** Searching "Persia", "Siam", "Iran", "Thailand", "Manchukuo" or "Polska" should find the right polity, ignoring case and diacritics. Test in Task 12 (`searchPolities` aliases).
2. **Polities with missing facts.** The info panel shows "Unknown" with no crash, no `NaN` and no empty label. Test in Task 12.
3. **Tiny polities.** Microstates and small islands must be clickable at world zoom. Test in Task 11: every polity gets a marker when its projected area is under 12 px².
4. **Missing translations.** A missing `sv` string falls back to English, never showing a raw key. Test in Task 9.
5. **Data drift.** A polity that owns no region, or a region whose owner doesn't exist, must fail validation and not render as a blank area. Test in Task 2 (`validateBundle`) and Task 6 (pipeline output).

## Independent review checklist (every task)

The reviewer is a fresh agent that did not write the code. It reads the task text, this plan's Global Constraints, the spec and the diff. It reports findings in three categories: **must fix**, **should fix** and **note**. The task is committed only when there are no must-fix or should-fix findings left. The reviewer checks:

1. **Correctness:** the code does what the task says, and the interfaces match the plan's names and types exactly.
2. **Architecture:** layer boundaries hold (engine purity; content vs engine; data vs logic), and nothing blocks the finer-region future (no one-region-per-polity assumptions).
3. **Code quality:** readable and focused files, no dead code, no copy-paste, honest names, and types without `any`.
4. **Edge cases:** empty, missing, duplicate and malformed inputs; unknown ids; diacritics; boundary dates.
5. **Test coverage:** every behaviour in the task has a test that would fail without it, and the assertions are meaningful.
6. **Test integrity:** compare the test diff against the plan. No weakened, skipped or deleted assertions.
7. **Historical integrity** (data tasks): every fact has sources and the right confidence; nothing is presented as verified without two independent sources; gameplay values are not mixed into facts.
8. **Licensing:** no data from rejected sources; new dependencies are on the license allow-list.
9. **Reproducibility** (pipeline tasks): pinned inputs, checksums, and byte-identical rebuilds.

---

## User checkpoints inside Stage 1

- **CP-A (done 2026-12-14):** plan approved with workflow requirements; the status model and table were revised in Task 2 and Task 6.
- **CP-B (Task 7):** approve the China 1936 factions research memo before any faction territory is drawn.
- **CP-C (Task 13):** review the data report and map screenshots before Stage 1 is called done.

## Expected file tree at the end of Stage 1

```
.github/workflows/ci.yml
package.json, package-lock.json, tsconfig.json, tsconfig.node.json, vite.config.ts, eslint.config.js, index.html, .gitignore
data/
  sources.json
  raw/ohm/1936-01-01/{snapshot.topo.json.gz, provenance.json}
  raw/naturalearth/{ne_10m_land.geojson.gz, ne_50m_lakes.geojson.gz, ne_10m_admin_1_china.geojson.gz, provenance.json}
  raw/maddison/{mpd2023.xlsx, provenance.json}
  research/wikidata-1936-01-01.json
  scenarios/1936-01-01/
    scenario.json
    polities/<ID>.json                       (~200 files)
    map/{regions.topo.json, regions.json, checkpoints.json, validation-report.json}
docs/
  research/china-1936-factions.md
  reports/stage1-data-review.md, stage1-map-*.png
tools/
  check-dep-licenses.ts
  map-pipeline/{ohm/*.ts, curate/*.ts, rules/{schema.ts,1936-01-01.json}, cli/{fetch-ohm.ts, fetch-naturalearth.ts, build-map.ts}}
  research/{wikidata-1936.ts, maddison-import.ts, maddison-map.json}
  data/{validate-data.ts, build-bundle.ts, review-report.ts}
src/
  main.tsx
  engine/{core/types.ts, scenario/createInitialState.ts, queries.ts, index.ts}
  content/{schema/{fact,source,polity,region,scenario,index}.ts, validate.ts, toScenarioInput.ts, loadScenario.ts}
  i18n/{index.ts, localize.ts, locales/en/ui.json, locales/sv/ui.json}
  store/gameStore.ts
  ui/{App.tsx, map/{WorldMap.tsx, mapStyle.ts, markers.ts}, select/{CountrySelectScreen.tsx, PolityList.tsx, searchPolities.ts},
      polity/{PolityInfoPanel.tsx, FactValue.tsx}, game/GameScreen.tsx, credits/CreditsScreen.tsx}
tests/ (mirrors src/ and tools/; plus tests/e2e/smoke.spec.ts, tests/guardrails/*.test.ts)
```

---

### Task 1: Project scaffold, CI and guardrails

**Files:**
- Create: `package.json`, `.nvmrc`, `tsconfig.json`, `tsconfig.node.json`, `vite.config.ts` (also holds the Vitest config), `eslint.config.js`, `index.html`, `.gitignore` (adds `node_modules`, `dist`, `public/generated`), `src/main.tsx`, `src/ui/App.tsx`, `.github/workflows/ci.yml`, `tools/check-dep-licenses.ts`
- Test: `tests/guardrails/engine-purity.test.ts`, `tests/guardrails/test-integrity.test.ts`, `tests/guardrails/dep-licenses.test.ts`, `tests/ui/App.test.tsx`

**Interfaces:**
- Produces npm scripts that later tasks rely on:
  - `dev`, `build`, `preview`, `typecheck`, `lint`, `test`, `e2e`
  - `check:licenses`
  - `validate:data`, `build:data`, `report:data`
  - `map:fetch`, `map:build`
  - `research:wikidata`, `research:maddison`
- `predev` and `prebuild` run `build:data`. Until Task 10 this is a no-op script that exits 0.
- `checkDependencyLicenses(lock: PackageLock): { violations: {name: string; version: string; license: string}[]; devReport: {...}[] }` in `tools/check-dep-licenses.ts`. Production deps are taken from `package-lock.json` entries without `dev: true`.

- [ ] **Step 1:** Scaffold Vite React-TS by hand (no interactive CLI). Use `"strict": true` and `"noUncheckedIndexedAccess": true`. Install the runtime and dev dependencies named in Tech Stack.
- [ ] **Step 2: Write failing guardrail tests.**

```ts
// tests/guardrails/engine-purity.test.ts
it('engine sources contain no forbidden imports or globals', () => {
  const offenders = scanEngineSources(); // reads src/engine/**/*.ts
  expect(offenders).toEqual([]);
});
// forbidden patterns: /from ['"]react/, /from ['"].*\/(ui|store|content|persistence)\//,
// /\bwindow\./, /\bdocument\./, /\blocalStorage\b/, /\bindexedDB\b/, /Math\.random/, /Date\.now/, /new Date\(/
it('detects a planted violation', () => {
  expect(findViolations('const x = Math.random();')).toHaveLength(1);
});

// tests/guardrails/test-integrity.test.ts
it('no test file uses skip/only/todo/xit/xdescribe', () => {
  expect(scanTestSources()).toEqual([]);   // reads tests/**/*.{ts,tsx} except this file's own pattern list
});
it('detects a planted it.skip', () => {
  expect(findBannedTestModifiers("it.skip('x', () => {})")).toHaveLength(1);
});

// tests/guardrails/dep-licenses.test.ts
it('flags a GPL production dependency', () => {
  const lock = { packages: { 'node_modules/x': { version: '1.0.0', license: 'GPL-3.0' } } };
  expect(checkDependencyLicenses(lock).violations).toEqual([{ name: 'x', version: '1.0.0', license: 'GPL-3.0' }]);
});
it('ignores GPL in dev dependencies but reports it', () => { /* dev: true → devReport has 1 entry, violations empty */ });
it('current lockfile has no production violations', () => {
  expect(checkDependencyLicenses(readLock()).violations).toEqual([]);
});
```

- [ ] **Step 3:** Run `npm test`. Expected: FAIL (helpers not defined).
- [ ] **Step 4:** Implement `scanEngineSources`/`findViolations` and `scanTestSources`/`findBannedTestModifiers` (test helpers in `tests/guardrails/`) and `checkDependencyLicenses`. Add `.nvmrc` with `22` and `"engines": { "node": ">=22 <23" }`.
  - Add ESLint `no-restricted-imports` and `no-restricted-globals` for `src/engine/**`.
  - Add `App.tsx` rendering a placeholder heading through `t()`. Task 9 supplies i18n; for now use a stub `t` that returns the key.
- [ ] **Step 5:** Add `ci.yml`. On push and PR it runs `npm ci`, `lint`, `typecheck`, `test`, `check:licenses`, `validate:data` and `build` on Node 22.
- [ ] **Step 6:** Run `npm run lint && npm run typecheck && npm test && npm run build`. Expected: all pass.
- [ ] **Step 7:** Commit: `Scaffold Vite React TS project with CI and engine purity guardrails`.

---

### Task 2: Content schemas, source registry and validator

**Files:**
- Create: `src/content/schema/{fact,source,polity,region,scenario,index}.ts`, `src/content/validate.ts`, `tools/data/validate-data.ts`, `data/sources.json`, `data/scenarios/1936-01-01/scenario.json`
- Test: `tests/content/fact.test.ts`, `tests/content/validate.test.ts`, `tests/content/fixtures/minimalBundle.ts`

**Interfaces (produces):**

```ts
type LocalizedText = { en: string; sv?: string };
type Confidence = 'verified' | 'estimated' | 'gameplay' | 'unknown';
type SourceId = string;                       // /^[a-z0-9][a-z0-9-]*$/
type Fact<T> = { value: T | null; confidence: Confidence; sources: SourceId[]; note?: string };

type Source = {
  id: SourceId; title: string; author?: string; publisher?: string; year?: number; url?: string;
  kind: 'dataset' | 'primary' | 'scholarly' | 'reference' | 'wikimedia';
  redistributed: boolean;                     // true if we ship data derived from it
  license?: { name: string; url: string; verifiedOn: string; evidence: string;
              commercialUse: 'allowed' | 'not_allowed' | 'unclear' };
  credit?: string;                            // text for the credits screen
};

type PolityId = string;                       // /^[A-Z][A-Z0-9_]{1,15}$/

// --- Political status: four separate axes (historical facts) + playability (gameplay) ---
// 1. Formal arrangement on 1936-01-01:
type LegalStatus =
  | 'sovereign_state'              // independent and widely recognised
  | 'partially_recognised_state'   // claims statehood; recognised by some states (e.g. Manchukuo, Tuva, Mongolia)
  | 'unrecognised_state'           // de facto independent; (almost) no formal recognition (e.g. Tibet)
  | 'protected_state'              // internal sovereignty; external relations guided/conducted by another (e.g. Bhutan)
  | 'colony' | 'protectorate' | 'mandate' | 'condominium' | 'leased_territory'
  | 'integral_part'                // legally part of the metropole but colonial in practice (e.g. French Algeria)
  | 'free_city' | 'international_zone'
  | 'autonomous_regime';           // nominally under a state, governing itself (e.g. Chinese factions, if approved)
// 2. Relationships with other polities, each one a sourced fact:
type RelationshipType =
  | 'overlord'                       // formal dependency: colony/protectorate/mandate/condominium/leased/integral_part
  | 'personal_union'                 // shared monarch (Iceland–Denmark)
  | 'external_relations_conducted_by'// Iceland by Denmark at Iceland's request; Danzig by Poland
  | 'external_relations_guided_by'   // Bhutan by Britain (Treaty of Punakha 1910)
  | 'sovereignty_claimed_by'         // e.g. Tibet, Mongolia, Manchukuo claimed by China
  | 'client_of'                      // de facto subordination per historians (Manchukuo→Japan, Mongolia→USSR)
  | 'nominal_authority_of';          // autonomous regime nominally under a government
type PolityRelationship = { type: RelationshipType; with: PolityId; fact: Fact<true>; note?: string };
// 3. De facto independence (historians' assessment):
type DeFactoStatus = 'independent' | 'autonomous' | 'dependent';
// 4. International recognition, a short sourced description:   recognition: Fact<LocalizedText>
// Playability is gameplay and deliberately not a Fact:
type Playability = { playable: boolean; rationale: string };   // rationale is free text, shown as "Game design choice"
// Derived terms used in code and UI (never stored):
//   dependency       ⇔ has ≥1 'overlord' relationship
//   sovereign entity ⇔ no 'overlord' relationship (it may still be contested, protected or a client)
//   geographic entity = a Region (below), which is never a polity
type WorldArea = 'europe' | 'middle_east' | 'africa' | 'asia' | 'oceania' | 'north_america'
               | 'central_america_caribbean' | 'south_america';
type RegimeCategory = 'liberal_democracy' | 'constitutional_monarchy' | 'authoritarian' | 'fascist'
                    | 'communist' | 'absolute_monarchy' | 'military_regime' | 'colonial_administration' | 'other';
type PersonRef = { name: string; title: LocalizedText; wikidata?: string };

type PolityData = {
  id: PolityId; name: LocalizedText; aliases: string[];
  officialName: Fact<LocalizedText>;
  legalStatus: Fact<LegalStatus>; deFactoStatus: Fact<DeFactoStatus>;
  recognition: Fact<LocalizedText>; relationships: PolityRelationship[];
  playability: Playability;                   // gameplay
  area: WorldArea; color: string;             // gameplay: grouping and '#rrggbb'
  wikidata?: string;                          // QID
  capital: Fact<{ name: LocalizedText; lon: number; lat: number }>;
  headOfState: Fact<PersonRef>; headOfGovernment: Fact<PersonRef>;
  governmentDescription: Fact<LocalizedText>; // historical description
  regimeCategory: Fact<RegimeCategory>;       // confidence must be 'gameplay'
  population: Fact<number>; gdpPerCapita: Fact<{ amount: number; unit: string }>;
};

type RegionId = string;                       // /^R_[A-Z0-9_]+$/
type RegionData = {
  id: RegionId; kind: 'territory' | 'disputed_zone' | 'undefined_zone';
  geoName?: LocalizedText;                     // geographic name, e.g. 'Gran Chaco', 'Svalbard' — not a polity
  owner: PolityId | null; controller: PolityId | null; claims: PolityId[];
  boundaryBasis: 'historical' | 'approximate' | 'constructed';
  sources: SourceId[]; note?: string;
};
type ScenarioManifest = { id: string; startDate: string; dataVersion: string; title: LocalizedText };
type ScenarioBundle = { manifest: ScenarioManifest; sources: Record<SourceId, Source>;
  polities: Record<PolityId, PolityData>; regions: Record<RegionId, RegionData>; topology: unknown };
type ValidationIssue = { severity: 'error' | 'warning'; path: string; message: string };
function validateBundle(b: ScenarioBundle): ValidationIssue[];
```

- [ ] **Step 1: Write failing tests.** Each test starts from `minimalBundle()`:
  - two sovereign states A and B
  - a colony C with an `overlord` relationship to A
  - one region each, and three sources

  The test mutates one thing and asserts the error path:

```ts
it('verified needs two distinct sources', () => expectError(b => { b.polities.A.population = { value: 1, confidence: 'verified', sources: ['s1'] }; }, 'polities.A.population'));
it('two Wikimedia sources count as one for verified', ...);       // sources ['wikidata', 'wikipedia-en'] → error
it('estimated needs a note and a source', ...);
it('unknown requires null and null requires unknown', ...);
it('gameplay is the only allowed confidence for regimeCategory', ...);
it('unknown source id is an error', ...);
it('redistributed source must have commercialUse allowed', ...);  // license.commercialUse 'unclear' → error
it('colony/protectorate/mandate/condominium/leased_territory/integral_part need ≥1 overlord relationship', ...);
it('sovereign_state, partially/unrecognised and protected_state have no overlord relationship', ...);
it('protected_state needs an external_relations_guided_by or _conducted_by relationship', ...);
it('autonomous_regime needs a nominal_authority_of relationship', ...);
it('free_city and international_zone may have no overlord', ...);   // Danzig, Tangier
it('relationship targets must exist and must not be the polity itself', ...);
it('overlord relationships must not form a cycle', ...);
it('a disputed or unrecognised legalStatus still validates as playable', ...);   // playability is independent of status
it('playability.rationale must be non-empty', ...);
it('legalStatus, deFactoStatus and recognition follow the Fact rules like any other fact', ...);
it('every polity owns at least one region', ...);                 // delete C's region → error 'polities.C'
it('region owner, controller and claims must exist', ...);
it('LocalizedText.en must be non-empty', ...);
it('minimal bundle is valid', () => expect(validateBundle(minimalBundle())).toEqual([]));
```

- [ ] **Step 2:** Run `npx vitest tests/content`. Expected: FAIL.
- [ ] **Step 3:** Implement the zod schemas (shape) and `validateBundle` (cross-reference and confidence rules).
  - The Wikimedia rule: sources of `kind: 'wikimedia'` collapse into one when counting toward `verified`.
- [ ] **Step 4:** Seed `data/sources.json` with the four Adopted sources. Copy license name, URL, verification date and evidence quote verbatim from `docs/data-licenses.md`. Maddison's `credit` is its required citation. Add `wikipedia-en` (kind `wikimedia`, `redistributed: false`).
  - Create `scenario.json`: `{ id: '1936-01-01', startDate: '1936-01-01', dataVersion: '0.1.0', title: { en: 'January 1936' } }`.
- [ ] **Step 5:** Implement `tools/data/validate-data.ts`. It loads `data/` and prints issues; it exits 1 on any error. Point `npm run validate:data` at it. Missing map/polity files are allowed until Task 6 (empty registries are valid).
- [ ] **Step 6:** Run `npm test && npm run validate:data`. Expected: PASS.
- [ ] **Step 7:** Commit: `Add content schemas, confidence rules and source registry`.

---

### Task 3: Engine state types and initial state

**Files:**
- Create: `src/engine/core/types.ts`, `src/engine/scenario/createInitialState.ts`, `src/engine/queries.ts`, `src/engine/index.ts`, `src/content/toScenarioInput.ts`
- Test: `tests/engine/createInitialState.test.ts`, `tests/engine/queries.test.ts`, `tests/content/toScenarioInput.test.ts`

**Interfaces:**
- Produces (engine owns its input type and imports nothing from content):

```ts
// src/engine/core/types.ts
type ScenarioInput = { scenarioId: string; dataVersion: string; startDate: string;
  polities: { id: string; legalStatus: string | null; overlords: string[]; playable: boolean }[];
  // overlords = targets of 'overlord' relationships, in data order; derived by toScenarioInput
  regions: { id: string; kind: string; owner: string | null; controller: string | null; claims: string[] }[] };
type PolityState = { id: string; legalStatus: string | null; overlords: string[]; playable: boolean };
type RegionState = { id: string; kind: string; owner: string | null; controller: string | null; claims: string[] };
type GameState = { formatVersion: 1; scenarioId: string; dataVersion: string; date: string;
  playerPolity: string | null; polityIds: string[]; regionIds: string[];
  polities: Record<string, PolityState>; regions: Record<string, RegionState> };

function createInitialState(input: ScenarioInput, opts: { playerPolity: string | null }): GameState;
function regionsOwnedBy(s: GameState, polity: string): string[];   // sorted
function topOverlord(s: GameState, polity: string): string;        // follows overlords[0]; throws on cycle
function dependenciesOf(s: GameState, polity: string): string[];   // direct, sorted
// src/content/toScenarioInput.ts
function toScenarioInput(b: ScenarioBundle): ScenarioInput;
```

- [ ] **Step 1: Write failing tests.**
  - Same input twice gives `toEqual` results, and `JSON.parse(JSON.stringify(state))` equals `state`.
  - `polityIds` and `regionIds` are sorted even when the input is shuffled.
  - `createInitialState(input, { playerPolity: 'C' })` throws `/not playable/` when C is a colony.
  - The chain SWA (mandate, overlord SAF) → SAF (sovereign) gives `topOverlord = 'SAF'`.
  - A condominium returns `overlords[0]`.
  - The cycle X→Y→X throws `/cycle/`.
  - `regionsOwnedBy` returns `[]` for an unknown polity.
  - **Future regional warfare:**
    - A polity owning two regions R_A_1 and R_A_2 gets both back from `regionsOwnedBy`.
    - A region whose `controller` differs from its `owner` keeps both values unchanged.
    - No engine function assumes one region per polity. A guardrail test asserts that no engine code builds a region id from a polity id (no `` `R_${` `` pattern).
  - `toScenarioInput` turns `relationships` into `overlords`, keeping only the `overlord` type. A `client_of` relationship (e.g. Manchukuo → Japan) is **not** an overlord.
- [ ] **Step 2:** Run `npx vitest tests/engine tests/content/toScenarioInput.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Iterate over sorted ids only; there is no other logic.
- [ ] **Step 4:** Run the tests. Expected: PASS. `tests/guardrails` stays green.
- [ ] **Step 5:** Commit: `Add engine state model and deterministic initial state`.

---

### Task 4: OHM fetch, license check and pinned snapshot

**Files:**
- Create: `tools/map-pipeline/ohm/{dates.ts, license.ts, assemble.ts, overpass.ts}`, `tools/map-pipeline/cli/fetch-ohm.ts`, `tools/map-pipeline/cli/fetch-naturalearth.ts`, `data/raw/ohm/1936-01-01/{snapshot.topo.json.gz, provenance.json}`, `data/raw/naturalearth/*`
- Test: `tests/map-pipeline/dates.test.ts`, `tests/map-pipeline/license.test.ts`, `tests/map-pipeline/assemble.test.ts`, `tests/map-pipeline/fixtures/square-relation.json`

**Interfaces (produces):**

```ts
type DateCheck = { valid: boolean; ambiguous: boolean };     // ambiguous: a year-only or month-only date touches the target day
function isValidOn(tags: Record<string, string>, isoDay: string): DateCheck;
// start_date ≤ day < end_date; missing end_date = still valid; missing start_date = invalid
type LicenseViolation = { type: 'relation' | 'way'; id: number; license: string };
function checkLicenseTags(elements: { type: string; id: number; tags?: Record<string, string> }[]): LicenseViolation[];
// allow-list, case-insensitive: 'cc0', 'cc0-1.0', 'pd', 'public domain'; a missing tag = CC0 (per OHM copyright page)
function assembleRelations(overpassJson: unknown): { features: GeoJSON.Feature[]; failed: { id: number; name: string; reason: string }[] };
// features carry properties { ohmRelation, name, nameEn, startDate, endDate, ambiguousDate }
```

- [ ] **Step 1: Write failing tests.**
  - `isValidOn({start_date:'1932-03-01', end_date:'1945-08-18'}, '1936-01-01')` → `{valid:true, ambiguous:false}`
  - `{start_date:'1936'}` → `{valid:true, ambiguous:true}`
  - `{start_date:'1920', end_date:'1936-01-01'}` → valid false
  - `{end_date:'1940'}` without a start → valid false
  - `checkLicenseTags` flags `license=CC-BY-SA-2.0` on a way and accepts a missing tag and `CC0-1.0`.
  - `assembleRelations(squareFixture)` returns 1 Polygon whose area is about 1 deg². A relation made only of `boundary`-role lines with no closed ring goes to `failed`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. `assemble.ts` uses `osmtogeojson`. `overpass.ts` posts queries to `https://overpass-api.openhistoricalmap.org/api/interpreter` with a 300 s timeout and three retries with backoff.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Implement `fetch-ohm.ts --date 1936-01-01`.**
  1. Query 1: tags of `rel["boundary"="administrative"]["admin_level"="2"]`, then filter with `isValidOn`.
  2. Query 2: `rel(id:…);out geom;`.
  3. Query 3: `rel(id:…);way(r);out tags;`.
  4. If `checkLicenseTags` finds violations, exclude those features and list them.
  5. Assemble the features.
  6. Run a topology-preserving simplification over all features together (tolerance about 100 m; coordinates rounded to 4 decimals) and write `snapshot.topo.json.gz`, which must be **≤ 15 MB**.
  7. Write `provenance.json`: `{ fetchedAt, overpassTimestamp, queries, relationIds, ambiguousDates, licenseExclusions, assemblyFailures, files: { [name]: { sha256, bytes } } }`.
  8. Gzip with header mtime 0 and stable key order, so that re-compressing identical data gives identical bytes.

  Also add `verifyProvenance(dir: string): { file: string; expected: string; actual: string }[]` in `tools/map-pipeline/provenance.ts`. It returns mismatches. `map:build` and `validate:data` fail on any mismatch.

  Tests for this:
  - `verifyProvenance` on a fixture dir with one byte changed returns 1 mismatch.
  - `gzipStable(x)` gives identical bytes twice.
- [ ] **Step 6: Implement `fetch-naturalearth.ts`.** Download these from `raw.githubusercontent.com/nvkelso/natural-earth-vector` **at a pinned commit SHA** (not `master`), then gzip them and record provenance (URL, commit SHA, date, sha256):
  - `ne_10m_land`
  - `ne_50m_lakes`, keeping lakes ≥ 5,000 km²
  - `ne_10m_admin_1_states_provinces`, filtered to China, Mongolia and Taiwan
- [ ] **Step 7:** Run `npm run map:fetch`. Expected: about 197 relations; `assemblyFailures` contains the 2 Finland–USSR line relations; `licenseExclusions` lists each one with its reason (expected empty).
- [ ] **Step 8:** Commit: `Add OHM fetch with license checks and pinned 1936 snapshot`.

---

### Task 5: Curation engine (rules applied to geometry)

**Files:**
- Create: `tools/map-pipeline/rules/schema.ts`, `tools/map-pipeline/curate/{applyRules.ts, gaps.ts, overlaps.ts, area.ts}`
- Test: `tests/map-pipeline/applyRules.test.ts`, `tests/map-pipeline/gaps.test.ts`, `tests/map-pipeline/overlaps.test.ts` (all on synthetic squares)

**Interfaces (produces):**

```ts
type Rule =
 | { op: 'assign'; ohmRelation: number; polity: PolityId; sources: SourceId[]; note?: string }
 | { op: 'drop'; ohmRelation: number; reason: string; sources: SourceId[] }
 | { op: 'splitParts'; polity: PolityId; bbox: [number, number, number, number]; newPolity: PolityId; sources: SourceId[] }
 | { op: 'subtract'; from: PolityId; minus: PolityId[]; reason: string }
 | { op: 'zone'; id: RegionId; kind: 'disputed_zone' | 'undefined_zone';
     geometry: { overlapOf: [PolityId, PolityId] } | { gapNear: [number, number] } | { file: string };
     owner: PolityId | null; controller: PolityId | null; claims: PolityId[]; sources: SourceId[]; note: string }
 | { op: 'assignGap'; near: [number, number]; polity: PolityId; sources: SourceId[]; note: string }
 | { op: 'carve'; from: PolityId; polity: PolityId; admin1: string[]; extraFile?: string;
     boundaryBasis: 'approximate'; sources: SourceId[]; note: string };      // used in Task 7
type CuratedRegion = GeoJSON.Feature<GeoJSON.MultiPolygon, RegionData>;
type CurationLog = { rule: number; op: string; detail: string; areaKm2?: number }[];
function applyRules(features: GeoJSON.Feature[], rules: Rule[], land: GeoJSON.Feature, lakes: GeoJSON.Feature[],
                    admin1?: GeoJSON.Feature[]): { regions: CuratedRegion[]; log: CurationLog; gaps: Gap[]; overlaps: Overlap[] };
type Gap = { near: [number, number]; areaKm2: number; resolved: 'auto' | 'rule' | 'unresolved' };
type Overlap = { a: RegionId; b: RegionId; areaKm2: number };
function areaKm2(g: GeoJSON.Geometry): number;   // spherical area
```

Fixed order of operations:
1. assign/drop
2. splitParts
3. carve
4. subtract
5. zone
6. clip to land and remove lakes
7. explicit `assignGap`
8. auto gaps
9. overlap check

Auto-gap rule: a gap under 1,000 km² that touches exactly one region is merged into it and logged. Every other gap is `unresolved`. Region ids are `R_<POLITY>` for territories, and the zone id for zones.

- [ ] **Step 1: Write failing tests** on squares A(0..2,0..2) and B(1..3,0..2) with a land square covering everything:
  - `subtract B from A` leaves A with an area of about 1 deg².
  - `zone overlapOf [A,B]` creates `R_Z` with claims [A,B] and removes the overlap from both.
  - `splitParts` moves only the part whose centroid is inside the bbox.
  - A 0.01 deg² hole touching only A is auto-merged into A.
  - A gap touching A and B stays `unresolved`.
  - An `assign` to an unknown relation throws `/relation 999 not found/`.
  - `overlaps` reports A∩B when no rule resolves it.
  - Every output region has a `boundaryBasis` (`historical` by default, `approximate` from `carve`).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement with a permissively licensed geometry library (e.g. `@turf/*`, MIT) or mapshaper commands. Record the choice in `tools/map-pipeline/README.md`.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `Add rule-based map curation engine`.

---

### Task 6: 1936 rules, polity roster and map build

**Files:**
- Create: `tools/map-pipeline/rules/1936-01-01.json`, `tools/map-pipeline/cli/build-map.ts`, `data/scenarios/1936-01-01/polities/<ID>.json` (roster fields only), `data/scenarios/1936-01-01/map/{regions.topo.json, regions.json, checkpoints.json, validation-report.json}`
- Modify: `data/sources.json` (every source cited by rules), `tools/data/validate-data.ts` (also loads map outputs)
- Test: `tests/data/map-output.test.ts`, `tests/data/map-checkpoints.test.ts`

**Interfaces:**
- Consumes: `applyRules`, `areaKm2` (Task 5); `validateBundle` (Task 2); `topOverlord` (Task 3).
- Produces:
  - `regions.topo.json`: one TopoJSON object `regions`; feature `id` = RegionId.
  - `regions.json`: `Record<RegionId, RegionData>`.
  - `validation-report.json`: `{ gaps, overlaps, log, unresolvedCount }`.

**Status decisions (revised 2026-12-14 after research; all values become sourced `Fact`s in Task 6/8):**

Terms:
- **geographic entity** = a region (e.g. "Gran Chaco", "Svalbard"); it is never a polity.
- **sovereign entity** = a polity with no `overlord` relationship.
- **dependency** = a polity with ≥1 `overlord` relationship.
- **playable** = a gameplay choice, independent of recognition. Per the owner's requirement, de facto self-governing entities are playable even when their sovereignty or recognition was disputed.

Evidence gathered on 2026-12-14 is from English Wikipedia and the primary texts it quotes. It is therefore **one source family**: each item is `estimated` ("single source; not cross-checked") until Task 8 adds a non-Wikimedia second source.

| Polity | legalStatus | deFactoStatus | Relationships | Recognition (summary) | Playable | Evidence so far |
|---|---|---|---|---|---|---|
| Iceland (ISL) | `sovereign_state` | independent | `personal_union` DEN; `external_relations_conducted_by` DEN | The Act of Union (1918) "recognized Iceland as a fully independent and sovereign state" | yes | Wikipedia "Danish–Icelandic Act of Union": Iceland "asked Denmark to represent on its behalf foreign affairs and defense interests, while maintaining full control of them"; neutrality declared; revision possible from 1940. Shared king Christian X. *Re-verified 2026-12-14; a coast-guard arrangement is not asserted (not in the sources).* |
| Bhutan (BHU) | `protected_state` (our classification; the sources name no category, so a note is required) | independent (internal) | `external_relations_guided_by` GBR | — (research in Task 8) | **yes** | Treaty of Punakha (1910), revised Art. VIII: Britain "undertakes to exercise no interference in the internal administration of Bhutan"; Bhutan "agrees to be guided by the advice of the British Government in regard to its external relations". Ruler: Jigme Wangchuck (1926–1952). Not a dependency: no `overlord`. |
| Tibet (TIB) | `unrecognised_state` | independent | `sovereignty_claimed_by` CHN | "Almost no country formally recognized" its independence; a January 1913 treaty with Mongolia proclaimed "mutual recognition" (not third-state recognition) | yes | Wikipedia "Tibet (1912–1951)": "de facto independent" from 1912. China rejected the Simla Convention. A regent (Reting, 1934–1941) governed after the 13th Dalai Lama died in December 1933. **Eastern Kham** (east of the Drichu/Yangtze) was under Chinese warlord control (Liu Wenhui), so the Tibet–China boundary is `approximate` and goes in the CP-B memo. |
| Mongolia (MNG) | `partially_recognised_state` (provisional) | independent (de facto; Soviet satellite) | `sovereignty_claimed_by` CHN; `client_of` SOV | "Disputed; see sources" until Task 8 | yes | Wikipedia "Mongolian People's Republic": a 1921 treaty with Soviet Russia; a 1934 verbal mutual-aid agreement "followed by a formal agreement in 1936". That agreement is **after** the start date, so it is not in the baseline. The page gives no list of recognising states, and the 1924 Sino-Soviet agreement page was not found. **Task 8 must confirm the recognition status**; if no recognition by a state other than Tuva can be sourced, change it to `unrecognised_state`. The leader on 1 Jan 1936 is unconfirmed: `unknown` until sourced. |
| Tannu Tuva (TUV) | `partially_recognised_state` | independent (de facto; Soviet-aligned) | `client_of` SOV (to confirm) | Formally recognised only by the USSR (1924) and Mongolia (1926) | yes | Wikipedia "Tuvan People's Republic". A Chinese claim is **not** asserted until sourced |
| Manchukuo (MAN) | `partially_recognised_state` | dependent (Japanese client) | `client_of` JPN; `sovereignty_claimed_by` CHN | By 1936-01-01: El Salvador (3 Mar 1934), Dominican Republic (1934), Costa Rica (23 Sep 1934); USSR de facto only (23 Mar 1935) | yes | Wikipedia "Manchukuo" |
| All other independent states, incl. the dominions (Canada, Australia, New Zealand, South Africa, Irish Free State), Egypt, Iraq, Nepal, Muscat and Oman, Yemen, Saudi Arabia, Afghanistan, Ethiopia, Liberia and the microstates (Andorra, Liechtenstein, Luxembourg, Monaco, San Marino, Vatican City) | `sovereign_state` | independent | Treaty relationships recorded where sourced (e.g. Egypt–GBR 1922 reserved points, Iraq–GBR 1930 treaty) as notes; **not** as `overlord` | sourced per polity | yes | Cross-check the roster against Wikipedia "List of sovereign states in the 1930s" plus a second reference in Task 8 |
| Danzig (DAN) | `free_city` | autonomous | `external_relations_conducted_by` POL | Under League of Nations protection | no | Treaty of Versailles provisions, to cite |
| Tangier (TGR) | `international_zone` | dependent | none (multi-power administration in a note) | — | no | to cite |
| Newfoundland (NFL) | `colony`-like: `colony` with a note "Dominion; self-government suspended 1934 (Commission of Government)" | dependent | `overlord` GBR | — | no | to cite |
| Philippines (PHI) | `colony` with a note "Commonwealth since 15 Nov 1935" | autonomous | `overlord` USA | — | no | to cite |
| French Algeria (ALG) | `integral_part` | dependent | `overlord` FRA | — | no | to cite |
| Sudan (SUD) | `condominium` | dependent | `overlord` GBR, `overlord` EGY | — | no | to cite |
| Interior Oman | not a polity in Stage 1: undefined zone `R_UNDEF_OMAN_INTERIOR`, `claims ['OMA']` | — | — | — | — | Treaty of Seeb (1920) autonomy, to cite. **Owner to review at CP-C** whether the Imamate should become a playable `autonomous_regime` |
| Chinese factions | decided at CP-B (Task 7) | | `nominal_authority_of` CHN | | per memo | memo |

Colonies, protectorates, mandates and leased territories are dependencies (not playable in Stage 1). Each is its own polity so independence can happen later without creating new entities.

Region claims mirror the relationship facts: R_TIB, R_MNG and R_MAN get `claims: ['CHN']`.

**Known conflicts from the spike that must each get a rule with a cited source:**

| Conflict | Default rule |
|---|---|
| China ⟷ Manchukuo | `subtract CHN minus MAN`; R_MAN claims [CHN] |
| Dominion vs Commission of Newfoundland | `drop` the Dominion relation |
| USA ⟷ Philippines | `subtract USA minus PHI` |
| Bolivia ⟷ Paraguay (Chaco) | `zone R_DISPUTED_CHACO`, claims [BOL, PAR]; controller from research on the 1935 ceasefire positions, else `null` with a note |
| Denmark ⟷ Iceland | `subtract DEN minus ISL` |
| British Western Pacific Territories | `drop` (administrative umbrella) |
| Union of South Africa ⟷ Basutoland | `subtract SAF minus BAS` |
| Egypt ⟷ Sudan | `subtract EGY minus SUD`; research the Halaib/Wadi Halfa administrative line and flag it |
| Trucial States ⟷ Oman; Iraq ⟷ Saudi Arabia; Zanzibar ⟷ Tanganyika; New Zealand ⟷ Samoa/Cook Is.; Tibet ⟷ British Raj; Tibet ⟷ Bhutan; Chile ⟷ Argentina; USSR ⟷ China/Manchukuo/Norway | One rule each. Where history gives no clear answer, use a `zone` of kind `disputed_zone` with both claims, e.g. the Saudi–Iraqi Neutral Zone |
| Kingdom of Sine ⟷ French West Africa | `drop` Sine (traditional kingdom inside a French colony, not a separate polity on the political map) |
| Kwangchowan ⟷ Indochina ⟷ China | KWA becomes its own `leased_territory` with overlord FRA; subtract it from both |

| Gap | Default |
|---|---|
| Interior Oman | Undefined zone (see above) |
| Hadhramaut | Research; Aden Protectorate if sourced |
| Ilemi Triangle; Bir Tawil/Halaib | `disputed_zone` with sourced claims |
| Svalbard | `assignGap` → NOR |
| South Georgia | GBR (Falkland Islands Dependencies) |
| Martinique | `assignGap` → new colony polity MTQ, overlord FRA |
| Kerguelen | FRA |
| Small Arctic islands | Auto |

**Splitting overseas parts:** list every relation with parts more than 1,000 km from its capital. Split each such part into its own polity (`splitParts`) unless it is legally metropolitan territory; that decision is cited.

- [ ] **Step 1: Write failing tests.**

```ts
// tests/data/map-output.test.ts
it('has no overlaps above 1 km²', () => expect(report.overlaps.filter(o => o.areaKm2 > 1)).toEqual([]));
it('has no unresolved gaps above 1,000 km²', () => expect(report.gaps.filter(g => g.resolved === 'unresolved' && g.areaKm2 > 1000)).toEqual([]));
it('every region id in topology exists in regions.json and vice versa', ...);
it('bundle validates with zero errors', () => expect(errors(validateBundle(loadDataBundle()))).toEqual([]));
it('topology file is at most 2 MB uncompressed', ...);
it('every rule cites at least one source except subtract', ...);
it('map build is reproducible: two runs of map:build give byte-identical outputs', ...); // compare sha256 of regions.topo.json, regions.json, validation-report.json
it('build fails when a pinned input does not match its provenance sha256', ...);

// tests/data/map-checkpoints.test.ts — table-driven: point-in-polygon on regions.topo.json, owner via regions.json,
// then expectTop compared with topOverlord(state, owner); expectPolity compared with owner exactly.
```

  `checkpoints.json` entries have the shape `{ place, lon, lat, expectPolity?, expectTop?, sources }`. Before adding each row, attach a source (e.g. the place's Wikipedia article). If a source contradicts a row, **stop and flag it to the owner**; do not change the expectation silently.

| Place | lon, lat | Expect |
|---|---|---|
| Saarbrücken | 7.00, 49.23 | top GER |
| Strasbourg | 7.75, 48.58 | top FRA |
| Eupen | 6.03, 50.63 | top BEL |
| Sønderborg | 9.79, 54.91 | top DEN |
| Königsberg (Kaliningrad) | 20.51, 54.71 | top GER |
| Breslau (Wrocław) | 17.04, 51.11 | top GER |
| Stettin (Szczecin) | 14.55, 53.43 | top GER |
| Danzig (Gdańsk) | 18.65, 54.35 | polity DAN |
| Memel (Klaipėda) | 21.13, 55.71 | top LTU |
| Vilnius | 25.28, 54.69 | top POL |
| Lwów (Lviv) | 24.03, 49.84 | top POL |
| Kishinev (Chișinău) | 28.86, 47.01 | top ROU |
| Uzhhorod | 22.29, 48.62 | top CSK |
| Bolzano | 11.35, 46.50 | top ITA |
| Trieste | 13.77, 45.65 | top ITA |
| Fiume (Rijeka) | 14.44, 45.33 | top ITA |
| Zara (Zadar) | 15.23, 44.12 | top ITA |
| Rhodes | 28.22, 36.43 | top ITA |
| Tirana | 19.82, 41.33 | top ALB |
| Viipuri (Vyborg) | 28.75, 60.71 | top FIN |
| Petsamo (Pechenga) | 31.17, 69.55 | top FIN |
| Reykjavík | −21.94, 64.15 | polity ISL |
| Dublin | −6.26, 53.35 | top IRL |
| Antakya | 36.16, 36.20 | top FRA |
| Damascus | 36.29, 33.51 | top FRA |
| Jerusalem | 35.22, 31.78 | top GBR |
| Amman | 35.93, 31.95 | top GBR |
| Baghdad | 44.37, 33.31 | top IRQ |
| Mosul | 43.13, 36.34 | top IRQ |
| Aden | 45.03, 12.79 | top GBR |
| Mukden (Shenyang) | 123.43, 41.80 | polity MAN |
| Chengde | 117.96, 40.95 | polity MAN |
| Dairen (Dalian) | 121.61, 38.91 | top JPN |
| Keijō (Seoul) | 126.98, 37.57 | top JPN |
| Pyongyang | 125.76, 39.04 | top JPN |
| Taihoku (Taipei) | 121.56, 25.03 | top JPN |
| Toyohara (Yuzhno-Sakhalinsk) | 142.74, 46.96 | top JPN |
| Kyzyl | 94.45, 51.72 | polity TUV |
| Ulaanbaatar | 106.92, 47.92 | polity MNG |
| Lhasa | 91.13, 29.65 | polity TIB |
| Hong Kong (Victoria) | 114.16, 22.28 | top GBR |
| Macau | 113.54, 22.19 | top POR |
| Panaji (Goa) | 73.83, 15.49 | top POR |
| Pondichéry | 79.83, 11.93 | top FRA |
| Hanoi | 105.85, 21.03 | top FRA |
| Batavia (Jakarta) | 106.85, −6.21 | top NLD |
| Manila | 120.98, 14.60 | top USA |
| Addis Ababa | 38.74, 9.03 | polity ETH |
| Asmara | 38.93, 15.32 | top ITA |
| Mogadishu | 45.34, 2.05 | top ITA |
| Tripoli | 13.19, 32.89 | top ITA |
| Khartoum | 32.53, 15.50 | polity SUD |
| Tangier | −5.81, 35.77 | polity TGR |
| Tetuan | −5.37, 35.57 | top ESP |
| Algiers | 3.06, 36.75 | top FRA |
| Léopoldville (Kinshasa) | 15.31, −4.32 | top BEL |
| Luanda | 13.23, −8.84 | top POR |
| Windhoek | 17.08, −22.56 | top SAF |
| Dar es Salaam | 39.28, −6.79 | top GBR |
| St. John's | −52.71, 47.56 | top GBR |

- [ ] **Step 2:** Run `npx vitest tests/data`. Expected: FAIL (no outputs yet).
- [ ] **Step 3:** Write a roster file for every polity. Fill only the roster fields: `id`, `name`, `aliases`, `legalStatus`, `deFactoStatus`, `relationships`, `playability`, `area`, `color`, `wikidata`. Status facts use the evidence in the table above (confidence `estimated`, note `single source; not cross-checked`) until Task 8 cross-checks them. Every other `Fact` is `{ value: null, confidence: 'unknown', sources: [] }`; Task 8 fills them in.
  - **Do not** set the names from the OHM `name` tag without checking them. The English short name follows common historical usage, with the source cited in `officialName` later. Polity ids used above are binding.
- [ ] **Step 4:** Write the rules file. Each rule's `sources` must exist in `sources.json`; add reference sources as needed.
  - Implement `build-map.ts`: snapshot + Natural Earth → `applyRules` → TopoJSON (shared arcs, quantised) + `regions.json` + `validation-report.json`.
- [ ] **Step 5:** Run `npm run map:build && npx vitest tests/data && npm run validate:data`. Expected: PASS. Iterate on the rules, not on the tests, until they do.
- [ ] **Step 6:** Commit: `Build 1 January 1936 map from curated OHM data`.

---

### Task 7: China 1936 factions — research memo (CP-B), then approximate regions

**Files:**
- Create: `docs/research/china-1936-factions.md`; after approval: faction polity files, `carve` rules, optional `tools/map-pipeline/rules/extra/*.geojson`
- Test: extend `tests/data/map-checkpoints.test.ts` and `tests/data/map-output.test.ts`

**Interfaces:**
- Consumes: the `carve` rule (Task 5) and Natural Earth admin-1 China (Task 4).

- [ ] **Step 1: Write the memo.** For each candidate regime that existed on **1 Jan 1936**, record:
  - leader
  - territory, described by 1936 provinces
  - relationship to the Nanjing government
  - date of establishment, with ≥ 2 sources (or 1 with the confidence stated)
  - a recommendation: separate playable polity / part of China / omit

  Candidates to *investigate* (inclusion is not presumed):
  - Shanxi (Yan Xishan)
  - Guangxi (Li Zongren / Bai Chongxi)
  - Guangdong (Chen Jitang)
  - Yunnan (Long Yun)
  - Sichuan (Liu Xiang)
  - Xinjiang (Sheng Shicai)
  - the Ma family in Qinghai/Ningxia
  - the Chinese Communist Party's Shaanxi base area
  - the Hebei–Chahar Political Council
  - the East Hebei Autonomous Council
  - **Exclude** anything founded after 1936-01-01, e.g. the Mongol Military Government (May 1936); if in doubt, check the date.

  The memo also covers **Tibet's eastern boundary** (Kham/Xikang, under Chinese warlord control in 1936) and Qinghai: who controlled what on 1 Jan 1936, and how the Tibet–China line is approximated.

  The memo also states how boundaries will be approximated (modern Natural Earth admin-1 units ± hand-drawn cuts for 1936 provinces such as Chahar and Suiyuan) and that these regions get `boundaryBasis: 'approximate'`.
- [ ] **Step 2: STOP.** Present the memo to the owner (CP-B) and wait for approval or changes.
- [ ] **Step 3:** Add a checkpoint test row for each approved faction (its seat, e.g. Taiyuan for Shanxi if approved). Assert that each faction region has `boundaryBasis === 'approximate'`. Expected: FAIL.
- [ ] **Step 4:** Add faction polities: `legalStatus: 'autonomous_regime'` (sourced), relationship `nominal_authority_of` CHN (sourced), `playability: { playable: true, rationale }`. Add the `carve` rules and rebuild the map.
- [ ] **Step 5:** Run `npm run map:build && npx vitest tests/data && npm run validate:data`. Expected: PASS.
- [ ] **Step 6:** Commit: `Add approved 1936 Chinese factions with approximate boundaries`.

---

### Task 8: Polity facts — research tools, data entry and review report

**Files:**
- Create: `tools/research/wikidata-1936.ts`, `tools/research/maddison-import.ts`, `tools/research/maddison-map.json`, `data/research/wikidata-1936-01-01.json`, `data/raw/maddison/{mpd2023.xlsx, provenance.json}`, `tools/data/review-report.ts`, `docs/reports/stage1-data-review.md`
- Modify: every `data/scenarios/1936-01-01/polities/*.json`, `data/sources.json`
- Test: `tests/research/maddison-import.test.ts`, `tests/research/wikidata-parse.test.ts`, `tests/data/polity-coverage.test.ts`

**Interfaces (produces):**

```ts
function parseWikidataResults(json: unknown, isoDay: string): Record<string /*QID*/, {
  headsOfState: PersonCandidate[]; headsOfGovernment: PersonCandidate[]; capitals: CapitalCandidate[] }>;
// keeps statements whose P580 ≤ day < P582 (missing P582 = open-ended); preserves reference URLs
function importMaddison(rows: MaddisonRow[], map: Record<PolityId, { code: string; borderNote: string }>, year: 1936):
  Record<PolityId, { population: Fact<number>; gdpPerCapita: Fact<{ amount: number; unit: string }> }>;
// MPD 'pop' is in thousands → persons (×1000). Every result: confidence 'estimated', sources ['maddison-2023'],
// note = borderNote. Missing value → null/'unknown'. Never interpolates.
```

- [ ] **Step 1: Write failing tests.**
  - `parseWikidataResults` keeps a head of state 1934-08-02→1945-04-30 and drops one that ended 1935-12-31.
  - `importMaddison` turns pop `65000` (thousands) into `65_000_000` and copies the unit string from the codebook constant.
  - A missing 1936 row gives `{ value: null, confidence: 'unknown' }`.
  - `polity-coverage.test.ts`:
    - every **playable** polity has non-null `capital`, `headOfState` and `officialName`, or an explicit `note` explaining why it is unknown
    - `regimeCategory` is always `gameplay`
    - the report lists 0 facts marked `verified` with fewer than 2 independent sources
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement both tools.
  - The Wikidata SPARQL goes to `query.wikidata.org`; its output is cached in `data/research/`.
  - The Maddison file is downloaded once from the link on the verified rug.nl page, stored with provenance, and parsed with a permissively licensed dev dependency.
  - If a host is blocked, ask the owner to allow it. Do not work around the block.
- [ ] **Step 4: Fill in the facts for every sovereign polity, then for dependencies** (capital and official name only).
  - Wikidata gives the candidate values.
  - Cross-check with a non-Wikimedia reference, e.g. WorldStatesmen (`www.worldstatesmen.org`) or Rulers.org (`rulers.org`). If they're blocked, request the hosts.
  - Two agreeing sources → `verified`. One → `estimated` with "single source; not cross-checked". A conflict → `unknown`, with a note listing both values.
  - `governmentDescription` is a short neutral description in our own words, with sources. `regimeCategory` is our gameplay classification.
- [ ] **Step 5:** Implement `review-report.ts` and run `npm run report:data`. It writes `docs/reports/stage1-data-review.md` with:
  - counts per confidence level
  - a table per polity (value / confidence / sources)
  - all map zones, flagged rules and unresolved items
- [ ] **Step 6:** Run `npm test && npm run validate:data`. Expected: PASS.
- [ ] **Step 7:** Commit: `Add sourced 1936 polity facts and data review report`.

---

### Task 9: Translation support

**Files:**
- Create: `src/i18n/index.ts`, `src/i18n/localize.ts`, `src/i18n/locales/en/ui.json`, `src/i18n/locales/sv/ui.json` (starts as `{}`)
- Modify: `eslint.config.js` (enable `i18next/no-literal-string` for `src/ui/**`), `src/ui/App.tsx` (real `t`)
- Test: `tests/i18n/i18n.test.ts`

**Interfaces (produces):**

```ts
function initI18n(lang?: 'en' | 'sv'): Promise<void>;        // fallbackLng 'en'
function localize(text: LocalizedText, lang: string): string; // text[lang] ?? text.en
function formatGameDate(iso: string, lang: string): string;   // Intl.DateTimeFormat, UTC, e.g. '1 January 1936' for en-GB
```

- [ ] **Step 1: Write failing tests.**
  - `localize({en:'Poland'}, 'sv') === 'Poland'`
  - `formatGameDate('1936-01-01','en') === '1 January 1936'` (`en` maps to the `en-GB` format)
  - With `sv` active and an empty catalogue, `t('select.title')` returns the English string
  - Every `sv` key exists in `en`
  - Every `t('…')` key literal found in `src/ui/**` exists in `en/ui.json`
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. The UI language is stored in the Zustand store and defaults to `en`.
- [ ] **Step 4:** Run `npm test && npm run lint`. Expected: PASS.
- [ ] **Step 5:** Commit: `Add i18n with English catalogue and Swedish fallback`.

---

### Task 10: Data bundle, loader and store

**Files:**
- Create: `tools/data/build-bundle.ts`, `src/content/loadScenario.ts`, `src/store/gameStore.ts`
- Modify: `package.json` (`build:data` → validate + bundle into `public/generated/1936-01-01/{bundle.json, regions.topo.json}`)
- Test: `tests/content/loadScenario.test.ts`, `tests/store/gameStore.test.ts`

**Interfaces:**
- Consumes: `validateBundle`, `toScenarioInput`, `createInitialState`.
- Produces:

```ts
function loadScenario(baseUrl: string, id: string, fetchFn?: typeof fetch): Promise<ScenarioBundle>;
// parses with zod; throws ScenarioLoadError(message, issues) if validateBundle reports errors
type Screen = 'select' | 'game' | 'credits';
type GameStore = {
  status: 'idle' | 'loading' | 'ready' | 'error'; error: string | null;
  bundle: ScenarioBundle | null; state: GameState | null;
  screen: Screen; lang: 'en' | 'sv';
  selectedPolity: PolityId | null; hoveredPolity: PolityId | null;
  load(id: string): Promise<void>;          // builds state with playerPolity null
  select(id: PolityId | null): void; hover(id: PolityId | null): void;
  startGame(id: PolityId): void;            // rebuilds state with playerPolity; screen 'game'; throws if not playable
  openCredits(): void; back(): void;        // back: credits/game → select
  setLang(l: 'en' | 'sv'): void;
};
```

- [ ] **Step 1: Write failing tests.**
  - The loader rejects a fixture with an unknown region owner, and its `issues` include `regions.R_X.owner`.
  - The store goes `idle → loading → ready` with a mocked fetch.
  - `startGame('C')` on a colony throws and leaves `screen === 'select'`.
  - `back()` from credits returns to `select`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. The store calls `loadScenario(import.meta.env.BASE_URL + 'generated', id)`.
- [ ] **Step 4:** Run `npm test && npm run build`. Expected: PASS; `dist/generated/1936-01-01/bundle.json` exists.
- [ ] **Step 5:** Commit: `Add scenario bundling, loader and game store`.

---

### Task 11: Interactive world map

**Files:**
- Create: `src/ui/map/WorldMap.tsx`, `src/ui/map/mapStyle.ts`, `src/ui/map/markers.ts`
- Test: `tests/ui/map/mapStyle.test.ts`, `tests/ui/map/markers.test.ts`, `tests/ui/map/WorldMap.test.tsx`

**Interfaces:**
- Consumes: `GameStore` (Task 10), `topOverlord` (Task 3), `localize` (Task 9).
- Produces:

```ts
function fillFor(region: RegionState, s: GameState, polities: Record<PolityId, PolityData>): string;
// playable owner → own color; non-playable owner → topOverlord color mixed 45% toward #ffffff;
// disputed_zone → 'url(#hatch-disputed)'; undefined_zone → '#c8c4b8'; owner null → '#c8c4b8'
function needsMarker(projectedAreaPx: number): boolean;    // < 12
type WorldMapProps = { highlight?: PolityId | null; onSelect(id: PolityId | null): void };
```

The map:
- projects with `geoMiller` once per topology load
- uses one `<path>` per region, keyed by RegionId, inside a zoomable `<g>` (d3-zoom, scale extent 1–40)
- shows polities that need markers as screen-constant circles (radius 4 px) at their capital, or at the region centroid if the capital is unknown
- on hover, highlights all regions of the hovered polity and shows a tooltip with the name, legal status and overlord
- tooltips for `approximate` or `constructed` regions add the "Approximate boundary" or "Game region" label
- on click, selects the owning polity; clicking the sea deselects
- is keyboard operable: the polity list in Task 12 is the accessible path; the map paths get `aria-label`

- [ ] **Step 1: Write failing tests.**
  - The `fillFor` cases above: playable GER → its color; the colony KEN → the mixed GBR color; the disputed zone → hatch.
  - `needsMarker(11.9) === true` and `needsMarker(12) === false`.
  - `WorldMap` with the fixture bundle renders 1 path per region. Clicking a path calls `onSelect` with the owner. A region with `boundaryBasis: 'approximate'` shows the translated label in its tooltip.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test && npm run lint`. Expected: PASS.
- [ ] **Step 5:** Commit: `Add interactive SVG world map`.

---


**Attribution on the map (owner decision 2026-12-14, Task 4 license policy):** IGN Spain's CC-BY 4.0 terms require the attribution to be visible with the data, at the foot of the map. Kartverket requires its name in every context. The map therefore shows a compact attribution line, generated from `provenance.json` `attributions`, with a link to the full credits. Test: the line lists every attribution that requires display on the map.

### Task 12: Country selection, info panel, game placeholder and credits

**Files:**
- Create: `src/ui/select/{CountrySelectScreen.tsx, PolityList.tsx, searchPolities.ts}`, `src/ui/polity/{PolityInfoPanel.tsx, FactValue.tsx}`, `src/ui/game/GameScreen.tsx`, `src/ui/credits/CreditsScreen.tsx`
- Modify: `src/ui/App.tsx` (switches on `screen`), `src/i18n/locales/en/ui.json`
- Test: `tests/ui/select/searchPolities.test.ts`, `tests/ui/polity/PolityInfoPanel.test.tsx`, `tests/ui/select/CountrySelectScreen.test.tsx`, `tests/ui/credits/CreditsScreen.test.tsx`

**Interfaces:**

```ts
function normalizeForSearch(s: string): string;  // lower case, NFD, strip combining marks
function searchPolities(ps: PolityData[], query: string, lang: string): PolityData[];
// matches localized name, officialName.value, aliases; sorted by name; empty query → all
```

Layout:

```
┌───────────────────────────────────────────────────────────────────┐
│ WORLD AT WAR – 1936          1 January 1936          [Credits]   │
├───────────────┬───────────────────────────────────┬───────────────┤
│ Search [____] │                                   │ POLAND        │
│ ▸ Europe (n)  │            WORLD MAP              │ Republic of … │
│   Albania     │                                   │ Capital  ✓    │
│   Andorra     │                                   │ Head of st. ✓ │
│ ▸ Asia (n)    │                                   │ Population ≈  │
│ …             │                                   │ Regime ◆ game │
│ □ show non-   │                                   │ Sources …     │
│   playable    │                                   │ [Play as …]   │
└───────────────┴───────────────────────────────────┴───────────────┘
```

- The list shows playable polities grouped by `area`, with a toggle for non-playable ones.
- Selecting in the list highlights on the map, and vice versa.
- `FactValue` shows the value plus a badge: ✓ Verified, ≈ Estimate, ◆ Game value, or ? Unknown. A tooltip lists source titles, and the `note` when present.
- Each polity shows a **Status** section with separate rows: legal status, de facto status, relationships (e.g. "Personal union with Denmark", "Claimed by China", "Client of Japan") and recognition. Every row has a confidence badge.
- Playability is shown separately as a game-design label: "Playable (game design choice)" with the rationale. It is never mixed into the historical rows.
- Non-playable polities show "Play as" disabled, with a tooltip that says why.
- `GameScreen` shows the top bar with the player polity, `formatGameDate(startDate)`, the map with the player's regions outlined, and a notice that time controls come in Stage 2.
- `CreditsScreen` lists every source with a `credit` or `redistributed: true`, showing its license name and link.

- [ ] **Step 1: Write failing tests.**
  - `searchPolities` finds Iran by "persia" (alias), Thailand by "SIAM", Poland by "polska" (alias), and "Curaçao" by "curacao"; an empty query returns all.
  - A panel for a polity whose facts are all unknown renders "Unknown" for each row, with no `NaN`, `undefined` or `null` text.
  - A verified fact shows the ✓ badge, and its tooltip contains both source titles.
  - Choosing "Play as" for a playable polity sets `screen` to `'game'`. For a colony the button is disabled.
  - For Manchukuo, the status rows show "Partially recognised state", "Client of Japan" and "Claimed by China" as three distinct rows, and the playability label is separate from them.
  - Credits include the Maddison citation text.
  - The info panel's fact section is headed "1 January 1936 (historical)" (i18n key, D15), and gameplay values (regime category, playability, colour) appear outside that section with a "Game value" label.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test && npm run lint && npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `Add country selection screen, info panel and credits`.

---

### Task 13: End-to-end check, screenshots and acceptance package (CP-C)

**Files:**
- Create: `tests/e2e/smoke.spec.ts`, `playwright.config.ts` (trace off), `tools/data/screenshots.ts`, `docs/reports/stage1-map-{world,europe,east-asia,africa,middle-east}.png`
- Modify: `docs/reports/stage1-data-review.md` (regenerated)

- [ ] **Step 1: Write the e2e test** against `vite preview`:
  - The map renders at least 180 region paths within 5 s.
  - Typing "poland" in the search box and clicking the result shows the info panel with "Warsaw".
  - Clicking Kenya on the map shows "Colony" and a disabled "Play as" button.
  - Clicking Danzig's marker selects Danzig.
  - "Play as Poland" shows "1 January 1936".
  - The console has no errors.
- [ ] **Step 2:** Run `npm run build && npm run e2e`. Expected: PASS.
- [ ] **Step 3:** Run `tools/data/screenshots.ts` (Playwright, deviceScaleFactor 2) and `npm run report:data`.
- [ ] **Step 4:** Run the full gate: `npm run lint && npm run typecheck && npm test && npm run check:licenses && npm run validate:data && npm run build && npm run e2e`. Expected: all pass.
- [ ] **Step 5:** Commit: `Add Stage 1 end-to-end test and review package`. Push only with the owner's explicit approval (D16).
- [ ] **Step 5a: Release gate.** No license entry in any `provenance.json` may be `verified: false`. Unverified OHM sources, e.g. Slovenia GURS, Newberry, or unsourced CC BY ways, must be verified or their geometry replaced before anything is published. List any that remain in the CP-C package.
- [ ] **Step 5b:** The final review also checks D9 (no scripted or date-triggered history) and D15 (baseline labelled as historical; nothing simulated labelled as history).
- [ ] **Step 6: STOP (CP-C).** Send the owner the report, the screenshots and the list of flagged items. Stage 1 is done only after their review.

---

## Stage 1 acceptance criteria (Definition of Done)

1. **Map**
   - Every polity of 1 Jan 1936 in the curated roster is drawn and clickable, including microstates via markers.
   - No overlaps > 1 km². No unresolved gaps > 1,000 km².
   - All location checkpoints pass.
   - Approximate boundaries are labelled.
2. **Polities**
   - Every sovereign entity (no `overlord` relationship) in the approved roster is playable, including partially recognised, unrecognised and protected states (Manchukuo, Tannu Tuva, Mongolia, Tibet, Bhutan, Iceland), plus the CP-B-approved Chinese factions.
   - Legal status, de facto status, relationships, recognition and playability are separate fields; the first four are sourced facts and the last is gameplay.
   - The info panel is headed "1 January 1936 (historical)" (D15).
   - Every dependency is shown with its legal status and overlord, coloured by its top overlord.
3. **Facts**
   - Every displayed fact carries one of the four confidence badges and its sources.
   - The validator enforces the confidence rules.
   - No fact without a source is shown as anything but Unknown or a game value.
4. **Licensing**
   - Every redistributed source has `commercialUse: 'allowed'` with recorded evidence.
   - No CShapes, historical-basemaps or COW data is in the repo.
   - There are no production dependency license violations.
   - The credits screen lists the attributions.
5. **Architecture**
   - The engine purity guardrail passes.
   - `createInitialState` is deterministic.
   - Regions and polities are separate, so finer game regions can be added later without engine changes.
6. **i18n:** no literal UI strings; English complete; Swedish falls back to English.
7. **Quality gate:** lint, typecheck, unit tests, license check, data validation, build and e2e all pass, locally and in CI.
8. **Owner review:** CP-B and CP-C completed.

**Out of scope for Stage 1:** time progression, speeds, Web Worker, saves/IndexedDB, flags, any simulation system, finer game regions.
