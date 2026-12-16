# Map pipeline

Two stages, kept apart so builds never touch the network:

- **`map:fetch`** (network): `cli/fetch-ohm.ts` and `cli/fetch-naturalearth.ts` write the pinned inputs under `data/raw/` with a `provenance.json` each. See the root README for the proxy setting.
- **`map:build`** (offline): `cli/build-map.ts` reads only the pinned inputs and applies the curation rules with `curate/applyRules.ts` (see [Map build](#map-build-buildbuildmapts)).

## OHM snapshot layout

`data/raw/ohm/<date>/snapshot.topo.json.gz` is TopoJSON with two objects that share one arc topology:

- `ohm`: the assembled country polygons. Properties: `ohmRelation, name, nameEn, startDate, endDate, ambiguousDate`.
- `ohmFailed`: relations that failed assembly, kept as raw linework (ruling R24). The geometry is a LineString or MultiLineString of the relation's ways, and the properties add `assemblyFailed: true` and `assemblyFailure` (the reason). When assembly left ways out of the linework (no complete geometry, or a non-ring role), their ids are in `omittedWays`; the property is absent otherwise (none of the four 1936 failures has any). They are still listed in provenance `assemblyFailures`; `lineworkCount` counts them.

`ohm/snapshot.ts` `snapshotFeatures(topology)` returns both, sorted by relation id. A curation rule must handle every failed relation, with `closeRings` or `drop`.

## Curation engine (`curate/`, `rules/schema.ts`)

`applyRules(features, rules, land, lakes, admin1?, options?)` is async (mapshaper's API is) and pure: it reads no files itself. Files named by rules (`zone` with `geometry.file`, `carve` with `extraFile`) are read through `options.loadFile`. Natural Earth admin-0 features, for rules that name `admin0` codes, come in `options.admin0`.

### Geometry library: mapshaper

All polygon set operations (union, difference, intersection, the overlap mosaic) go through mapshaper (MPL-2.0; already a devDependency for the fetch's simplification) in `curate/geometry.ts`. Reasons:

- **Robustness.** Before every operation, mapshaper builds a shared arc topology and snaps coincident points. Real OHM and Natural Earth polygons have slivers and near-coincident edges, and mapshaper handled the whole 1936 world without errors.
  - Its default snapping only merges points within about 1e-13°, which is float noise, so input coordinates pass through unchanged.
  - `-dissolve2` is always run with `allow-overlaps`. Without it, dissolving several keys at once gives an area shared by two keys to only one of them.
  - Every MultiPolygon is passed to mapshaper as one Polygon feature per part. When a clip or erase removed one part of a multi-part feature exactly (an island equal to a region's coast), mapshaper 0.8 also dropped the feature's other parts: erasing [0,2]² from {[0,2]², a small islet} returned nothing.
  - mapshaper groups the rings of each output feature by bbox, without a ring-in-ring test, so a hole can land with the wrong outer ring or with none. Every result goes through `planar.ts` `regroupHoles`: each hole goes to the smallest outer ring that contains it, and a hole inside no outer ring is dropped. `applyRules` checks that every output region has each hole inside its own outer ring, and throws otherwise.
- **Speed.** Clipping all 193 OHM polygons to Natural Earth 10m land took about 1.5 s with mapshaper. The same clip with `polygon-clipping` (MIT) took about 70 s, and its union of the world failed with "Infinite loop when putting segment endpoints in a priority queue".
  - A full `applyRules` run on the real snapshot, with one region per relation, takes about 7 s.
- **Determinism.** Identical inputs give identical output. A test runs `applyRules` twice and compares the JSON; two real-snapshot runs gave identical sha256.

`@turf/*` was not used. Its clipping in v7 is `polyclip-ts`, a port of the same algorithm as polygon-clipping.

### Conventions

- **Order of operations** is fixed: closeRings → assign/drop → splitParts → carve → subtract → zone → clip to land, remove lakes and round to the output grid → carve residue → assignGap → auto gaps → overlap check. Rules of one op run in list order. Each adjacent pair has a test whose result changes if the two are swapped.
- **Unassigned relations throw.** Every snapshot relation must be assigned or dropped. A relation that failed assembly must also be repaired with `closeRings` or dropped.
- **Region ids** are `R_<POLITY>` for territories, and the rule's `id` for zones. Several relations assigned to one polity are merged.
- **boundaryBasis** is `historical` by default. It is `approximate` for:
  - a region made by `carve`, and the region it was carved from (the carve line is approximate);
  - a zone drawn from a file;
  - a zone drawn `from` a polity with admin codes, and that polity's territory;
  - a zone from `gapNear` limited by admin codes.
- **Sources** of a territory are the union of the sources of the rules that built it. The parts moved by `splitParts` and `carve` keep the sources of the region they came from. A `subtract` may cite `sources` (data review M6); they are added to the region it subtracts from. `splitParts` and `carve` may carry a `note`.
- **Output geometry**: MultiPolygon. Coordinates are rounded to **6 decimals** (1e-6°, about 0.11 m). Outer rings are clockwise and holes counter-clockwise, with y pointing north. This is the winding d3-geo and TopoJSON expect, and the opposite of RFC 7946. Every ring starts at its smallest vertex, and polygons and holes are sorted. Regions are sorted by id.
- **Areas** (`curate/area.ts` `areaKm2`) are spherical (R = 6371.0088 km) with edges as **straight lines in lon/lat**, like every other step (mapshaper, gaps, point-in-polygon). Each edge adds R² ∫ sin φ dλ, computed exactly for φ linear in λ, so a vertex inserted on an edge does not change the area. (The first version used d3-geo `geoArea`, whose great-circle edges made a collinear vertex inserted by mapshaper look like a 3.76 km² clip.) Winding does not matter.
- **Longitude.** All geometry is planar in lon/lat. Any input with a vertex outside ±180°/±90° or an edge spanning more than 180° of longitude throws: features must be split at the antimeridian, and their parts on either side of ±180° are separate polygons (for `splitParts`, separate parts). `splitParts` bboxes and `gapNear`/`assignGap` points are range-checked the same way.
- **Gaps** are land minus lakes minus all regions, split into connected pieces. They are computed on region geometry already rounded to the output grid (after the clip), so gaps recomputed from the written regions agree: on the real snapshot, 665 of 665 unresolved gaps recompute at the same points with the same areas.
  - **Slivers (ruling R29)** are rounding noise, not gaps. A piece is a sliver only when all three hold: it touches at least one region; its mean width 2·area/perimeter (area and great-circle perimeter, in metres) is at most **1 m**; and its area is under **0.01 km²**. Rounding to 1e-6° moves a vertex by under 8 cm, and on the 1936 snapshot 451 of the 566 pieces under 0.01 km² are at most 0.05 m wide, while the rest spread from 0.05 m to over 50 m. A piece touching no region (an uncovered islet) is always a gap, as is any piece wider than 1 m (for example 30–50 m strips between neighbours). Slivers are left as they are and logged in one line with their count, total area and the widest one. That count is taken *before* the auto-gap merge (review m-6), so it is not the number of slivers in the written regions: a recomputation on the final 1936 output found more (466 at Task 6, about 0.04 km² in total), all within R29. Slivers are never listed in `gaps`.
  - **For Task 6:** to recompute the gaps of the written regions, use `findGaps(regions, land, lakes).filter((p) => !isSliver(p))`. Every remaining piece is a gap under the brief's rules; nothing else is filtered.
  - A gap *touches* a region when they share a stretch of boundary (to within 1e-9°). A shared single point does not count.
  - Auto-gap rule: a gap under 1,000 km² that touches exactly one region is merged into it (`resolved: 'auto'`).
  - Gaps taken by `assignGap` or a `zone` with `gapNear` are `resolved: 'rule'`. Every other gap is `unresolved`.
  - The gaps are computed once and reused: a rule that takes a gap removes that piece, and only a change of coverage (a zone from `overlapOf`, a file or a polity, a masked `gapNear` zone, the clip, the auto-gap merge) recomputes them.
  - A `gapNear` zone with `admin0`/`admin1` codes takes only the part of the gap inside those admin areas (it fails if there is none). The rest of the gap stays a gap; the recorded gap is the part taken, with its `near` inside it.
  - Each gap's `near` is a point inside it.
- **Overlaps** are pairs of regions whose shared area is over **0.01 km²**. They are computed on the final, rounded geometry. The epsilon sits above rounding noise: on the real snapshot the largest noise pair was 0.004 km², and the smallest real overlap 0.59 km².
- **`closeRings`** (rulings R24, R28) repairs the linework of a relation that failed assembly. It works on the endpoint graph of the ways and never guesses:
  - A **dangling spur** is a chain of ways from a free end F to a junction J where three or more way ends meet: a dead-end overshoot. It is trimmed and logged (`kind: 'spur'`, "removed dangling way of N km from J to F") if it is at most `maxSpurKm` (≤ 1 km) long; a longer one throws a spur error.
  - Any node where three or more way ends still meet throws (rings touching or crossing there cannot be told apart).
  - A **gap** is two open ring ends to join. An end is joined only to its one other open end within `maxGapKm` (≤ 1 km), with a straight segment, logged as `kind: 'gap'`. No end within `maxGapKm` throws a gap error; two or more throws "ambiguous gap near …", so two open rings close together are never bridged into one.
  - Every ring is checked (closed, no repeated vertex, non-zero area, not self-intersecting) and every way must be in exactly one ring or trimmed; otherwise it throws, naming the relation. A relation that failed because ways have no geometry is refused: drop it.
  - The 1936 cases are both **spurs**, not gaps; each ring is closed without its spur. Trucial States (2848320): way 5 (2 points, 0.375 km) from J (56.0341, 26.0773), where ways 4, 5 and 35 meet, to F (56.0308, 26.0789). Syrian Republic (2863990): way 46 (2 points, 0.389 km) from J (35.8589, 35.9574), where ways 24, 43 and 46 meet, to F (35.8552, 35.9592). The first version bridged both spurs as gaps, which gave Trucial a J→F→J spike and Syria a zero-area ring.
- **Admin areas.** `carve`, and zones `from` a polity or from `gapNear`, name Natural Earth admin areas: admin-1 by `adm1_code` (e.g. `CHN-1756`, Xinjiang), which is unique (names are not), and admin-0 by `ADM0_A3` (e.g. `NAM`). A code that matches no feature, or more than one, throws.
  - **`carve`** cuts the admin areas, plus an optional drawn `extraFile`, or the `extraFile` alone (for an island that is not a separate OHM part, e.g. Kamaran), out of `from` and gives them to `polity`.
  - **A zone `from` a polity** (`geometry: { from, admin0?, admin1? }`) takes the part of that polity's territory inside the admin areas.
  - The parent of a carve, and the polity a zone is taken `from`, get a note naming the cut ("SWA carved out (admin-0 NAM); the line is approximate").
- **Carve residue (ruling R39).** Admin lines are not the OHM lines, and Natural Earth admin-0 lacks some islands that Natural Earth land has (Daru, for one), so an admin carve can leave strips and islands of the parent where the carved polity should be. After the clip to land, every part of a carve's parent except its largest one goes to the carved polity when:
  - it lies within `RESIDUE_MAX_KM` (60 km) of that carve's admin areas; and
  - it is nearer to them than to the carve's optional `parentAdmin0` areas (the parent's own land, e.g. `AUS`, which keeps the Torres Strait islands Australian).

  With several carves from one parent, the nearest admin areas win, and within `RESIDUE_TIE_KM` (0.5 km) the earlier carve wins. Distances are equirectangular km at the part's latitude (`planar.ts` `polygonDistanceKm`).
  - **Why 60 km:** the farthest residue island on the 1936 map is 58.7 km from admin-0 PNG, in the Louisiades. The nearest Australian island that Natural Earth leaves out of admin-0 Australia, Erub, is 77 km away.
  - Carves by a drawn file alone get no residue step. Each move is logged as `carveResidue`, with the carve's rule index.
- **mapshaper hole bug.** mapshaper 0.8 `-clip` can return a hole of the target as a part of the result when the hole is exactly a part of the clip mask. After a carve by Natural Earth admin areas, the remainder has the areas' islands as holes, and the clip to Natural Earth land gave them back (about 2,400 km² of PNG islands overlapped R_AUS). `clipAndErase` drops any result part that is exactly a hole of its target (`tests/map-pipeline/geometry.test.ts`, with a real Natural Earth island as fixture).
- **Log** entries carry the index of the rule in the input list, or `-1` for steps that are not rules (clip, rounding, slivers, auto gaps). Rings and polygons that collapse when rounded are logged per region (`op: 'round'`).

### Extension point

Rules address a polity's territory through a one-territory-per-polity lookup (`R_<POLITY>`). An op that must act on one region of a polity with several regions (for example, one zone of a polity that also owns a territory) will need region-addressed ops instead; add them as new ops rather than overloading the polity ones.

## Map build (`build/buildMap.ts`)

`npm run map:build` writes `data/scenarios/1936-01-01/map/`: `regions.topo.json`, `regions.json` and `validation-report.json`. It is offline and deterministic: the same inputs give byte-identical files (`stableStringify`, no timestamps).

1. **Inputs are verified first.** `verifyProvenance` checks every pinned file under `data/raw/ohm/1936-01-01` and `data/raw/naturalearth` against its `provenance.json`, and the sha256 of `tools/map-pipeline/ohm/license-policy.json` must equal `provenance.licensePolicy.sha256` of the OHM snapshot. Any mismatch stops the build with a message naming the file.
2. **Land is clipped to latitude ≥ −60° before curation (ruling R31).** Antarctica is out of Stage 1 scope: Natural Earth land is clipped to that box and dissolved into one feature, so the Antarctic claims in the OHM relations (e.g. Adélie Land in Madagascar's relation) leave no territory. The validation report logs this as the first entry (`op: 'scope'`).
3. **Curation**: `applyRules` with the rules in `rules/1936-01-01.json`; files named by rules resolve relative to that directory.
4. **Claims** (ruling R32): a territory's `claims` are the targets of its owner's `sovereignty_claimed_by` relationships, read from `data/scenarios/1936-01-01/polities/`; zones keep the claims of their rule.
5. **Outputs**: `regions.json` is `Record<RegionId, RegionData>`; `regions.topo.json` has one object, `regions`, simplified with Douglas–Peucker at 1 km (topology-preserving, every shape kept) and quantised to 100,000 steps per axis (about 1.5 MB); `validation-report.json` is `{ gaps, overlaps, log, unresolvedCount }`, computed on the full-resolution geometry. Arcs that no region references after simplification are pruned (review m-2).

The polity files are validated with the polity schema when they are read for the claims (`readPolities`, review m-5): a malformed file stops the build with its name.

`tests/data/map-output.test.ts` checks the outputs (overlaps, gaps, ids, size, reproducibility, provenance failures) and `tests/data/map-checkpoints.test.ts` checks the place checkpoints in `checkpoints.json` against the topology.

