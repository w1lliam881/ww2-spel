/**
 * The curation engine: applies a validated rule list to the OHM snapshot features and returns game
 * regions, a log of every change, the gaps and the overlaps. Pure and offline: files named by rules
 * are read through `options.loadFile`, and the output depends only on the inputs.
 *
 * Fixed order of operations (rules of one kind run in rule-list order):
 *   0. closeRings  (rulings R24, R28: polygonise relations that failed assembly)
 *   1. assign / drop  — every input relation must be assigned or dropped, else this throws
 *   2. splitParts   3. carve   4. subtract   5. zone
 *   6. clip every region to land, cut out lakes and round to the output grid
 *   6b. carve residue (ruling R39): detached parts of a carve's parent in or near its admin areas
 *       go to the carved polity
 *   7. assignGap    8. auto gaps    9. overlap check (on the final, rounded geometry)
 *
 * Region ids: `R_<POLITY>` for territories, the rule's id for zones. Output regions are sorted by id
 * and canonical (see planar.ts `canonicalize`: 6 decimals, outer rings clockwise).
 * Gaps (steps 5, 7, 8) are computed once and reused until coverage changes; slivers (gaps.ts
 * `isSliver`, ruling R29) are not gaps. Every input must be valid lon/lat with no edge spanning
 * more than 180° of longitude (planar.ts `assertLonLat`).
 * Log entries carry the index of the rule in the input list, or {@link NOT_A_RULE} for steps that
 * are not rules (clip, rounding, slivers, auto gaps).
 */
import type { Feature, GeoJSON, MultiPolygon, Position } from 'geojson';
import type { SourceId } from '../../../src/content/schema/fact';
import type { PolityId } from '../../../src/content/schema/polity';
import { regionDataSchema, type RegionData, type RegionId } from '../../../src/content/schema/region';
import { parseRules, type Rule } from '../rules/schema';
import { areaKm2 } from './area';
import { closeRings } from './closeRings';
import { autoResolution, findGaps, isSliver, SLIVER_MAX_AREA_KM2, SLIVER_MAX_WIDTH_M, type Gap, type GapPiece } from './gaps';
import { clipAndErase, clipEach, eraseEach, unionByKey } from './geometry';
import { findOverlaps, type Overlap } from './overlaps';
import { assertHolesInside, assertLonLat, bboxesIntersect, bboxOf, canonicalize, EMPTY, interiorPoint, isEmpty, OUTPUT_DECIMALS, pointInPolygon, polygonCentroid, polygonDistanceKm, toMultiPolygon, type Pt } from './planar';

export type { Gap } from './gaps';
export type { Overlap } from './overlaps';
export type CuratedRegion = Feature<MultiPolygon, RegionData>;
/** `kind` separates the closeRings cases (ruling R28): `gap` (two ring ends joined) and `spur` (a dangling way trimmed). */
export type CurationLog = { rule: number; op: string; detail: string; areaKm2?: number; kind?: 'gap' | 'spur' }[];
export type CurationResult = { regions: CuratedRegion[]; log: CurationLog; gaps: Gap[]; overlaps: Overlap[] };
export type ApplyRulesOptions = {
  /** Returns the GeoJSON of a file named by a rule (`zone` geometry.file, `carve` extraFile). */
  loadFile?: (file: string) => GeoJSON;
  /** Natural Earth admin-0 features, matched on `ADM0_A3`; needed only by rules that name admin0 codes. */
  admin0?: Feature[];
};

/** The `rule` of log entries written by pipeline steps rather than rules (clip, auto gaps). */
export const NOT_A_RULE = -1;
/** Area changes up to this (1 m²) are float noise of the set operations, not changes worth a log entry. */
export const AREA_NOISE_KM2 = 1e-6;
/**
 * Carve residue (ruling R39): a detached part of a carve's parent goes to the carved polity only if it
 * lies within this distance of the carve's admin areas. Natural Earth admin-0 lacks some islands that
 * Natural Earth land has; on the 1936 map the farthest such island left in Australia was 58.7 km from
 * admin-0 Papua New Guinea (in the Louisiade Archipelago), and the nearest Australian island that
 * Natural Earth leaves out of admin-0 Australia (Erub, in the Torres Strait) is 77 km from it.
 */
export const RESIDUE_MAX_KM = 60;
/** Two carve areas within this distance of a residue part count as equally near: the earlier carve wins. */
export const RESIDUE_TIE_KM = 0.5;

type Input = { id: number; name: string; failure: string | null; repaired: boolean; geometry: MultiPolygon; lines: Position[][]; omittedWays: number[] };

type Work = {
  id: RegionId;
  kind: RegionData['kind'];
  owner: PolityId | null;
  controller: PolityId | null;
  claims: PolityId[];
  approximate: boolean;
  sources: Set<SourceId>;
  notes: string[];
  geometry: MultiPolygon;
};

type RuleOf<K extends Rule['op']> = Extract<Rule, { op: K }>;
/** Gap pieces (slivers left out), the ones rules have taken, and the slivers. */
type GapCache = { pieces: GapPiece[]; taken: Set<GapPiece>; slivers: GapPiece[] };

const territoryId = (polity: PolityId): RegionId => `R_${polity}`;
const fmtPt = (p: readonly number[]): string => `[${p[0]}, ${p[1]}]`;
const label = (i: Input): string => `relation ${i.id} (${i.name})`;
type AdminRef = { admin0?: string[] | undefined; admin1?: string[] | undefined };
/** `admin-0 NAM, admin-1 PNG-1248` style label of the admin areas a rule names. */
const fmtAdmin = (r: AdminRef): string =>
  [r.admin0 ? `admin-0 ${r.admin0.join(', ')}` : '', r.admin1 ? `admin-1 ${r.admin1.join(', ')}` : ''].filter(Boolean).join(', ');

function readInputs(features: Feature[]): Input[] {
  const byId = new Map<number, Input>();
  features.forEach((f, n) => {
    const p = f.properties ?? {};
    const id = p['ohmRelation'];
    if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) throw new Error(`applyRules: input feature ${n} has no valid ohmRelation`);
    if (byId.has(id)) throw new Error(`applyRules: relation ${id} appears more than once in the input`);
    const name = typeof p['name'] === 'string' ? p['name'] : '';
    assertLonLat(f.geometry, `applyRules: relation ${id}`);
    if (p['assemblyFailed'] === true) {
      const g = f.geometry;
      const lines = g === null ? [] : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : null;
      if (lines === null) throw new Error(`applyRules: relation ${id} failed assembly but has ${g?.type} geometry, not linework`);
      const omitted = Array.isArray(p['omittedWays']) ? (p['omittedWays'] as unknown[]).map(Number) : [];
      byId.set(id, { id, name, failure: String(p['assemblyFailure'] ?? 'assembly failed'), repaired: false, geometry: EMPTY, lines, omittedWays: omitted });
    } else {
      byId.set(id, { id, name, failure: null, repaired: false, geometry: toMultiPolygon(f.geometry, `applyRules: relation ${id}`), lines: [], omittedWays: [] });
    }
  });
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

/** All polygons in any GeoJSON object, one MultiPolygon per geometry. */
function polygonsOf(g: GeoJSON, what: string): MultiPolygon[] {
  switch (g.type) {
    case 'FeatureCollection':
      return g.features.flatMap((f) => polygonsOf(f, what));
    case 'Feature':
      return g.geometry ? polygonsOf(g.geometry, what) : [];
    case 'GeometryCollection':
      return g.geometries.flatMap((x) => polygonsOf(x, what));
    case 'Polygon':
    case 'MultiPolygon':
      assertLonLat(g, what);
      return [toMultiPolygon(g, what)];
    default:
      throw new Error(`${what}: expected polygons, found ${g.type}`);
  }
}

class Curation {
  private readonly regions = new Map<RegionId, Work>();
  private readonly log: CurationLog = [];
  private readonly gaps: Gap[] = [];
  private readonly inputs: Map<number, Input>;
  /** The current gaps, computed once and reused until region coverage changes (see gapAt). */
  private gapCache: GapCache | null = null;

  constructor(
    inputs: Input[],
    private readonly rules: Rule[],
    private readonly land: MultiPolygon,
    private readonly lakes: MultiPolygon[],
    private readonly admin1: Feature[] | undefined,
    private readonly options: ApplyRulesOptions,
  ) {
    this.inputs = new Map(inputs.map((i) => [i.id, i]));
  }

  async run(): Promise<CurationResult> {
    this.closeRings();
    await this.assignAndDrop();
    for (const [i, r] of this.each('splitParts')) await this.splitParts(i, r);
    for (const [i, r] of this.each('carve')) await this.carve(i, r);
    for (const [i, r] of this.each('subtract')) await this.subtract(i, r);
    for (const [i, r] of this.each('zone')) await this.zone(i, r);
    await this.clipToLand();
    await this.carveResidue();
    for (const [i, r] of this.each('assignGap')) await this.assignGap(i, r);
    await this.autoGaps();
    return this.finish();
  }

  // ---- helpers ----

  private each<K extends Rule['op']>(op: K): [number, RuleOf<K>][] {
    return this.rules.flatMap((r, i) => (r.op === op ? [[i, r as RuleOf<K>] as [number, RuleOf<K>]] : []));
  }

  private fail(i: number, message: string): never {
    throw new Error(`applyRules: rule ${i} (${this.rules[i]!.op}): ${message}`);
  }

  /** Runs `fn`, reporting any error it throws as an error of rule i. */
  private attempt<T>(i: number, fn: () => T): T {
    try {
      return fn();
    } catch (e) {
      this.fail(i, e instanceof Error ? e.message : String(e));
    }
  }

  private record(rule: number, op: string, detail: string, km2?: number, kind?: 'gap' | 'spur'): void {
    this.log.push({ rule, op, detail, ...(km2 === undefined ? {} : { areaKm2: km2 }), ...(kind === undefined ? {} : { kind }) });
  }

  private input(i: number, ohmRelation: number): Input {
    return this.inputs.get(ohmRelation) ?? this.fail(i, `relation ${ohmRelation} not found in the snapshot`);
  }

  /** The territory region of a polity, if it has geometry. */
  private territory(polity: PolityId): Work | undefined {
    const r = this.regions.get(territoryId(polity));
    return r && r.kind === 'territory' && !isEmpty(r.geometry) ? r : undefined;
  }

  private requireTerritory(i: number, polity: PolityId): Work {
    return this.territory(polity) ?? this.fail(i, `${polity} has no geometry`);
  }

  private setGeometry(i: number, region: Work, geometry: MultiPolygon, why: string): void {
    if (isEmpty(geometry)) this.fail(i, `${why} would leave ${region.id} with no territory`);
    region.geometry = geometry;
  }

  /** Adds geometry (and sources/notes) to a polity's territory, creating it if needed. */
  private async addToTerritory(i: number, polity: PolityId, geometry: MultiPolygon, extra: { sources: Iterable<SourceId>; note?: string; approximate: boolean }): Promise<Work> {
    const id = territoryId(polity);
    const existing = this.regions.get(id);
    if (existing && existing.kind !== 'territory') this.fail(i, `${id} is already a zone`);
    const region: Work = existing ?? {
      id,
      kind: 'territory',
      owner: polity,
      controller: polity,
      claims: [],
      approximate: false,
      sources: new Set(),
      notes: [],
      geometry: EMPTY,
    };
    region.geometry = isEmpty(region.geometry)
      ? geometry
      : (await unionByKey([
          { key: id, geometry: region.geometry },
          { key: id, geometry },
        ])).get(id)!;
    for (const s of extra.sources) region.sources.add(s);
    if (extra.note) region.notes.push(extra.note);
    region.approximate ||= extra.approximate;
    this.regions.set(id, region);
    return region;
  }

  private loadPolygons(i: number, file: string): MultiPolygon[] {
    if (!this.options.loadFile) this.fail(i, `${file} cannot be read: no options.loadFile was given`);
    const load = this.options.loadFile;
    const polys = this.attempt(i, () => polygonsOf(load(file), file));
    if (polys.length === 0) this.fail(i, `${file} holds no polygons`);
    return polys;
  }

  /** The polygons of the Natural Earth admin areas a rule names (admin-0 by ADM0_A3, admin-1 by adm1_code). */
  private adminMasks(i: number, r: AdminRef): MultiPolygon[] {
    const op = this.rules[i]!.op;
    const levels: [codes: string[] | undefined, features: Feature[] | undefined, key: string, what: string, missing: string][] = [
      [r.admin0, this.options.admin0, 'ADM0_A3', 'admin-0', `${op} needs admin0 features (options.admin0), but none were given`],
      [r.admin1, this.admin1, 'adm1_code', 'admin-1', `${op} needs admin1 features, but none were given`],
    ];
    const masks: MultiPolygon[] = [];
    for (const [codes, features, key, what, missing] of levels) {
      if (!codes) continue;
      if (!features) this.fail(i, missing);
      for (const code of codes) {
        const matches = features.filter((f) => f.properties?.[key] === code);
        if (matches.length === 0) this.fail(i, `${what} ${code} not found (matched on ${key})`);
        if (matches.length > 1) this.fail(i, `${what} ${code} matches ${matches.length} features`);
        const g = matches[0]!.geometry;
        masks.push(
          this.attempt(i, () => {
            assertLonLat(g, `${what} ${code}`);
            return toMultiPolygon(g, `${what} ${code}`);
          }),
        );
      }
    }
    return masks;
  }

  private regionGeometries(): { id: RegionId; geometry: MultiPolygon }[] {
    return [...this.regions.values()].map((r) => ({ id: r.id, geometry: r.geometry }));
  }

  /**
   * The gaps as they are now. They are computed once and reused: a rule that resolves a gap marks its
   * piece as taken (the piece then belongs to a region, which removes exactly that piece from the
   * gaps), and any other change to region coverage calls {@link invalidateGaps}.
   */
  private async currentGaps(): Promise<GapCache> {
    if (!this.gapCache) {
      const all = await findGaps(this.regionGeometries(), this.land, this.lakes);
      this.gapCache = { pieces: all.filter((p) => !isSliver(p)), taken: new Set(), slivers: all.filter(isSliver) };
    }
    return this.gapCache;
  }

  private invalidateGaps(): void {
    this.gapCache = null;
  }

  /** The current gap that contains `near` (not taken). */
  private async findGap(i: number, near: Pt): Promise<GapPiece> {
    const gaps = await this.currentGaps();
    return gaps.pieces.find((p) => !gaps.taken.has(p) && pointInPolygon(near, p.geometry.coordinates)) ?? this.fail(i, `no gap contains ${fmtPt(near)}`);
  }

  /** The current gap that contains `near`, taken and recorded as resolved by rule. */
  private async gapAt(i: number, near: Pt): Promise<GapPiece> {
    const piece = await this.findGap(i, near);
    (await this.currentGaps()).taken.add(piece);
    this.gaps.push({ near: piece.near, areaKm2: piece.areaKm2, resolved: 'rule' });
    return piece;
  }

  /** Rounds a region to the output grid, logging rings that collapse. */
  private round(r: Work): void {
    const c = canonicalize(r.geometry);
    if (c.droppedHoles + c.droppedPolygons > 0) {
      this.record(NOT_A_RULE, 'round', `${r.id}: ${c.droppedPolygons} polygon(s) and ${c.droppedHoles} hole(s) collapsed when rounded to ${OUTPUT_DECIMALS} decimals and were dropped`);
    }
    r.geometry = c.geometry;
  }

  // ---- 0. closeRings ----

  private closeRings(): void {
    const seen = new Set<number>();
    for (const [i, r] of this.each('closeRings')) {
      const input = this.input(i, r.ohmRelation);
      if (input.failure === null) this.fail(i, `relation ${r.ohmRelation} did not fail assembly; closeRings is not needed`);
      if (seen.has(r.ohmRelation)) this.fail(i, `relation ${r.ohmRelation} has more than one closeRings rule`);
      seen.add(r.ohmRelation);
      if (/without complete geometry/.test(input.failure)) {
        this.fail(i, `${label(input)} failed assembly because ${input.failure}; closeRings cannot repair missing ways, so drop it or fix it in OHM`);
      }
      const result = this.attempt(i, () => closeRings(input.lines, { maxGapKm: r.maxGapKm, maxSpurKm: r.maxSpurKm }, label(input)));
      input.geometry = result.geometry;
      input.repaired = true;
      const omitted = input.omittedWays.length > 0 ? `; ways left out of the linework: ${input.omittedWays.join(', ')}` : '';
      this.record(i, 'closeRings', `${label(input)}: assembly failed: ${input.failure}; ${input.lines.length} way(s) of linework${omitted}`);
      for (const t of result.trimmed) {
        const ways = `way${t.ways.length > 1 ? 's' : ''} ${t.ways.join(', ')}`;
        this.record(i, 'closeRings', `${label(input)}: removed dangling way of ${t.km.toFixed(3)} km from ${fmtPt(t.junction)} to ${fmtPt(t.free)} (${ways})`, undefined, 'spur');
      }
      for (const g of result.snapped) {
        this.record(i, 'closeRings', `${label(input)}: snapped a ${g.km.toFixed(3)} km gap between ${fmtPt(g.from)} and ${fmtPt(g.to)}`, undefined, 'gap');
      }
      this.record(
        i,
        'closeRings',
        `${label(input)}: polygonised into ${result.geometry.coordinates.length} polygon(s) from ${result.rings.length} ring(s)`,
        areaKm2(result.geometry),
      );
    }
  }

  // ---- 1. assign / drop ----

  private async assignAndDrop(): Promise<void> {
    const handled = new Map<number, number>();
    this.rules.forEach((r, i) => {
      if (r.op !== 'assign' && r.op !== 'drop') return;
      const input = this.input(i, r.ohmRelation);
      const prev = handled.get(input.id);
      if (prev !== undefined) this.fail(i, `${label(input)} is assigned or dropped more than once (rules ${prev} and ${i})`);
      handled.set(input.id, i);
    });
    const dropped = (input: Input): boolean => this.rules[handled.get(input.id) ?? -1]?.op === 'drop';
    for (const input of this.inputs.values()) {
      if (input.failure !== null && !input.repaired && !dropped(input)) {
        throw new Error(`applyRules: relation ${input.id} failed assembly; add closeRings or drop (${input.name}: ${input.failure})`);
      }
    }
    const missing = [...this.inputs.values()].filter((x) => !handled.has(x.id));
    if (missing.length > 0) {
      throw new Error(`applyRules: ${missing.length} relation(s) neither assigned nor dropped: ${missing.map((x) => `${x.id} (${x.name})`).join(', ')}`);
    }

    const byPolity = new Map<PolityId, { geometries: MultiPolygon[]; sources: Set<SourceId>; notes: string[] }>();
    for (const [i, r] of this.each('drop')) this.record(i, 'drop', `${label(this.input(i, r.ohmRelation))} dropped: ${r.reason}`);
    for (const [i, r] of this.each('assign')) {
      const input = this.input(i, r.ohmRelation);
      if (isEmpty(input.geometry)) this.fail(i, `${label(input)} has no polygon geometry`);
      const entry = byPolity.get(r.polity) ?? { geometries: [], sources: new Set(), notes: [] };
      entry.geometries.push(input.geometry);
      for (const s of r.sources) entry.sources.add(s);
      if (r.note) entry.notes.push(r.note);
      byPolity.set(r.polity, entry);
      this.record(i, 'assign', `${label(input)} → ${r.polity}`, areaKm2(input.geometry));
    }
    // Polities made of several relations are merged in one mapshaper call.
    const merged = await unionByKey(
      [...byPolity].filter(([, e]) => e.geometries.length > 1).flatMap(([polity, e]) => e.geometries.map((geometry) => ({ key: polity, geometry }))),
    );
    for (const [polity, e] of [...byPolity].sort(([a], [b]) => (a < b ? -1 : 1))) {
      const id = territoryId(polity);
      this.regions.set(id, {
        id,
        kind: 'territory',
        owner: polity,
        controller: polity,
        claims: [],
        approximate: false,
        sources: e.sources,
        notes: e.notes,
        geometry: merged.get(polity) ?? e.geometries[0]!,
      });
    }
  }

  // ---- 2. splitParts ----

  private async splitParts(i: number, r: RuleOf<'splitParts'>): Promise<void> {
    const src = this.requireTerritory(i, r.polity);
    const [x0, y0, x1, y1] = r.bbox;
    const inBox = (rings: Position[][]): boolean => {
      const [x, y] = polygonCentroid(rings);
      return x >= x0 && x <= x1 && y >= y0 && y <= y1;
    };
    const moved = src.geometry.coordinates.filter(inBox);
    const kept = src.geometry.coordinates.filter((p) => !inBox(p));
    if (moved.length === 0) this.fail(i, `no part of ${r.polity} has its centroid inside bbox ${JSON.stringify(r.bbox)}`);
    const movedGeometry: MultiPolygon = { type: 'MultiPolygon', coordinates: moved };
    this.setGeometry(i, src, { type: 'MultiPolygon', coordinates: kept }, 'splitParts');
    await this.addToTerritory(i, r.newPolity, movedGeometry, { sources: [...src.sources, ...r.sources], note: r.note, approximate: src.approximate });
    this.record(i, 'splitParts', `moved ${moved.length} part(s) of ${r.polity} to ${r.newPolity}`, areaKm2(movedGeometry));
  }

  // ---- 3. carve ----

  private async carve(i: number, r: RuleOf<'carve'>): Promise<void> {
    const from = this.requireTerritory(i, r.from);
    const masks = this.adminMasks(i, r);
    if (r.extraFile) masks.push(...this.loadPolygons(i, r.extraFile));
    const carved = (await clipEach([{ key: from.id, geometry: from.geometry }], masks)).get(from.id)!;
    if (isEmpty(carved)) this.fail(i, `the carve area does not intersect ${r.from}`);
    const rest = (await eraseEach([{ key: from.id, geometry: from.geometry }], masks)).get(from.id)!;
    this.setGeometry(i, from, rest, 'carve');
    // The carve line is an approximate boundary of both regions.
    from.approximate = true;
    from.notes.push(`${r.polity} carved out (${[fmtAdmin(r), r.extraFile ?? ''].filter(Boolean).join(' + ')}); the line is approximate`);
    await this.addToTerritory(i, r.polity, carved, { sources: [...from.sources, ...r.sources], note: r.note, approximate: true });
    this.record(i, 'carve', `carved ${r.polity} out of ${r.from} (${[fmtAdmin(r), r.extraFile ?? ''].filter(Boolean).join(' + ')})`, areaKm2(carved));
  }

  // ---- 4. subtract ----

  private async subtract(i: number, r: RuleOf<'subtract'>): Promise<void> {
    const from = this.requireTerritory(i, r.from);
    const minus = r.minus.map((p) => this.requireTerritory(i, p).geometry);
    const before = areaKm2(from.geometry);
    const rest = (await eraseEach([{ key: from.id, geometry: from.geometry }], minus)).get(from.id)!;
    this.setGeometry(i, from, rest, 'subtract');
    for (const s of r.sources ?? []) from.sources.add(s);
    this.record(i, 'subtract', `${r.from} minus ${r.minus.join(', ')}: ${r.reason}`, before - areaKm2(rest));
  }

  // ---- 5. zone ----

  private async zone(i: number, r: RuleOf<'zone'>): Promise<void> {
    if (this.regions.has(r.id)) this.fail(i, `region ${r.id} already exists`);
    let geometry: MultiPolygon;
    let approximate = false;
    const g = r.geometry;
    if ('overlapOf' in g) {
      const [a, b] = g.overlapOf.map((p) => this.requireTerritory(i, p)) as [Work, Work];
      geometry = (await clipEach([{ key: a.id, geometry: a.geometry }], [b.geometry])).get(a.id)!;
      if (isEmpty(geometry)) this.fail(i, `${g.overlapOf[0]} and ${g.overlapOf[1]} do not overlap`);
      const rest = await eraseEach(
        [a, b].map((x) => ({ key: x.id, geometry: x.geometry })),
        [geometry],
      );
      this.setGeometry(i, a, rest.get(a.id)!, 'zone');
      this.setGeometry(i, b, rest.get(b.id)!, 'zone');
      this.invalidateGaps();
      this.record(i, 'zone', `${r.id}: overlap of ${g.overlapOf.join(' and ')} removed from both`, areaKm2(geometry));
    } else if ('gapNear' in g && (g.admin0 || g.admin1)) {
      // Only the part of the gap inside the admin areas; the rest stays a gap for later rules.
      const piece = await this.findGap(i, g.gapNear);
      const whole: MultiPolygon = { type: 'MultiPolygon', coordinates: [piece.geometry.coordinates] };
      geometry = (await clipEach([{ key: r.id, geometry: whole }], this.adminMasks(i, g))).get(r.id)!;
      if (isEmpty(geometry)) this.fail(i, `the gap near ${fmtPt(g.gapNear)} does not intersect ${fmtAdmin(g)}`);
      approximate = true; // the admin line is a modern boundary
      const km2 = areaKm2(geometry);
      // Recorded at a point of the part taken (its largest polygon), with the area taken.
      const largest = geometry.coordinates.reduce((a, b) => (areaKm2({ type: 'MultiPolygon', coordinates: [b] }) > areaKm2({ type: 'MultiPolygon', coordinates: [a] }) ? b : a));
      const near = interiorPoint(largest);
      this.gaps.push({ near, areaKm2: km2, resolved: 'rule' });
      this.invalidateGaps();
      this.record(i, 'zone', `${r.id}: gap near ${fmtPt(near)} within ${fmtAdmin(g)}`, km2);
    } else if ('gapNear' in g) {
      const piece = await this.gapAt(i, g.gapNear);
      geometry = { type: 'MultiPolygon', coordinates: [piece.geometry.coordinates] };
      this.record(i, 'zone', `${r.id}: gap near ${fmtPt(piece.near)}`, piece.areaKm2);
    } else if ('from' in g) {
      // The part of one polity inside the admin areas; region coverage is unchanged, so are the gaps.
      const from = this.requireTerritory(i, g.from);
      const masks = this.adminMasks(i, g);
      geometry = (await clipEach([{ key: from.id, geometry: from.geometry }], masks)).get(from.id)!;
      if (isEmpty(geometry)) this.fail(i, `the admin area does not intersect ${g.from}`);
      const rest = (await eraseEach([{ key: from.id, geometry: from.geometry }], masks)).get(from.id)!;
      this.setGeometry(i, from, rest, 'zone');
      approximate = true;
      from.approximate = true; // the zone line is an approximate boundary of both
      from.notes.push(`${r.id} taken out (${fmtAdmin(g)}); the line is approximate`);
      this.record(i, 'zone', `${r.id}: ${fmtAdmin(g)} taken out of ${from.id}`, areaKm2(geometry));
    } else {
      const polys = this.loadPolygons(i, g.file);
      geometry = (await unionByKey(polys.map((p) => ({ key: r.id, geometry: p })))).get(r.id)!;
      approximate = true; // hand-drawn, not an OHM boundary
      this.invalidateGaps();
      this.record(i, 'zone', `${r.id}: from ${g.file}`, areaKm2(geometry));
      const box = bboxOf(geometry);
      const hit = [...this.regions.values()].filter((x) => bboxesIntersect(bboxOf(x.geometry), box));
      const rest = await eraseEach(
        hit.map((x) => ({ key: x.id, geometry: x.geometry })),
        [geometry],
      );
      for (const x of hit) {
        const removed = areaKm2(x.geometry) - areaKm2(rest.get(x.id)!);
        if (removed <= AREA_NOISE_KM2) continue;
        this.setGeometry(i, x, rest.get(x.id)!, 'zone');
        this.record(i, 'zone', `${r.id} taken out of ${x.id}`, removed);
      }
    }
    this.regions.set(r.id, {
      id: r.id,
      kind: r.kind,
      owner: r.owner,
      controller: r.controller,
      claims: [...r.claims],
      approximate,
      sources: new Set(r.sources),
      notes: [r.note],
      geometry,
    });
  }

  // ---- 6. clip to land, cut out lakes, round to the output grid ----

  private async clipToLand(): Promise<void> {
    const all = [...this.regions.values()];
    const clipped = await clipAndErase(
      all.map((r) => ({ key: r.id, geometry: r.geometry })),
      [this.land],
      this.lakes,
    );
    for (const r of all) {
      const g = clipped.get(r.id)!;
      if (isEmpty(g)) throw new Error(`applyRules: region ${r.id} has no land left after clipping to land and removing lakes`);
      const removed = areaKm2(r.geometry) - areaKm2(g);
      r.geometry = g;
      if (removed > AREA_NOISE_KM2) this.record(NOT_A_RULE, 'clip', `${r.id}: sea and lakes removed`, removed);
      // The gap steps see the geometry as it will be written, so gaps recomputed from the output agree.
      this.round(r);
      if (isEmpty(r.geometry)) throw new Error(`applyRules: region ${r.id} vanished when rounded to the output precision`);
    }
    this.invalidateGaps();
  }

  // ---- 6b. carve residue ----

  /**
   * Ruling R39. A carve by admin areas cuts along modern Natural Earth lines, which are not the OHM lines
   * and lack some islands that Natural Earth land has. After the clip to land, a part of the parent other
   * than its largest one goes to the carved polity when it lies within {@link RESIDUE_MAX_KM} of that
   * carve's admin areas and is nearer to them than to the `parentAdmin0` areas of the parent's carves.
   * With several carves from one parent, the nearest admin areas win (within {@link RESIDUE_TIE_KM}, the
   * earlier carve). Carves by a drawn file alone are left out.
   */
  private async carveResidue(): Promise<void> {
    const byParent = new Map<PolityId, [number, RuleOf<'carve'>][]>();
    for (const [i, r] of this.each('carve')) {
      if (r.admin0 === undefined && r.admin1 === undefined) continue;
      byParent.set(r.from, [...(byParent.get(r.from) ?? []), [i, r]]);
    }
    for (const [from, carves] of byParent) {
      const parent = this.territory(from);
      if (!parent || parent.geometry.coordinates.length < 2) continue;
      const areas = carves.map(([i, r]) => ({ i, polity: r.polity, masks: this.adminMasks(i, r) }));
      const keep = carves.flatMap(([i, r]) => (r.parentAdmin0 ? this.adminMasks(i, { admin0: r.parentAdmin0 }) : []));
      const parts = parent.geometry.coordinates;
      const sizes = parts.map((p) => areaKm2({ type: 'MultiPolygon', coordinates: [p] }));
      const largest = sizes.indexOf(Math.max(...sizes));
      const moved = new Map<number, { polity: PolityId; parts: Position[][][]; km: number }>();
      const kept: Position[][][] = [];
      parts.forEach((p, k) => {
        if (k === largest) return void kept.push(p);
        const d = areas.map((a) => polygonDistanceKm(p, a.masks, RESIDUE_MAX_KM));
        const min = Math.min(...d);
        if (min === Infinity || (keep.length > 0 && polygonDistanceKm(p, keep, RESIDUE_MAX_KM) <= min)) return void kept.push(p);
        const a = areas[d.findIndex((x) => x <= min + RESIDUE_TIE_KM)]!;
        const m = moved.get(a.i) ?? { polity: a.polity, parts: [], km: 0 };
        m.parts.push(p);
        m.km = Math.max(m.km, min);
        moved.set(a.i, m);
      });
      if (moved.size === 0) continue;
      this.setGeometry(carves[0]![0], parent, { type: 'MultiPolygon', coordinates: kept }, 'carve residue');
      for (const [i, m] of [...moved].sort((a, b) => a[0] - b[0])) {
        const target = this.requireTerritory(i, m.polity);
        const geometry: MultiPolygon = { type: 'MultiPolygon', coordinates: m.parts };
        target.geometry = (await unionByKey([
          { key: target.id, geometry: target.geometry },
          { key: target.id, geometry },
        ])).get(target.id)!;
        this.round(target);
        this.record(i, 'carveResidue', `${parent.id}: ${m.parts.length} detached part(s) within ${m.km.toFixed(1)} km of the carve area moved to ${target.id}`, areaKm2(geometry));
      }
      this.invalidateGaps();
    }
  }

  // ---- 7. assignGap ----

  private async assignGap(i: number, r: RuleOf<'assignGap'>): Promise<void> {
    const piece = await this.gapAt(i, r.near);
    const geometry: MultiPolygon = { type: 'MultiPolygon', coordinates: [piece.geometry.coordinates] };
    await this.addToTerritory(i, r.polity, geometry, { sources: r.sources, note: r.note, approximate: false });
    this.record(i, 'assignGap', `gap near ${fmtPt(piece.near)} → ${r.polity}`, piece.areaKm2);
  }

  // ---- 8. auto gaps ----

  private async autoGaps(): Promise<void> {
    const gaps = await this.currentGaps();
    const pieces = gaps.pieces.filter((p) => !gaps.taken.has(p));
    if (gaps.slivers.length > 0) {
      const widest = gaps.slivers.reduce((a, b) => (b.widthM > a.widthM ? b : a));
      const total = gaps.slivers.reduce((a, p) => a + p.areaKm2, 0);
      this.record(
        NOT_A_RULE,
        'gap',
        `${gaps.slivers.length} sliver(s) left as they are (under ${SLIVER_MAX_AREA_KM2} km², at most ${SLIVER_MAX_WIDTH_M} m wide by 2·area/perimeter, touching a region); widest ${widest.widthM.toFixed(2)} m near ${fmtPt(widest.near)}`,
        total,
      );
    }
    const merges: { key: RegionId; geometry: MultiPolygon }[] = [];
    for (const p of pieces) {
      const resolved = autoResolution(p);
      this.gaps.push({ near: p.near, areaKm2: p.areaKm2, resolved });
      if (resolved === 'auto') {
        const target = p.touches[0]!;
        merges.push({ key: target, geometry: { type: 'MultiPolygon', coordinates: [p.geometry.coordinates] } });
        this.record(NOT_A_RULE, 'autoGap', `gap near ${fmtPt(p.near)} merged into ${target}`, p.areaKm2);
      } else {
        const touching = p.touches.length > 0 ? `touching ${p.touches.join(', ')}` : 'touching no region';
        this.record(NOT_A_RULE, 'gap', `unresolved gap near ${fmtPt(p.near)}, ${touching}`, p.areaKm2);
      }
    }
    const targets = [...new Set(merges.map((m) => m.key))];
    const union = await unionByKey([...targets.map((id) => ({ key: id, geometry: this.regions.get(id)!.geometry })), ...merges]);
    for (const id of targets) this.regions.get(id)!.geometry = union.get(id)!;
    this.invalidateGaps();
  }

  // ---- 9. output and overlap check ----

  private async finish(): Promise<CurationResult> {
    const regions: CuratedRegion[] = [];
    for (const r of [...this.regions.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
      this.round(r);
      const geometry = r.geometry;
      if (isEmpty(geometry)) throw new Error(`applyRules: region ${r.id} vanished when rounded to the output precision`);
      // Every hole must lie inside its own outer ring (review P-1).
      assertHolesInside(geometry, `applyRules: region ${r.id}`);
      const data: RegionData = {
        id: r.id,
        kind: r.kind,
        owner: r.owner,
        controller: r.controller,
        claims: r.claims,
        boundaryBasis: r.approximate ? 'approximate' : 'historical',
        sources: [...r.sources].sort(),
        ...(r.notes.length > 0 ? { note: r.notes.join('; ') } : {}),
      };
      regions.push({ type: 'Feature', id: r.id, properties: regionDataSchema.parse(data), geometry });
    }
    const overlaps = await findOverlaps(regions.map((r) => ({ id: r.properties.id, geometry: r.geometry })));
    const gaps = [...this.gaps].sort((a, b) => a.near[0] - b.near[0] || a.near[1] - b.near[1]);
    return { regions, log: this.log, gaps, overlaps };
  }
}

/**
 * Applies `rules` (validated with the zod schema in rules/schema.ts) to the snapshot `features`.
 * `land` is clipped to and `lakes` cut out in step 6; `admin1` (Natural Earth admin-1, matched on
 * `adm1_code`) and `options.admin0` (admin-0, matched on `ADM0_A3`) are needed only by rules that
 * name admin areas (`carve`, and zones `from` a polity or `gapNear` with admin codes). Throws on any
 * invalid rule or reference.
 */
export async function applyRules(
  features: Feature[],
  rules: Rule[],
  land: Feature,
  lakes: Feature[],
  admin1?: Feature[],
  options: ApplyRulesOptions = {},
): Promise<CurationResult> {
  let parsed: Rule[];
  try {
    parsed = parseRules(rules);
  } catch (e) {
    throw new Error(`applyRules: ${e instanceof Error ? e.message : String(e)}`);
  }
  assertLonLat(land.geometry, 'applyRules: land');
  lakes.forEach((l, n) => assertLonLat(l.geometry, `applyRules: lake ${n}`));
  const landGeometry = toMultiPolygon(land.geometry, 'applyRules: land');
  const lakeGeometries = lakes.map((l, n) => toMultiPolygon(l.geometry, `applyRules: lake ${n}`));
  return new Curation(readInputs(features), parsed, landGeometry, lakeGeometries, admin1, options).run();
}

