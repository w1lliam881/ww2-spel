# Stage 1 acceptance package (CP-C)

## Sammanfattning på svenska (för ägaren)

Steg 1 är byggt: världskartan för 1 januari 1936 visas, du kan klicka på ett land eller söka efter det, läsa fakta om det och välja att spela som det. Alla automatiska kontroller går igenom på den här datorn, även ett nytt test som öppnar spelet i en riktig webbläsare och klickar sig fram (Polen, Kenya, Danzig, "Spela som Polen"). Av 21 godkännandepunkter är 19 uppfyllda och 2 väntar, ingen har misslyckats. De två som väntar är: att samma kontroller också körs på GitHub (kräver att du godkänner en push), och din egen granskning (CP-C, det här dokumentet). Du godkände de kinesiska fraktionerna (CP-B): tolv nya spelbara länder är nu ritade med ungefärliga gränser, och Tibet är omritat ungefär som dagens tibetanska autonoma region. Sex av de nya gränserna är handritade utan källa och listas i `docs/research/owner-review-stage1.md`. Den neutrala zonen mellan Kuwait och Saudiarabien är bara till hälften ritad. Innan något får publiceras måste licensen för 76 kartlinjer från OpenHistoricalMap kontrolleras, IGN-krediten få sitt datum och Maddison-källorna per land listas; det hindrar inte Steg 1 men hindrar en release. Skärmbilderna av kartan ligger i `docs/reports/stage1-map-*.png`.

## Tally

| Result | Count |
|---|---|
| PASS | 19 |
| FAIL | 0 |
| PENDING | 2 (criterion 7: CI run; criterion 8: owner review) |

Gate run for this package (2026-12-17, local): `npm run lint && npm run typecheck && npx vitest run && npm run check:licenses && npm run validate:data && npm run build && npm run e2e`, all green.

- Vitest: 55 files, 842 tests passed (after Task 7 Steps 3–6, 2026-12-23).
- Playwright (`tests/e2e/smoke.spec.ts`): 6 tests passed against `vite preview`.
- `check:licenses`: all production dependency licenses on the allow-list (dev dependencies outside it are reported, not blocked).
- `validate:data`: 0 errors, 4 warnings (the four unverified OHM license groups, see the release gate below).
- Build: OK.

Local note: the pinned Playwright 1.66.0 expects Chromium revision 1259; this sandbox only has revision 1243 at `/opt/pw-browsers/chromium`. `playwright.config.ts` and `tools/data/screenshots.ts` use `PW_CHROMIUM_PATH` when it is set and the file exists, otherwise Playwright's own browser. CI installs that browser with `npx playwright install --with-deps chromium`.

## Criteria

### 1. Map

| # | Criterion | Result | Evidence |
|---|---|---|---|
| 1a | Every polity of 1 Jan 1936 in the roster is drawn and clickable, microstates via markers | PASS | e2e `every polity is on the map: it owns a drawn region or has a marker` (all 221 polities in the built bundle are covered by a rendered `path[data-region]` or a `circle[data-polity]`); e2e `clicking Danzig's marker selects Danzig`; e2e `clicking Kenya on the map …`; unit `tests/ui/map/markers.test.ts` (4 tests), `tests/ui/map/WorldMap.test.tsx` `calls onSelect with the owner when a region is clicked …`. 234 regions are drawn. |
| 1b | No overlaps > 1 km²; no unresolved gaps > 1,000 km² | PASS | `tests/data/map-output.test.ts` `has no overlaps above 1 km²` and `has no unresolved gaps above 1,000 km²`. `data/scenarios/1936-01-01/map/validation-report.json`: 2 overlaps (R_GER/R_NLD 0.91 km², R_NBO/R_PHI 0.65 km²); 1,227 gaps, of which 745 auto-resolved, 10 resolved by rule, **472 unresolved**. The largest unresolved gap is **393.2 km²** (near 73.52 E, 53.07 S, the Heard Island area), then 275.3 km² (37.74 E, 46.89 S) and 133.6 km²; all 472 together are about 2,658 km². All are small islands. |
| 1c | All location checkpoints pass | PASS | `tests/data/map-checkpoints.test.ts`: 89 checkpoint rows in `data/scenarios/1936-01-01/map/checkpoints.json`, one test each, all pass. Two plan rows (Sønderborg, Zara) are withheld under ruling R30 and replaced by sourced on-land rows (Dybbøl, Krešimir Ćosić Hall); the test `every plan row is in checkpoints.json unaltered, or withheld and named in the owner review` checks they are named in `docs/research/owner-review-stage1.md`. The replacement rows are weaker evidence than the plan rows (disclosed there). |
| 1d | Approximate boundaries are labelled | PASS | 29 of 234 regions have `boundaryBasis: approximate` (0 constructed). The tooltip adds the label: `tests/ui/map/WorldMap.test.tsx` `shows the polity, its legal status and overlord in the tooltip, and labels an approximate boundary`; `labels a constructed region as a game region and a historical one not at all`. |

### 2. Polities

| # | Criterion | Result | Evidence |
|---|---|---|---|
| 2a | Every sovereign entity (no `overlord` relationship) is playable, incl. Manchukuo, Tannu Tuva, Mongolia, Tibet, Bhutan, Iceland, plus the CP-B-approved Chinese factions | PASS | Checked against the built bundle: 221 polities, 93 without an `overlord` relationship, 91 playable. All six named polities are playable (MAN, TUV `partially_recognised_state`; MNG, TIB `unrecognised_state`; BHU `protected_state`; ISL `sovereign_state`). The twelve CP-B factions (SHX, GXI, GDG, YUN, SCH, XIN, QIN, NXA, XIK, HBC `autonomous_regime`; CSR, EHB `unrecognised_state`) are playable: `tests/data/map-output.test.ts` `1936 Chinese regional regimes …`. **Exceptions**: the two polities without an overlord that are not playable are **Danzig** (`free_city`) and **Tangier** (`international_zone`). Both follow the plan's Stage 1 status table (rationale "Not playable per the Stage 1 status table"), but the literal wording of this criterion would make them playable: please confirm. No playable polity has an overlord. |
| 2b | Legal status, de facto status, relationships, recognition and playability are separate fields; the first four sourced, the last gameplay | PASS | `src/content/schema` (separate Fact fields and `playability`); `tests/content/validate.test.ts` (legal status rules, relationship facts `must be verified or estimated, not gameplay`); `tests/ui/polity/PolityInfoPanel.test.tsx` `shows Manchukuo as a partially recognised state, a client of Japan and claimed by China, in three distinct rows, with playability apart`. |
| 2c | Info panel headed "1 January 1936 (historical)" (D15) | PASS | `PolityInfoPanel.test.tsx` `heads the facts "1 January 1936 (historical)" and keeps gameplay values outside it, labelled "Game value"`; e2e `searching "poland" …` checks the heading text in the real app. |
| 2d | Every dependency shown with legal status and overlord, coloured by its top overlord | PASS | `tests/ui/map/mapStyle.test.ts` `fills the colony KEN with the GBR color mixed 45% toward white`; `tests/engine/queries.test.ts` `topOverlord …` (5 tests); tooltip test in 1d; e2e Kenya test shows "Colony". The tooltip names the **direct** overlord, the fill uses the **top** overlord (deferred minor, kept by design). |

### 3. Facts

| # | Criterion | Result | Evidence |
|---|---|---|---|
| 3a | Every displayed fact carries one of the four confidence badges and its sources | PASS | `PolityInfoPanel.test.tsx` `shows the ✓ badge for a verified fact …`, `puts the note of an estimated fact in its tooltip, with the ≈ badge`, `renders "Unknown" for every row …`, `lists the cited sources once each, by title`. |
| 3b | The validator enforces the confidence rules | PASS | `tests/content/fact.test.ts` (verified needs two independent sources, Wikimedia counts as one, estimated needs a source and a note, unknown ⇔ null, gameplay has no sources); `tests/content/source-independence.test.ts`; `npm run validate:data` 0 errors. |
| 3c | No fact without a source is shown as anything but Unknown or a game value | PASS | Enforced by the rules in 3b (verified/estimated need sources; a sourceless fact can only be `unknown` or `gameplay`). `npm run report:data`: 354 verified, 904 estimated, 221 gameplay, 1,110 unknown; 0 weak verified (`docs/reports/stage1-data-review.md`, regenerated after Task 7 added the Chinese factions). |

### 4. Licensing

| # | Criterion | Result | Evidence |
|---|---|---|---|
| 4a | Every redistributed source has `commercialUse: 'allowed'` with recorded evidence | PASS (source level) | `data/sources.json`: 4 redistributed sources (OpenHistoricalMap, Natural Earth, Wikidata, Maddison 2023), each with `commercialUse: 'allowed'`, `verifiedOn` and an evidence quote; enforced in `src/content/validate.ts`. **Feature level is not clear**: 76 OHM ways carry licenses that are not yet verified (`commercialUse: null`); see the release gate. |
| 4b | No CShapes, historical-basemaps or COW data in the repo | PASS | `git ls-files` has no such files; no code references them outside the documentation that excludes them. |
| 4c | No production dependency license violations | PASS | `npm run check:licenses`; `tests/guardrails/dep-licenses.test.ts` `current lockfile has no production violations`. |
| 4d | Credits screen lists the attributions | PASS | `tests/ui/credits/CreditsScreen.test.tsx` (`lists every source …`, `includes the Maddison citation text`, `lists every map attribution, including those not shown on the map …`). The Maddison per-country original sources are referred to, not listed (release gate). |

### 5. Architecture

| # | Criterion | Result | Evidence |
|---|---|---|---|
| 5a | Engine purity guardrail passes | PASS | `tests/guardrails/engine-purity.test.ts` (`engine sources contain no forbidden imports or globals` + planted-violation tests); ESLint engine block in `eslint.config.js`; `tests/guardrails/eslint-backup.test.ts`. |
| 5b | `createInitialState` is deterministic | PASS | `tests/engine/createInitialState.test.ts` `is deterministic and JSON round-trips`, `produces identical bytes and key order for shuffled and sorted input`. |
| 5c | Regions and polities are separate | PASS | `GameState.regions`/`polities` are separate records (`src/engine/core/types.ts`); `createInitialState.test.ts` `keeps owner and controller separate and supports many regions per polity`; `tests/guardrails/engine-region-ids.test.ts` `engine code never builds a region id from a polity id`. |

### 6. i18n

| # | Criterion | Result | Evidence |
|---|---|---|---|
| 6 | No literal UI strings; English complete; Swedish falls back to English | PASS | ESLint `i18next/no-literal-string` on `src/ui/**` (lint green); `tests/guardrails/eslint-backup.test.ts` `flags literal UI strings in attributes and expressions …`; `tests/i18n/i18n.test.ts` `every t() key literal in src/ui exists in en`, `falls back to English when the sv catalogue lacks a key`, `every sv key exists in en`. Data strings (rationale, GDP unit) are not translated (deferred minor). |

### 7. Quality gate

| # | Criterion | Result | Evidence |
|---|---|---|---|
| 7 | lint, typecheck, unit tests, license check, data validation, build and e2e pass, locally and in CI | **PENDING** | Locally: all pass (see the gate run above). CI: `.github/workflows/ci.yml` job `verify` now also runs `npx playwright install --with-deps chromium` and `npm run e2e` after the build. It has not run on GitHub yet, because nothing is pushed without your approval (D16). |

### 8. Owner review

| # | Criterion | Result | Evidence |
|---|---|---|---|
| 8 | CP-B and CP-C completed | **PENDING** | CP-B: done; you approved all 17 recommendations of the China memo, implemented in Task 7 Steps 3–6. CP-C: this package. |

## D9 and D15 (Task 13 Step 5b)

- **D9, no scripted or date-triggered history: PASS.** `src/engine` has 5 files and 121 lines (`core/types.ts`, `core/ids.ts`, `queries.ts`, `scenario/createInitialState.ts`, `index.ts`). There are no date literals, no event, script or trigger code, and no tick or advance function; the only date is `state.date = input.startDate`. No timers (`setTimeout`, `setInterval`, `requestAnimationFrame`) or event files in `src/` or `data/`. The ESLint engine rules forbid `Date` and `Math.random` there.
- **D15, baseline labelled historical, nothing simulated labelled as history: PASS.** The info panel heads the sourced facts "1 January 1936 (historical)" and keeps gameplay values (regime category, playability, colour) in a separate "Game" section with the "Game value" badge (test in 2c). Nothing is simulated in Stage 1; the game screen shows the start date without a "historical" label. When time starts moving (Stage 2), facts after the start date must not reuse that heading.

## Release gate (Task 13 Step 5a): OPEN, blocks publication, not Stage 1

No release may happen until these are cleared. Nothing was changed here.

1. **Unverified OHM licenses** (`data/raw/ohm/1936-01-01/provenance.json`, `verified: false`, `commercialUse: null`; shown as the 4 `validate:data` warnings). The Maddison and Natural Earth provenance files have no unverified entries.
   - `cc-by-4.0-gurs-attribution` (Slovenia GURS, CC BY 4.0): 32 ways in Italia, Kraljevina Jugoslavija, Magyar Királyság, Österreich.
   - `cc-by-4.0-no-source` (CC BY 4.0, licensor not identified): 26 ways in Costa Rica, Nicaragua, Polska, Soviet Union.
   - `cco-4.0-no-source` (tagged "CCO 4.0", license not identified): 11 ways in Colombia, Ecuador, Perú.
   - `cc0-public-domain-newberry` (Newberry Atlas of Historical County Boundaries, "CC0 / public domain"): 7 ways in Canada, México, United States.
   Each must be verified, or its geometry replaced, before publishing.
2. **IGN `<fecha>` (ruling R52).** The IGN attribution "Obra derivada de Líneas límite municipales (LILIM) CC-BY 4.0 ign.es" lacks the `<fecha>` part of IGN's required format. The LILIM edition used by the OHM import (May 2024) cannot be found in the OHM data; it needs confirming (OHM importer or CNIG). Details: `docs/data-licenses.md`.
3. **Maddison per-country citations.** The MPD 2023 notes ask that the original country sources be cited when single countries are shown. The credits screen cites the MPD and points to the database's "Sources" sheet but does not list those papers (`docs/data-licenses.md`, ruling R53 note).

## Flagged items and deferred minors for your attention

- **Tibet redrawn (ruling R42, CP-B option A).** R_TIB is now an approximation of modern Xizang; its former Qinghai part belongs to the Qinghai faction, and its former Sichuan part to the Xikang faction (about 43,500 km²) and the Sichuan faction (about 4,700 km², around modern Ngawa). The India and Bhutan disputed zones are unchanged; visible in `stage1-map-east-asia.png`.
- **Chinese factions drawn with approximate boundaries**; six polygons are hand-drawn without a source (listed in `docs/research/owner-review-stage1.md`, section 5).
- **Danzig and Tangier not playable** although they have no overlord (see 2a).
- **Kuwait–Najd Neutral Zone half drawn.** `R_DISPUTED_KUW_SAU_NEUTRAL_ZONE` covers only the southern part (about 2,400 of 5,770 km²); the northern part (Wafra) stays in Kuwait. Accepted as a disclosed approximation in the Task 6 data review.
- **regimeCategory borderline list (ruling R45).** These gameplay values are proposals you may want to change: ALB, ARG, AUT, BOL, BRA, JPN, MAN, NEP, PAN, PER, YUG.
- **"Polska" alias missing (ruling R53).** POL has no aliases, so searching "Polska" (or other endonyms) finds nothing. Endonym aliases are a data follow-up.
- **472 unresolved small-island gaps** (largest 393 km², total about 2,658 km²) are left as sea.
- **Map framing on the selection screen.** The map pane is taller than the projection (84°N–58°S), so the world view sits in a band of sea above and below; `stage1-map-world.png` is cropped to the land.
- Other deferred minors from the task reviews (none blocks Stage 1): credits "Back" from the game screen loses context; every badge is a tab stop; "Game" values below the fold at 900 px height; NFD search does not fold "ł"; markers are busy in the Caribbean and Pacific (71 markers); the hatch pattern scales with zoom; the 2 MB topology budget must be revisited before Stage 3 finer regions; some governmentDescription citations were not re-checked claim by claim.

## Screenshots

Written by `tools/data/screenshots.ts` (Playwright, viewport 1600×1000, deviceScaleFactor 2, served by `vite preview`):

- `docs/reports/stage1-map-world.png` (1892×990)
- `docs/reports/stage1-map-europe.png`
- `docs/reports/stage1-map-east-asia.png`
- `docs/reports/stage1-map-africa.png`
- `docs/reports/stage1-map-middle-east.png`

The close-ups are 1892×1896 px. Each file is 0.3–0.55 MB.

## What Task 13 added

- `tests/e2e/smoke.spec.ts`: 6 browser tests (map renders ≥ 180 regions within 5 s; every polity drawn or marked; search "poland" → Warsaw and the historical heading; Kenya → Colony and a disabled "Play as Kenya"; Danzig marker → Danzig selected; Play as Poland → "1 January 1936"). Every test fails on any console error, uncaught page error or HTTP error.
- `playwright.config.ts` (trace off, `vite preview` on port 4173, optional `PW_CHROMIUM_PATH`).
- `tools/data/screenshots.ts` and the five PNGs.
- `public/favicon.svg` and its `<link>` in `index.html`: the browser's automatic `/favicon.ico` request returned 404, which logged a console error on every page load.
- CI: e2e step in the `verify` job.
