# Map pipeline

Two stages, kept apart so builds never touch the network:

- **`map:fetch`** (network): `cli/fetch-ohm.ts` and `cli/fetch-naturalearth.ts` write the pinned inputs under `data/raw/` with a `provenance.json` each. See the root README for the proxy setting.
- **`map:build`** (offline, Task 6): reads only the pinned inputs and applies the curation rules with `curate/applyRules.ts`.

## OHM snapshot layout

`data/raw/ohm/<date>/snapshot.topo.json.gz` is TopoJSON with two objects that share one arc topology:

- `ohm`: the assembled country polygons. Properties: `ohmRelation, name, nameEn, startDate, endDate, ambiguousDate`.
- `ohmFailed`: relations that failed assembly, kept as raw linework (ruling R24). The geometry is a LineString or MultiLineString of the relation's ways, and the properties add `assemblyFailed: true` and `assemblyFailure` (the reason). They are still listed in provenance `assemblyFailures`; `lineworkCount` counts them.

`ohm/snapshot.ts` `snapshotFeatures(topology)` returns both, sorted by relation id. A curation rule must handle every failed relation, with `closeRings` or `drop`.

## Curation engine (`curate/`, `rules/schema.ts`)

`applyRules(features, rules, land, lakes, admin1?, options?)` is async (mapshaper's API is) and pure: it reads no files itself. Files named by rules (`zone` with `geometry.file`, `carve` with `extraFile`) are read through `options.loadFile`.

### Geometry library: mapshaper

All polygon set operations (union, difference, intersection, the overlap mosaic) go through mapshaper (MPL-2.0; already a devDependency for the fetch's simplification) in `curate/geometry.ts`. Reasons:

- **Robustness.** Before every operation, mapshaper builds a shared arc topology and snaps coincident points. Real OHM and Natural Earth polygons have slivers and near-coincident edges, and mapshaper handled the whole 1936 world without errors.
  - Its default snapping only merges points within about 1e-13°, which is float noise, so input coordinates pass through unchanged.
  - `-dissolve2` is always run with `allow-overlaps`. Without it, dissolving several keys at once gives an area shared by two keys to only one of them.
- **Speed.** Clipping all 193 OHM polygons to Natural Earth 10m land took about 1.5 s with mapshaper. The same clip with `polygon-clipping` (MIT) took about 70 s, and its union of the world failed with "Infinite loop when putting segment endpoints in a priority queue".
  - A full `applyRules` run on the real snapshot, with one region per relation, takes about 6.5 s.
- **Determinism.** Identical inputs give identical output. A test runs `applyRules` twice and compares the JSON; two real-snapshot runs gave identical sha256.

`@turf/*` was not used. Its clipping in v7 is `polyclip-ts`, a port of the same algorithm as polygon-clipping.

### Conventions

- **Order of operations** is fixed: closeRings → assign/drop → splitParts → carve → subtract → zone → clip to land and remove lakes → assignGap → auto gaps → overlap check. Rules of one op run in list order.
- **Unassigned relations throw.** Every snapshot relation must be assigned or dropped. A relation that failed assembly must also be repaired with `closeRings` or dropped.
- **Region ids** are `R_<POLITY>` for territories, and the rule's `id` for zones. Several relations assigned to one polity are merged.
- **boundaryBasis** is `historical` by default. It is `approximate` for:
  - a region made by `carve`, and the region it was carved from (the carve line is approximate);
  - a zone drawn from a file.
- **Sources** of a territory are the union of the sources of the rules that built it. The parts moved by `splitParts` and `carve` keep the sources of the region they came from. Subtract rules carry no sources.
- **Output geometry**: MultiPolygon. Coordinates are rounded to **6 decimals** (1e-6°, about 0.11 m). Outer rings are clockwise and holes counter-clockwise, with y pointing north. This is the winding d3-geo and TopoJSON expect, and the opposite of RFC 7946. Every ring starts at its smallest vertex, and polygons and holes are sorted. Regions are sorted by id.
- **Areas** (`curate/area.ts` `areaKm2`) are spherical: d3-geo `geoArea` per ring × R², with R = 6371.0088 km. Edges are great-circle arcs, as in d3-geo. Each ring counts min(a, 4π − a), so winding does not matter.
- **Gaps** are land minus lakes minus all regions, split into connected pieces.
  - A gap *touches* a region when they share a stretch of boundary (to within 1e-9°). A shared single point does not count.
  - Auto-gap rule: a gap under 1,000 km² that touches exactly one region is merged into it (`resolved: 'auto'`).
  - Gaps taken by `assignGap` or a `zone` with `gapNear` are `resolved: 'rule'`. Every other gap is `unresolved`.
  - Each gap's `near` is a point inside it.
- **Overlaps** are pairs of regions whose shared area is over **0.01 km²**. They are computed on the final, rounded geometry. The epsilon sits above rounding noise: on the real snapshot the largest noise pair was 0.004 km², and the smallest real overlap 0.59 km².
- **`closeRings`** joins ways that meet exactly. It then bridges the closest open ends, if they are at most `maxGapKm` (≤ 1 km) apart, with a straight segment, and logs each gap.
  - A dangling way closes back on itself into a ring with no area, which is dropped and logged. This is the 1936 Syrian Republic's case.
  - Any wider gap throws, with its size.
- **`carve`** matches admin-1 features on Natural Earth `adm1_code` (e.g. `CHN-1756`, Xinjiang), which is unique; names are not.
- **Log** entries carry the index of the rule in the input list, or `-1` for the clip and auto-gap steps.
