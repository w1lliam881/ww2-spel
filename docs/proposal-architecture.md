# WORLD AT WAR – 1936: Architecture & Data Design

Status: **Revision 4 (2026-12-14), awaiting owner approval.** Revision 3 (approved) added the multi-axis status model and the development workflow. Revision 4 adds the long-term simulation requirements: a historical baseline with an open simulation, a living society, empires and forms of control, and causality and determinism. It also re-verifies four contested statuses and adds publication rules. Changes are in D9–D16, §2.1, §4, §5 and §6.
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
| D5 | **Future systems** to design for (not built in Stage 1): <ul><li>governments changing through elections, revolutions, coups and instability</li><li>propaganda, censorship, media control and public opinion</li><li>colonial independence and decolonisation</li><li>countries with their own goals that react to each other</li></ul> *Revision 4 removed "historical events that influence AI decisions" (superseded by D9).* |
| D6 | Every value is one of **verified**, **estimated**, **gameplay** or **unknown**, and the UI shows which. |
| D7 | **Status model.** The model distinguishes four kinds of thing: geographic entities (regions), sovereign entities, dependencies and playable entities. Political entities whose sovereignty or recognition was disputed may still be playable. (Revision 3.) |
| D8 | **Workflow.** <ul><li>One task at a time, each checked by an independent reviewer (correctness, architecture, code quality, edge cases, test coverage).</li><li>All tests run after every task; findings are fixed before moving on; one commit per reviewed task.</li><li>No skipped or weakened tests.</li><li>No merge, pull request, deploy or release without the owner's approval.</li><li>The map and data pipeline must be reproducible: pinned inputs with checksums and byte-identical rebuilds.</li></ul> |
| D9 | **Historical baseline, open simulation.** <ul><li>Content describes the world as it was on 1 Jan 1936, and only that day: countries, borders, colonies, governments, leaders, ideologies, economies, populations, military capabilities, alliances, ongoing conflicts and political movements.</li><li>Once the game starts, nothing is scripted. There are no date-triggered events, no predetermined timeline and no "historical path" the engine steers towards.</li><li>History enters the simulation only as **initial conditions**: state, claims, grievances, movements, alliances, doctrines and goals. Real 1936–45 outcomes can happen only if the systems produce them.</li></ul> |
| D10 | **Emergent, explainable events.** <ul><li>Every simulated event comes from the current state through explicit factors: unrest from grievances, a coup from a disloyal army, a war from an AI decision.</li><li>Each event stores the factors that caused it, so the UI can answer "why did this happen?".</li><li>Consequences are lasting state changes (memory, grievances, radicalisation, legitimacy), not one-off number changes.</li><li>Events are never purely random. Randomness only decides *when* and *whether* something with a computed likelihood happens.</li></ul> |
| D11 | **Living society.** <ul><li>Every territory has a population split into groups: identity (nationality or ethnicity, religion) × social class.</li><li>**Movements** are first-class actors: nationalist, separatist, anti-colonial, labour, ideological, religious. Each has goals, regional support, organisation and radicalism.</li><li>Governments have power blocs (army, party, monarchy, bureaucracy, business, labour, clergy, landowners), legitimacy and state capacity.</li><li>Protests, strikes, riots, rebellions, coups, revolutions, repression and reform are transitions in this model (§5.3).</li></ul> |
| D12 | **Empires and forms of control.** <ul><li>Every hierarchy between polities is one general **control relation** with a *form*: annexed/integral, direct-rule colony, indirect-rule colony, protectorate, protected state, puppet, dominion, mandate, condominium, leased territory or sphere of influence.</li><li>Each form is a parameter set: autonomy, foreign-policy control, military access, economic extraction, administrative and garrison cost, legitimacy effect and international reaction.</li><li>Colonising, annexing, establishing protectorates, puppets or dominions, granting autonomy or independence, and colonial resistance are all changes to these relations, with costs and consequences (§5.4).</li></ul> |
| D13 | **Interest-driven AI.** AI polities pursue national interests computed from their situation (security, economy, ideology, regime survival, prestige, claims) and from data-defined, sourced goals. They issue the same commands as the player and react to threats and opportunities. The world keeps developing without the player. |
| D14 | **Determinism.** <ul><li>The same seed + scenario + command log ⇒ the same state hash, on any machine.</li><li>Randomness comes from counter-based streams keyed by (seed, system, tick, entity), so adding or reordering a system never changes another system's random draws.</li><li>A replay test enforces this from Stage 2 onwards.</li></ul> |
| D15 | **Facts vs simulated outcomes.** <ul><li>Content (`Fact<T>` with sources) is the historical baseline and is never changed by play.</li><li>`GameState` is the simulation. It never contains `Fact` metadata.</li><li>The UI shows baseline values as "1 January 1936 (historical)". Anything after the start date is a simulated outcome and is never labelled as history.</li><li>The simulated chronicle and the static historical notes are separate.</li></ul> |
| D16 | **Publication.** <ul><li>`main` is protected: no direct pushes, CI must pass. This is set by the owner in GitHub settings; the session's GitHub proxy cannot change it.</li><li>No pushes of new commits to the public work branch, no pull request, merge, deploy or release without the owner's explicit approval. Work continues locally, committed per reviewed task.</li></ul> |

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

#### Contested cases, re-verified 2026-12-14 (revision 4)

**Evidence.**
- English Wikipedia: "Kingdom of Iceland", "Danish–Icelandic Act of Union", "Treaty of Punakha", "History of Bhutan", "Tibet (1912–1951)", "Mongolian People's Republic" and "Thubten Kunphela".
- The treaty texts those pages quote.

These are **one source family**, so every row is `estimated` until Task 8 adds an independent second source.

| | Geographic entity (region) | Sovereignty (legal / de facto) | Dependency? (`overlord`) | Other relationships | Playable |
|---|---|---|---|---|---|
| **Iceland** | The island of Iceland | `sovereign_state` / independent. The Act of Union "recognized Iceland as a fully independent and sovereign state" | **No** | `personal_union` with Denmark (shared king, Christian X). `external_relations_conducted_by` Denmark: Iceland "asked Denmark to represent on its behalf foreign affairs and defense interests, while maintaining full control of them". Declared neutrality. The union could be revised from 1940. | Yes |
| **Bhutan** | Bhutan | `protected_state` / internally independent. The sources do not name the category; "protected state" is **our classification** of the treaty terms and carries a note | **No.** Britain neither claimed sovereignty nor administered it | `external_relations_guided_by` Britain. Treaty of Punakha (1910), Art. VIII: Britain "undertakes to exercise no interference in the internal administration of Bhutan"; Bhutan "agrees to be guided by the advice of the British Government in regard to its external relations". Ruler in 1936: Jigme Wangchuck (reigned 1926–1952). | Yes |
| **Tibet** | Central and western Tibet under the Lhasa government. **Eastern Kham** (east of the Drichu/Yangtze) was under Chinese warlord control (Liu Wenhui), so the eastern boundary is `approximate` and part of the CP-B China memo | `unrecognised_state` / independent: "de facto independent" since 1912; "almost no country formally recognized" its independence. A January 1913 Tibet–Mongolia treaty proclaimed "mutual recognition"; it is not counted as third-state recognition | **No.** China's claim is a claim, not control | `sovereignty_claimed_by` China. China rejected the Simla Convention (1914). In 1936 the 13th Dalai Lama had died (December 1933) and a regent governed (Reting, 1934–1941). | Yes |
| **Mongolia** | Outer Mongolia | `unrecognised_state` / independent in practice, as a Soviet satellite. **Task 8 result:** on 1 Jan 1936 it was recognised only by Tuva (1926 treaty of friendship and mutual recognition, per WorldStatesmen), which is not counted as third-state recognition. China recognised its independence on 5 Jan 1946 (WorldStatesmen); Wikipedia says it was "still internationally recognized as part of China" in Feb 1945. No other recognising state was found. The 1924 Sino-Soviet agreement could still not be checked | **No.** A client is not an overlord | `client_of` the USSR; `sovereignty_claimed_by` China. The 1934 verbal mutual-aid agreement was "followed by a formal agreement in 1936". That agreement came **after** 1 Jan 1936, so it is **not** part of the initial state. | Yes |
| Manchukuo (for comparison) | Manchuria and Rehe | `partially_recognised_state` / dependent in practice | **No** | `client_of` Japan; `sovereignty_claimed_by` China | Yes |

**Rules these cases illustrate:**
- A region is never a political actor.
- Sovereignty is a *recorded fact* on two axes, legal and de facto.
- "Dependency" is derived only from an `overlord` relationship.
- Playability is a separate, written gameplay decision. Disputed recognition never blocks it.

Facts that could not be confirmed are left out rather than guessed. Examples: who led the MPR government on 1 Jan 1936, and Iceland's 1936 prime minister. Task 8 researches them.

Only `overlord` relationships drive the "coloured as owner's empire" display and the dependency logic in Stage 1. A client state like Manchukuo keeps its own colour.

From Stage 4, the historical relationships seed the general **control relations** of D12 (§5.4) through a documented mapping table. The facts stay unchanged as the baseline. Independence of an existing dependency means changing its control relation; nothing is created from scratch. A *new* state, e.g. from a separatist movement in a region with no polity of its own, comes from **potential polities** defined in content (§5.3).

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

## 4. Stages (revision 4)

| Stage | Content | New requirements it carries |
|---|---|---|
| **1** | Scaffold and CI, content schemas and validation, OHM map pipeline, polity roster with sourced facts, Chinese factions (after a research memo you review), i18n, interactive SVG map, country selection screen, credits screen. **No time progression.** *Unchanged in scope; see "Stage 1 adjustments" below.* | D15: the UI labels everything as the 1 Jan 1936 baseline |
| 2 | Simulation core: day ticks, pause and speeds, Web Worker, **seeded random streams, command log, replay and state-hash test**, IndexedDB saves with a migration chain, **event-and-cause log**, first monthly system. **Entry checkpoint: GameState v1 is reviewed against D9–D15 before the first save format is frozen.** | D9, D10 (infrastructure), D14 |
| 3 | **3a: Territories.** Finer game regions (the 1,000–2,000 of D1), moved up from Stage 5, because populations, movements and colonies need sub-country territory. Each territory gets a baseline population split into groups (estimated, with method notes). **3b: Society and politics.** Population groups, movements, power blocs, legitimacy and state capacity; emergent protests, strikes, unrest, repression and reform; elections, coups and revolutions; economy per territory; propaganda, censorship and public opinion. | D11, D10 |
| 4 | Diplomacy, **control relations and empire** (protectorates, puppets, dominions, autonomy, independence, influence, trade routes and strategic locations, colonial infrastructure), and interest-driven AI. | D12, D13 |
| 5 | Military and war: occupation (`controller` ≠ `owner`), annexation and peace terms, colonial uprisings becoming insurgencies, independence wars. | D11, D12 (by force) |
| 6 | Depth, balancing, **simulation sanity harness** (§6), polish. *No scripted historical events (D9).* | D9 |

### Stage 1 adjustments (no new tasks, no change to the Task 4–13 order)

1. **Global Constraints:**
   - no scripted or date-triggered history anywhere (D9);
   - facts vs simulated outcomes (D15);
   - the no-push rule (D16).
2. **Task 6 status table:** re-verified rows for Iceland, Bhutan, Tibet and Mongolia (§2.1).
3. **Task 7 (CP-B memo):** also covers Tibet's eastern boundary (Kham/Xikang) and Qinghai.
4. **Task 12:** the info panel is headed "1 January 1936 (historical)" and shows confidence badges, so baseline facts can never be mistaken for simulation output later.
5. **Task 13:**
   - the review checks D9 and D15;
   - "commit and push" becomes "commit; push only with owner approval".

**Already supported, no change needed:**
- the region/polity split (territories and occupation);
- dependencies as their own polities (colonies with their own populations and economies);
- `Fact<T>` and confidence (facts vs estimates vs gameplay);
- engine purity and the ban on `Math.random`/`Date` (determinism);
- the command and modifier design (player and AI use the same commands).

---

## 5. Simulation design for the long-term requirements (revision 4)

Not built in Stage 1. This section fixes the architecture so that Stages 2–6 extend it without rewrites.

### 5.1 Baseline vs simulation (D9, D15)

- `data/scenarios/1936-01-01/` is the **baseline**. Later stages add entity folders next to `polities/`: `movements/`, `leaders/`, `treaties/`, `conflicts/`, `potentialPolities/`, `territories/`. Every value is a `Fact<T>` or a labelled gameplay value.
- `createInitialState` turns the baseline into `GameState`. After that, the engine never reads facts and never writes content.
- **No historical trigger mechanism exists.** No event, AI goal or system may test the calendar date against a historical date. This is enforced from Stage 2 by a guardrail test that bans date-literal conditions in event and AI definitions.
- Historical *tendencies* are expressed as baseline state:
  - sourced territorial claims (e.g. a government's stated claim);
  - grievances;
  - movement strength;
  - alliances in force on 1 Jan 1936;
  - doctrine and goals.

### 5.2 Causality and events (D10)

- An **event** is a state transition proposed by a system when a computed likelihood fires. Likelihood = base × Π(factors). Each factor is `{id, value, source}` and points to the state that produced it.
- The event log stores `{tick, type, subjects, factors, effects}`. The UI's "Why?" view reads it directly.
- **Effects are lasting:** grievance memory with decay, radicalisation, legitimacy, bloc loyalty and international reputation. This is how today's repression becomes the cause of next decade's revolt.
- Event *definitions* are data: conditions, factor formulas and effects, all gameplay-labelled. The engine evaluates them. Writing flavour text never requires engine changes.

### 5.3 Society, movements and politics (D11)

- **Territory:**
  - population groups `{identity, religion, class, size, livingStandard, grievance, ideologySupport, loyalty}`;
  - economy (resources, industry, infrastructure);
  - control (garrison, administration).
- **Movement:** `{type, goals (independence | autonomy | regime change | reform | unification), support per territory, organisation, radicalism, leadership, foreignBacking}`. Baseline movements are sourced where possible (e.g. existence and leaders). Their numeric strength is `estimated` or `gameplay` and labelled as such.
- **Government:** regime institutions, power blocs `{power, satisfaction}`, leader, legitimacy, state capacity, and policies (repression, reform, concessions, censorship, propaganda).
- **Escalation ladder:**

  grievance → protests/strikes → riots → insurgency/rebellion → revolution or civil war, or independence

  Each rung is a transition with factors. Government responses change the next rung's factors:
  - repression lowers short-term risk but raises grievance and radicalism;
  - reform costs bloc satisfaction.
- **Coups** come from bloc dissatisfaction × army autonomy × weak legitimacy. **Elections** happen only where institutions provide them.
- **Potential polities:** content-defined states that do not exist on 1 Jan 1936 but could emerge, each with its core territories and identity group. Their definitions are gameplay-labelled and never presented as history. New polities can be added to `GameState` at runtime; ids stay sorted.

### 5.4 Empires and control relations (D12)

- `ControlRelation {subject, holder, form, autonomy, foreignPolicy, militaryAccess, extraction, tradePreference, since}`. One subject can have one primary holder, plus shared holders for a condominium.
- **Forms are data.** Each form has parameter defaults, costs (administration, garrison), effects (legitimacy, grievance, international reaction) and allowed transitions. Examples:
  - colony → self-governing colony → dominion → independent;
  - protectorate → annexed;
  - puppet → independent by revolt.
- **Baseline mapping** (gameplay table, documented) from the historical facts:
  - `colony` → direct- or indirect-rule colony;
  - `protectorate` / `protected_state` → protectorate or protected state;
  - `mandate` → mandate;
  - `client_of` → puppet or sphere of influence.
- **Expansion routes:** settlement or administration of undefined zones; diplomatic pressure → protectorate or puppet; purchase or lease; war → annexation or puppet; economic influence → sphere.
  - *Honest note:* in 1936 almost no unclaimed land remained. "Colonisation" mostly means extending control over undefined zones, weak states and spheres of influence. The game should not invent empty land.
- **Strategic value:** territories carry resources. A **strategic location** tag (straits, canals, naval bases) is a sourced geographic fact; its game value is gameplay. Trade routes come later as a sea-lane graph.
- **Resistance:** colonial populations use the same society model. Anti-colonial movements, uprisings and independence are §5.3 transitions acting on the control relation.

### 5.5 AI (D13)

- Interests are computed each AI cycle:
  - security (threat scores);
  - economy (resources, trade);
  - ideology;
  - regime survival (bloc satisfaction);
  - prestige;
  - claims.
- Interests are weighted by leader and regime **personality** (gameplay) and by baseline goals (sourced where historical, e.g. a declared territorial claim).
- AI chooses commands by utility. It plans on monthly and weekly cadences. It is deterministic through its own random stream.
- There is no historical script. The AI does what its interests and situation suggest.

### 5.6 Determinism (D14)

- `GameState` gains `seed` and a tick counter in Stage 2.
- `rand(seed, systemId, tick, entityId, k)` is a counter-based hash, so there is no shared mutable random generator.
- Systems run in a fixed order and iterate sorted ids.
- Floating point: only deterministic operations; integer or fixed-point where accumulation matters (populations, money).
- Tests:
  - replay of (scenario, seed, commands) ⇒ identical state hash;
  - a cross-run hash check in CI.

### 5.7 Requirement coverage

| Owner requirement | Supported now | Change made |
|---|---|---|
| Accurate 1936 baseline | Polities, borders, status axes, `Fact<T>` | Baseline expands by entity folders, one per stage (§5.1) |
| Open-ended, no forced events | (D5 previously allowed historical-event nudges) | D9 removes historical triggers; guardrail from Stage 2 |
| Protests, rebellions, coups, nationalism, repression and reform with causes | Hooks only | D10, D11; §5.2–5.3; Stage 3b |
| Empires and forms of control | Dependencies as polities; `overlord` relationships | D12 control relations; Stage 4 |
| Colonies with their own populations, economies and stability | Colonies are polities | Territories (Stage 3a) carry population and economy |
| AI with its own interests | Utility AI planned | D13, §5.5 |
| World develops without the player | Same commands for player and AI | Unchanged; AI runs for every polity |
| Facts separate from outcomes | `Fact<T>`, gameplay labels | D15 extends this to state, UI and logs |
| Same seed + actions ⇒ same result | Engine purity guardrails | D14, replay test from Stage 2 |
| No major rewrites later | Region/polity split, command and modifier design | Finer regions moved to Stage 3a; GameState v1 reviewed before saves freeze |

---

## 6. Risks (updated)

1. **Research effort and accuracy.** Mitigated by the confidence model, "unknown" over guessing, and review reports. This is the largest risk.
2. **OHM is crowd-sourced.** Mitigated by location checkpoints, curation rules with sources, a pinned snapshot and visual review.
3. **China 1936.** Faction territories are approximate and research-gated (a memo before any drawing).
4. **Legal-status edge cases**, e.g. Iceland, Bhutan, French Algeria and Danzig. Defaults are listed in the Stage 1 plan for approval.
5. **SVG performance** once there are thousands of regions (now Stage 3a). Mitigated by keeping the renderer swappable.
6. Determinism, save compatibility and AI difficulty, as in revision 1.
7. **Sensitive symbols.** Flags are not shown in Stage 1 (colour swatches only), which postpones the Nazi-symbol legal question.
8. **Emergent dynamics can go absurd** (e.g. every state collapsing by 1938, or nothing ever happening). Mitigation: a **simulation sanity harness** that runs many seeds for 10 game years headless and reports plausibility metrics (wars, regime changes, unrest levels). It calibrates systems. It does not steer them towards real history.
9. **Baseline data effort grows a lot** (movements, leaders, alliances, conflicts, militaries). Mitigation: each data category ships with the stage that uses it, with the same source and confidence rules. Strengths and sizes that history does not record are `estimated` or `gameplay`, never presented as fact. Every dataset's license is verified before use (D3).
10. **Simulation performance** (population groups × territories × daily ticks). Mitigation: society and AI systems run on weekly or monthly cadences in the worker; budgets are measured in Stage 3.
