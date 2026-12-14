# WORLD AT WAR – 1936: Architecture & Data Design

Status: **approved (2026-12-14). Revision 3 adds the multi-axis status model and the development workflow requirements.**
Stage 1 plan: `docs/superpowers/plans/2026-12-14-stage1-map-and-country-selection.md`
License evidence: `docs/data-licenses.md`

---

## 0. Decisions recorded (2026-12-14)

| # | Decision |
|---|---|
| D1 | **Map detail.** The long-term aim is about 1,000–2,000 *game regions*, but Stage 1 uses whole polities as regions. The data model supports finer regions without rewriting the simulation. Constructed regions are always labelled as game constructs, never as historical provinces. |
| D2 | **Playable polities.** Every independent state of 1 Jan 1936 is playable, plus Manchukuo, Tannu Tuva and major Chinese factions where historically appropriate. Colonies, mandates and protectorates exist on the map with their real ownership relationships. Independence movements, rebellions and decolonisation must be possible later. |
| D3 | **Licensing.** Future commercial distribution must remain possible, so sources that permit commercial use are preferred. A license is never assumed from memory: it is verified at the source, and the evidence is documented before use. |
| D4 | **Language.** English first, with translation support from day one; Swedish to be added later. |
| D5 | **Future systems** to design for (not built in Stage 1): <ul><li>governments changing through elections, revolutions, coups and instability</li><li>propaganda, censorship, media control and public opinion</li><li>colonial independence and decolonisation</li><li>historical events that influence AI decisions without forcing outcomes</li><li>countries with their own goals that react to each other</li></ul> |
| D6 | Every value is one of **verified**, **estimated**, **gameplay** or **unknown**, and the UI shows which. |
| D7 | **Status model.** The model distinguishes four kinds of thing: geographic entities (regions), sovereign entities, dependencies and playable entities. Political entities whose sovereignty or recognition was disputed may still be playable. (Revision 3.) |
| D8 | **Workflow.** <ul><li>One task at a time, each checked by an independent reviewer (correctness, architecture, code quality, edge cases, test coverage).</li><li>All tests run after every task; findings are fixed before moving on; one commit per reviewed task.</li><li>No skipped or weakened tests.</li><li>No merge, pull request, deploy or release without the owner's approval.</li><li>The map and data pipeline must be reproducible: pinned inputs with checksums and byte-identical rebuilds.</li></ul> |

### Change caused by license verification

CShapes 2.0 was the proposed border source. Its dataset page states **CC BY-NC-SA 4.0** (non-commercial; see `docs/data-licenses.md`), which conflicts with D3. **The map source is now OpenHistoricalMap (OHM), which is CC0 except for individually tagged features.**

A spike on 2026-12-14 measured OHM's coverage for 1 Jan 1936:

- **197 country-level boundaries** were valid on 1 Jan 1936. None carried a non-CC0 license tag.
- They include Manchukuo, the Tuvan People's Republic, the microstates, Danzig, Tangier, Hong Kong, Macau, Kwangchowan and others.
- They covered **99.8 % of world land** (Natural Earth land, Antarctica excluded).
- The remaining gaps are mostly real undefined or disputed areas: interior Oman, Hadhramaut, the Ilemi Triangle and Bir Tawil/Halaib. There are also some missing islands, e.g. Svalbard and Martinique.
- Overlaps are mostly genuine claims or hierarchies, which our model represents explicitly:
  - China ⟷ Manchukuo
  - Bolivia ⟷ Paraguay (Chaco)
  - Denmark ⟷ Iceland
  - US ⟷ Philippines
  - Egypt ⟷ Sudan
  - an umbrella "British Western Pacific Territories" relation
  - a duplicated Newfoundland
- OHM has **no 1936 Chinese provinces** (only Zhejiang), so Chinese faction territories must be drawn by us as *approximate* boundaries.

CShapes and historical-basemaps are **not used anywhere** in the pipeline or the game.

---

## 1. Technical architecture

### 1.1 Guiding principles

1. **The engine knows nothing about React.** The simulation is a pure TypeScript library that takes state plus commands and returns the next state. It runs in a Web Worker, in Node tests or headless.
2. **Historical data is content, not code.** It lives in versioned JSON/TopoJSON files validated by schemas. Each fact carries its sources and a confidence level.
3. **Deterministic by construction.** Seeded PRNG, fixed system order, sorted iteration; no wall clock and no `Math.random`.
4. **Everything changes through commands and modifiers.** The player, the AI and events issue the same commands. Lasting effects are modifiers with a source and a duration.

### 1.2 Layers and folders

```
data/                      historical CONTENT (no logic)
  sources.json             bibliography + verified license records
  raw/                     pinned third-party snapshots (OHM, Natural Earth, Maddison) + provenance
  scenarios/1936-01-01/
    scenario.json          start date, data version
    polities/*.json        one file per polity (sovereign or dependent)
    map/                   generated regions.topo.json + regions.json + checkpoints.json
  research/                research memos' machine-readable outputs (e.g. Wikidata cache)
tools/                     offline Node/TS scripts (map pipeline, data bundling, research helpers)
src/
  engine/                  PURE TS: state types, initial state, (later) tick, systems, AI, events
  content/                 zod schemas + loaders: data → typed engine input
  i18n/                    translation setup + locale catalogues
  store/                   Zustand: UI state + engine snapshot
  ui/                      React components
  worker/, persistence/    (Stage 2) Web Worker host, IndexedDB saves
tests/                     cross-cutting tests (data validation, map checkpoints, e2e)
```

The dependency direction is strict: `ui → store → (worker) → engine ← content`. An ESLint rule enforces that `src/engine` imports nothing from `ui`, `store`, `persistence`, React or browser globals.

### 1.3 Simulation engine (unchanged from revision 1)

- The state is a plain, serializable, normalized object with sorted id arrays.
- One tick is one day. Systems run in a fixed order, each on a declared cadence (daily, weekly or monthly).
- Commands are queued and applied at the start of a tick. The player and the AI use the same commands.
- Modifiers are `{target, stat, op, value, source, expires}`. Stats are base plus modifiers, so the UI can explain every number.
- The engine runs in a Web Worker. The UI receives throttled snapshots.
- Saves go to IndexedDB with `formatVersion` and `dataVersion` and a migration chain.

### 1.4 UI and state

- Zustand holds UI state and a read-only snapshot of the engine state.
- The SVG map projects the shapes once. Fills come from the region owner, so border changes never touch the geometry.
- Translation uses i18next. UI strings live in locale catalogues; names in the data are `{ en, sv? }` objects.

---

## 2. Map and polity data model

### 2.1 Polities and the four kinds of entity

| Concept | What it is | Where it lives |
|---|---|---|
| **Geographic entity** | A piece of land with a geographic name (e.g. Gran Chaco, Svalbard). Never a political actor. | `Region` |
| **Political entity (polity)** | Anything that governs or is governed as a unit: a state, colony, protectorate, mandate, free city, regime, … | `Polity` |
| **Sovereign entity** | A polity with no `overlord` relationship. It may still be unrecognised, protected or a client of another state. | derived |
| **Dependency** | A polity with ≥1 `overlord` relationship (colony, protectorate, mandate, condominium, leased territory, integral part). | derived |
| **Playable entity** | A gameplay decision with a written rationale, independent of recognition. | `playability` |

A polity's political status is recorded on **separate axes**. The first four are historical facts with sources and confidence:
1. `legalStatus`: the formal arrangement. Values: `sovereign_state`, `partially_recognised_state`, `unrecognised_state`, `protected_state`, `colony`, `protectorate`, `mandate`, `condominium`, `leased_territory`, `integral_part`, `free_city`, `international_zone`, `autonomous_regime`.
2. `deFactoStatus`: `independent`, `autonomous` or `dependent`.
3. `relationships`: typed links to other polities, each a sourced fact:
   - `overlord`
   - `personal_union`
   - `external_relations_conducted_by`
   - `external_relations_guided_by`
   - `sovereignty_claimed_by`
   - `client_of`
   - `nominal_authority_of`
4. `recognition`: a short sourced description.
5. `playability` (gameplay, not a fact): `{ playable, rationale }`.

Examples (1 Jan 1936; single-source evidence until cross-checked):

| Polity | Legal status | Relationships |
|---|---|---|
| Iceland | sovereign state | personal union with Denmark; foreign affairs conducted by Denmark at Iceland's request |
| Bhutan | protected state | external relations guided by Britain under the Treaty of Punakha (1910); internal administration not interfered with |
| Tibet | unrecognised state | de facto independent; sovereignty claimed by China |
| Mongolia | partially recognised state | client of the USSR; claimed by China |
| Manchukuo | partially recognised state | client of Japan; claimed by China |

All five are playable.

Only `overlord` relationships drive the "coloured as owner's empire" display and the dependency logic. A client state like Manchukuo keeps its own colour, and its client status becomes a diplomacy and politics input in later stages. Independence later means removing an `overlord` relationship and changing `legalStatus`; nothing gets created from scratch.

### 2.2 Regions

A **region** is the atomic unit of territory and the only *geographic entity*. It has:
- an optional `geoName`

- `owner` (the legal sovereign) and `controller` (who holds it militarily)
- `claims`
- `kind`: `territory` | `disputed_zone` | `undefined_zone`
- **`boundaryBasis`**:
  - `historical`: from a historical boundary source
  - `approximate`: our approximation of a historical boundary
  - `constructed`: a game-made subdivision with no historical counterpart

The UI labels the latter two explicitly, as required by D1.

In Stage 1, each polity has one region (`R_<POLITY>`), plus explicit disputed and undefined zones. Later, finer game regions replace the `R_<POLITY>` regions. Engine code only ever asks "which regions does X own?", so it never notices the change.

### 2.3 Facts and confidence

```ts
Fact<T> = { value: T | null, confidence: 'verified'|'estimated'|'gameplay'|'unknown', sources: SourceId[], note?: string }
```

| Confidence | Rule (enforced by the validator) |
|---|---|
| verified | ≥ 2 independent cited sources agree |
| estimated | ≥ 1 source, plus a note explaining the method (e.g. "Maddison series for present-day borders") |
| gameplay | an abstract design value; never shown as history |
| unknown | value is `null` |

A historical **description** (e.g. of the government) is kept separate from its **game classification** (regime category). The description can be verified. The classification is a gameplay abstraction.

### 2.4 Map pipeline (offline, `tools/map-pipeline`)

1. **Fetch.** Get OHM country-level boundaries valid on 1936-01-01 from the OHM Overpass API. Check license tags on every relation and member way; any tag not on the CC0/PD allow-list stops the build.
2. **Pin.** Store a reduced-precision snapshot in `data/raw/ohm/1936-01-01/` with its fetch timestamp and query. The rest of the pipeline then runs offline and reproducibly.
3. **Apply curation rules.** A data file (`tools/map-pipeline/rules/1936-01-01.json`) maps each OHM relation to a polity. It also drops umbrellas, subtracts nested dependencies, splits overseas parts into their own polities, creates disputed and undefined zones, and assigns small gaps. **Every rule cites a source.**
4. **Clip and finish.** Clip to Natural Earth land, remove large lakes, simplify, and emit TopoJSON plus `regions.json`.
5. **Validate.** Check no overlaps (> 1 km²), report gaps, and test about 50 **location checkpoints** (e.g. Vilnius → Poland, Klaipėda → Lithuania, Chengde → Manchukuo) against the output.

Coastlines are modern (Natural Earth); this is a documented approximation.

---

## 3. Data sources and licenses

Verified at the source on 2026-12-14. Quotes and URLs are in `docs/data-licenses.md`.

| Source | Use | License (verified) | Commercial use | Status |
|---|---|---|---|---|
| OpenHistoricalMap | 1936 borders | CC0, except features with a `license=*` tag | Allowed (CC0 parts) | **Adopted**. The pipeline rejects tagged non-CC0 features. |
| Natural Earth | Land, coastlines, lakes; admin-1 shapes as a base for approximate Chinese faction borders | Public domain | Allowed | **Adopted** |
| Wikidata | Heads of state and government, capitals, names (as draft input) | CC0 (structured data) | Allowed | **Adopted** as a research input. Values are cross-checked, never trusted alone. |
| Maddison Project Database 2023 | Population, GDP per capita (1936) | CC BY 4.0 | Allowed with attribution | **Adopted**, with a credits screen. Mostly present-day-border series, so these values are *estimated*. |
| V-Dem | Regime indicators (Stage 3) | CC BY-SA 4.0 | Allowed, but redistributed derived data must stay CC BY-SA | Deferred; to be decided in Stage 3 |
| Correlates of War NMC v7 | Military and industrial capacity (Stage 3/5) | No license found on the dataset page | **Unclear** | **Not used** until permission or a license is found |
| CShapes 2.0 | — | CC BY-NC-SA 4.0 | **Not allowed** | **Rejected** |
| historical-basemaps | — | GPL-3.0 | Allowed, but copyleft | **Rejected** (copyleft, and errors for 1936) |

Facts as such are generally not copyrightable, and values we type in ourselves are cited. **This is not legal advice.** Before a commercial release, the source list should be reviewed by someone qualified.

---

## 4. Stages

| Stage | Content |
|---|---|
| **1** | Scaffold + CI, content schemas and validation, OHM map pipeline, polity roster with sourced facts, Chinese factions (after a research memo you review), i18n, interactive SVG map, country selection screen, credits screen. **No time progression.** |
| 2 | Engine tick, dates, pause and speeds, Web Worker, IndexedDB saves, first monthly system |
| 3 | Politics, economy, population, propaganda/public opinion (modifiers introduced) |
| 4 | AI goals and diplomacy |
| 5 | Military, wars, territorial change; finer game regions |
| 6 | Historical events and alternative branches, depth, polish |

---

## 5. Design hooks for the future systems (D5)

These hooks shape Stage 1 data only where noted. Everything else is for later stages.

- **Government change.** Stage 3 adds a `government` sub-state with a ruling group and support for each political group, plus a stability value (gameplay). Elections, coups and revolutions are *transitions* of that sub-state, triggered by systems or events. Stage 1 already keeps the historical description separate from the regime category, which allows this.
- **Propaganda, censorship and public opinion.** Stage 3 models opinion per polity, with media control and propaganda as levers. Each has costs: lower trust, unrest and brain drain. They are all expressed as modifiers.
- **Decolonisation.** Dependencies are polities from Stage 1 onwards (§2.1). Stage 3/4 adds autonomy, unrest and independence-movement strength. Independence changes `legalStatus` and `overlords` and transfers region ownership.
- **Events that influence rather than force.** An event's effects can include *AI weight modifiers* and *pressures*, as well as direct changes. A historical event raises the likelihood of the historical choice; it doesn't hard-code it. Each event is tagged `historical` (with date and sources) or `alternative`.
- **Goals and reactions.** Stage 4 AI is utility-based over the same commands as the player. Each polity has goals in data (e.g. "regain territory X", "secure a guarantor"), weighted by personality. AI also reacts to threat and opportunity scores computed from other polities' behaviour.

---

## 6. Risks (updated)

1. **Research effort and accuracy.** Mitigated by the confidence model, "unknown" over guessing, and review reports. This is the largest risk.
2. **OHM is crowd-sourced.** Mitigated by location checkpoints, curation rules with sources, a pinned snapshot and visual review.
3. **China 1936.** Faction territories are approximate and research-gated (a memo before any drawing).
4. **Legal-status edge cases**, e.g. Iceland, Bhutan, French Algeria and Danzig. Defaults are listed in the Stage 1 plan for approval.
5. **SVG performance** once there are thousands of regions (Stage 5). Mitigated by keeping the renderer swappable.
6. Determinism, save compatibility and AI difficulty, as in revision 1.
7. **Sensitive symbols.** Flags are not shown in Stage 1 (colour swatches only), which postpones the Nazi-symbol legal question.
