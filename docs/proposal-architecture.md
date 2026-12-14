# WORLD AT WAR – 1936: Architecture & Data Proposal

Status: **proposal, awaiting approval**. Nothing has been built yet.
Date: 2026-12-14

---

## 0. Current state of the repository

The repository contains only a one-line `README.md` (`# ww2-spel`) and an initial commit.
There is no code, no tooling and no data, so there are no constraints from existing work.
Node 22 and npm 10 are available in the dev environment.

---

## 1. Technical architecture

### 1.1 Guiding principles

1. **The engine knows nothing about React.** The simulation is a pure TypeScript library. It takes a state and commands and returns the next state. It can run in a Web Worker, in a Node test, or in a headless "AI-only" benchmark.
2. **Historical data is content, not code.** Scenario data lives in versioned JSON/TopoJSON files, validated against schemas. Each fact carries a source and a confidence level.
3. **Deterministic by construction.** The engine has a seeded PRNG, fixed system order, sorted iteration and no wall-clock or `Math.random`. The same seed plus the same commands gives the same game.
4. **Everything changes through commands and modifiers.** The player, the AI and events all act by issuing commands. Lasting effects are modifiers with a source and a duration. New systems add new commands and modifiers; existing ones don't need rewriting.

### 1.2 Layers and folders

```
/
├─ data/                         ← historical CONTENT (no logic)
│  ├─ sources.json               ← bibliography; every fact references an id here
│  ├─ scenarios/1936-01-01/
│  │  ├─ scenario.json           ← start date, playable list, global settings
│  │  ├─ countries/GER.json …    ← one file per polity (politics, economy, sources)
│  │  ├─ relations.json          ← alliances, guarantees, wars in progress on that date
│  │  └─ map/
│  │     ├─ regions.topojson     ← generated geometry (do not hand-edit)
│  │     └─ regions.json         ← region → owner/controller/claims/terrain/resources
│  └─ events/                    ← historical & alternative events (data-driven)
│
├─ tools/                        ← offline Node scripts (never shipped to browser)
│  └─ map-pipeline/              ← CShapes + overlays → clip → simplify → TopoJSON
│
├─ src/
│  ├─ engine/                    ← PURE TS. No DOM, no React, no IndexedDB.
│  │  ├─ core/                   ← GameState types, tick loop, PRNG, command bus, modifiers
│  │  ├─ systems/                ← time, economy, politics, population, diplomacy, military…
│  │  ├─ ai/                     ← AI decision-makers (emit commands like the player)
│  │  ├─ events/                 ← trigger evaluation & effect application
│  │  └─ index.ts                ← public API: createGame, step, applyCommand, serialize
│  ├─ content/                   ← loaders + zod schemas: data/ → typed engine input
│  ├─ worker/                    ← Web Worker host for the engine + message protocol
│  ├─ persistence/               ← IndexedDB save/load, save-format versioning/migrations
│  ├─ store/                     ← Zustand: UI state + latest engine snapshot (read-only)
│  └─ ui/                        ← React: map, country select, panels, time controls
└─ tests/                        ← engine unit tests, determinism tests, data validation
```

The dependency direction is strict: `ui → store → worker → engine ← content`.
The engine never imports from `ui`, `store`, `persistence` or the browser.

### 1.3 Simulation engine

- **State.** A plain, serializable, normalized object: `countries: Record<CountryId, Country>`, `regions: Record<RegionId, Region>`, `relations`, `wars`, `modifiers`, `eventQueue`, `date`, `rngState`. It has no classes and no functions, so saving is just serialization.
- **Tick.** One tick is one in-game day. Systems run in a fixed order. Each system declares its cadence:
  - daily: time, movement and combat (later)
  - weekly: politics drift, AI planning
  - monthly: economy, population, research
- **Commands.** Commands look like `{type:'SetTaxRate', country:'GER', value:…}`. They are queued and applied at the start of the next tick. The player and the AI use exactly the same commands, so the AI can't do anything the player can't. A command log also allows replays and debugging, and in the future multiplayer.
- **Modifiers.** A modifier is `{target, stat, op, value, source, expires}`. Events, laws, ideologies, propaganda campaigns and wars all affect the world through modifiers. Stats are always computed as base plus modifiers, so the UI can show *why* a number is what it is.
- **Speed and pause.** These live in the worker host, not in the engine. The engine only knows `step(state, commands) → state`. The host calls it 0–N times per animation frame, depending on speed.
- **Web Worker.** At high speed the engine runs off the main thread. The worker posts a compact snapshot or diff to the UI at most about 10–20 times per second.
- **Determinism details.**
  - Use a seeded PRNG (e.g. xoshiro128**) stored in the state.
  - Iterate over sorted id arrays, never over object key order.
  - Avoid `Math.sin`/`Math.exp` in hot gameplay paths, or isolate them. Their results are not guaranteed to be bit-identical across browsers.
  - Round money and manpower to integers at system boundaries.
  - Determinism tests run 2 years headless twice and compare hashes.

### 1.4 UI and state management

- **Zustand** holds two things:
  - UI state: selected country, open panel, map mode, camera.
  - The latest read-only engine snapshot.
- React components never mutate game state. They dispatch commands to the worker.
- **Map rendering.** Use d3-geo for the projection and an SVG `<path>` per region. Pan and zoom transform a group.
  - Country colour comes from a lookup `region.owner → colour`.
  - When borders change, only the fill changes. The geometry never changes.
  - Shared borders come from TopoJSON arcs, so a border is drawn once.
- **Persistence.** Saves go to IndexedDB. Each save holds `{formatVersion, dataVersion, seed, date, state}`, compressed. It has a migration chain, so old saves load after updates. Autosave runs monthly in-game.

---

## 2. How the historical map and country data should work

### 2.1 Core concept: regions, owners and controllers

The map's atomic unit is a **region** with a stable id. A country is *not* a shape. A country is simply the set of regions it owns. Each region has:

- `owner`: the legal sovereign, e.g. the UK for Kenya
- `controller`: who holds it militarily, which differs during war or occupation
- `status`: core, colony, protectorate, mandate, leased territory, occupied
- `claims`: which countries claim it
- terrain, resources and population share (later stages)

Territorial change is therefore always "change `owner`/`controller` of region X". The map re-colours itself, and the economy and population follow because they are aggregated from regions. This is why it must be decided now, even though wars come in stage 5.

**Granularity is the biggest open decision (see Question 1).** The model stays the same whether a region is a whole country (about 170 regions) or a province (about 1,000–3,000). The pipeline just produces finer regions.

### 2.2 Map data pipeline (offline, in `tools/map-pipeline`)

1. **Base polygons for 1 Jan 1936** come from **CShapes 2.0**, filtered to polygons valid on 1936-01-01.
   - I already tested this. It yields 170 polygons: 69 independent states, 71 colonies, 17 protectorates and 13 mandates.
   - Each dependency carries its owner, e.g. Korea → Japan, Syria → France (mandate), Danzig (League mandate).
2. **Historical overlays** are small hand-made GeoJSON patches, each with a source citation. They fix what CShapes deliberately leaves out or gets wrong for our purpose. Examples found while testing:
   - **Manchukuo** is not in the dataset; Manchuria is shown as part of China. CShapes follows the Gleditsch–Ward state list, which does not recognise Manchukuo.
   - **Tannu Tuva** and the microstates (Andorra, Liechtenstein, Monaco, San Marino, Vatican City) are absent.
   - Leased or concession territories such as Hong Kong and Kwantung are not separate polygons.
   - Chinese internal factions are not represented, e.g. regional cliques, the Communist base area in Shaanxi, and the East Hebei autonomous regime set up in late 1935.
   - **Data errors exist even in good sources.** CShapes lists China's capital as Beijing for this period. The Nationalist government's capital in 1936 was Nanjing. Every capital and name therefore goes through our own reviewed data file, not the raw dataset.
3. **Clip and simplify:**
   - Clip to Natural Earth land/coastlines for a clean coastline.
   - Simplify with mapshaper so the file stays small (target < 1 MB gzipped).
   - Export TopoJSON with stable region ids.
4. **Validation script.** It checks for no overlaps and no gaps on land, and that every region has an owner. Every playable country must have at least one region and a capital inside its own territory.

The generated files are committed. The pipeline is re-runnable, and the overlays are reviewable diffs.

### 2.3 Country data format

Display names come from our data, not the dataset's ("Germany", not "Germany (Prussia)"). Each value states its **provenance**:

```jsonc
// data/scenarios/1936-01-01/countries/POL.json  (illustrative shape, values not yet researched)
{
  "id": "POL",
  "name": "Poland", "officialName": "Republic of Poland",
  "capitalRegion": "…",
  "government": {
    "type": "authoritarian_republic",          // game category (design value)
    "headOfState": { "value": "Ignacy Mościcki", "source": "wd:…", "confidence": "verified" }
  },
  "population": { "value": null, "unit": "persons", "source": "…", "confidence": "estimated" },
  "gdp":        { "value": null, "unit": "1990 GK$", "source": "maddison2023", "confidence": "estimated" },
  "stability":  { "value": 55, "confidence": "gameplay" }   // abstract game value, not a historical fact
}
```

Confidence levels:

- **verified**: directly from a cited source.
- **estimated**: derived or interpolated from sources, with a note on how.
- **gameplay**: an abstract design value such as stability, political control or propaganda reach. Never presented to the player as a historical fact.

The UI can show sources in a tooltip ("Population 1936: … — League of Nations Statistical Yearbook"). Gameplay values are labelled as game mechanics.

Events use the same idea. Each one is tagged `historical` (with its date and source) or `alternative` (plausible, not something that happened).

---

## 3. Candidate datasets and licenses

**Verified** means I read the license file myself in this session. **Unverified** means it comes from memory, or I couldn't reach the site from here. Those must be checked before use.

| Dataset | Use | License | Verified? | Notes |
|---|---|---|---|---|
| **CShapes 2.0** (Weidmann, Schvitz, Girardin; ETH Zürich) | 1936 borders, colonies with owner, capitals | R package on CRAN: **GPL ≥ 2** (verified). The dataset page at icr.ethz.ch may state a separate data license; I believe it is CC BY-NC-SA 4.0. | Partly. The ETH site is blocked in this environment. | Best fit found. It has dated polygons, so the exact 1936-01-01 snapshot is possible. If the data license is NC, the game cannot be sold with it. |
| **historical-basemaps** (A. Ourednik) | Alternative or cross-check borders | **GPL-3.0** (verified) | Yes | No 1936 file, only 1930 and 1938. The 1938 file has clear errors for our use: no "China" polity (only "Chinese warlords"), Cambodia shown as Japanese, "Israel" in 1938, Iraq as a British mandate (independent since 1932), Iceland missing. Useful only as a secondary reference. |
| **Natural Earth** | Coastlines, land, lakes, rivers, terrain; possibly modern admin-1 as province skeleton | **Public domain** | Unverified (widely known) | Modern data. Only physical features are safe to use as-is. |
| **Maddison Project Database 2023** | GDP and GDP per capita, population (1936) | CC BY 4.0 | Unverified | Coverage is good for major states and thin or interpolated for many small ones. |
| **Correlates of War – National Material Capabilities v6** | Military spending, personnel, iron & steel, energy use, total and urban population per state-year | "Free to use with citation". It has no formal open license. | Unverified | Covers 1936 for all COW system members. Very useful for military and industrial starting values. |
| **V-Dem** | Regime type and democracy indices for 1936 | CC BY-SA 4.0 | Unverified | Helps set government type, but share-alike applies if we redistribute the data. |
| **Wikidata** | Heads of state and government, official names, capitals, dates | CC0 | Unverified (well-established) | Good for verifiable facts with references, but each fact still needs a human check. |
| **Wikimedia Commons flags** | Historical flags | Mostly public domain, but **per file** | Per file | Each file's license must be recorded. |
| **League of Nations Statistical Yearbook 1936/37** | Population, trade, production | Original publication; likely public domain in many jurisdictions | Unverified | Primary source for citations. It is a reference to type values from, not a machine-readable dataset. |
| **US Bureau of Mines, *Minerals Yearbook* (1936/37)** | Oil, coal, steel, rubber, ore production by country | US government work, public domain | Fairly certain | Good primary source for resources. |
| **Mitchell, *International Historical Statistics*** | Reference only | Copyrighted | n/a | Can be cited, but tables cannot be copied into the game. |

**Licensing consequence (see Question 3).** If we use GPL data inside the shipped game, the safe assumption is that the game must be GPL. If any data is NC, the game cannot be sold. For a free, open-source hobby project, all of the above are fine. If you might sell it someday, we need to choose sources now.

---

## 4. Proposed MVP and development sequence

The MVP is your **stages 1 + 2**, done properly. It is a world you can look at and select from, with time running.

### MVP (stages 1–2)

1. Project scaffold: Vite + React + TS, Vitest, ESLint, folder structure above.
2. Map pipeline: CShapes 1936 snapshot + first overlays (Manchukuo, Tannu Tuva, microstates as clickable points), with validation.
3. Interactive SVG map:
   - pan and zoom
   - hover and click on a country
   - political map mode, where colonies are shaded in their owner's colour
4. Country data for the ~70 independent states plus the agreed extra polities.
   - Minimal verified fields only: name, capital, head of state, head of government, government type, population, GDP (Maddison).
   - Each field has a source.
   - Missing data is shown as "unknown", never invented.
5. Country selection screen:
   - list grouped by continent, with search
   - a short sourced summary per country
   - "Play as …"
6. Engine core:
   - state, daily tick, seeded PRNG
   - pause and 5 speeds
   - one trivial monthly system (e.g. GDP and population growth from a rate), to prove the loop
7. Save and load to IndexedDB, with a format version.
8. Tests:
   - determinism (same seed → same hash after N days)
   - data validation (every file matches its schema, every source id exists)

### Later stages

| Stage | Main content | Notes |
|---|---|---|
| 3 | Politics, economy, population, propaganda | Introduces modifiers. Ideology support, stability, political control, propaganda campaigns with societal costs. Budget, industry, resources, trade. |
| 4 | AI and diplomacy | AI uses the same commands. Relations, alliances, guarantees, influence, war declarations (no fighting yet). |
| 5 | Military, war, territory | Requires the region granularity decided earlier. Units at a deliberately abstract level, front lines or region-based combat, peace deals transferring regions. |
| 6 | Historical events, depth, polish | Event content (e.g. Rhineland, Spanish Civil War), alternative branches, balancing, tutorials. |

Each stage ends with a playable build and tests. I'd start stage 1 only after you approve this document and answer the questions below.

---

## 5. Technical risks and difficult parts

1. **Historical data effort and accuracy (the largest risk).** Getting sourced 1936 values for ~70 states is slow research. Many small states have only estimates. Mitigations:
   - the provenance/confidence model
   - "unknown" instead of invented values
   - researching countries in priority order, starting with the major powers
2. **China in 1936.** There was a nominal central government and semi-independent regional cliques, the Communist base area, Japanese-sponsored regimes, plus Manchukuo and Tannu Tuva. How many of these are separate playable polities is a design and accuracy decision.
3. **Map granularity versus performance.**
   - About 170 SVG paths is trivial.
   - 2,000+ provinces in SVG becomes sluggish when panning and zooming. That would need canvas/WebGL rendering later.
   - The region model is designed so the renderer can be swapped without touching the engine.
4. **No open dataset of 1936 provinces.** Options:
   - Clip modern admin-1 regions (Natural Earth) to 1936 borders. This is cheap but anachronistic internally, so they would be labelled as game units.
   - Hand-draw historical subdivisions. This is accurate but a very large job.
   - Use procedural regions.
5. **Determinism.**
   - Floating-point and iteration-order pitfalls.
   - Worker timing must not influence results.
   - Tests catch regressions.
6. **AI.** Grand strategy AI is famously hard. It is planned as a utility-scoring AI over the same commands, tunable per country personality. It will need several iterations.
7. **Save compatibility.** Content and engine changes break old saves. The fix is a format version, a data version and a migration chain from day 1.
8. **Sensitive history.** Regimes, persecution, genocide and propaganda need an abstract, non-glorifying treatment. Your requirement that propaganda and control work via abstract mechanics and societal consequences fits this. Nazi symbols are legally restricted in some countries (notably Germany), which affects flags.
9. **Licensing** (section 3): GPL and possible NC terms on the best border dataset.
10. **Scope creep and genre similarity.** The project is inspired by a well-known game. Mechanics, names and UI should be our own designs, not copies of that game's specific systems or terminology.

---

## 6. Open questions

See the chat message accompanying this document.
