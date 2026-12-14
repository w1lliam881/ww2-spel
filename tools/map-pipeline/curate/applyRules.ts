/**
 * The curation engine: applies a validated rule list to the OHM snapshot features and returns game
 * regions, a log of every change, the gaps and the overlaps. Pure and offline: files named by rules
 * are read through `options.loadFile`, and the output depends only on the inputs.
 *
 * Fixed order of operations (rules of one kind run in rule-list order):
 *   0. closeRings  (ruling R24: polygonise relations that failed assembly)
 *   1. assign / drop  — every input relation must be assigned or dropped, else this throws
 *   2. splitParts   3. carve   4. subtract   5. zone
 *   6. clip every region to land and cut out lakes
 *   7. assignGap    8. auto gaps    9. overlap check (on the final, rounded geometry)
 *
 * Region ids: `R_<POLITY>` for territories, the rule's id for zones. Output regions are sorted by id
 * and canonical (see planar.ts `canonicalMultiPolygon`: 6 decimals, outer rings clockwise).
 * Log entries carry the index of the rule in the input list, or {@link NOT_A_RULE} for steps 6 and 8.
 */
import type { Feature, GeoJSON, MultiPolygon, Position } from 'geojson';
import type { SourceId } from '../../../src/content/schema/fact';
import type { PolityId } from '../../../src/content/schema/polity';
import { regionDataSchema, type RegionData, type RegionId } from '../../../src/content/schema/region';
import { parseRules, type Rule } from '../rules/schema';
import { areaKm2 } from './area';
import { closeRings } from './closeRings';
import { autoResolution, findGaps, type Gap, type GapPiece } from './gaps';
import { clipAndErase, clipEach, eraseEach, unionByKey } from './geometry';
import { findOverlaps, type Overlap } from './overlaps';
import { bboxesIntersect, bboxOf, canonicalMultiPolygon, EMPTY, isEmpty, pointInPolygon, polygonCentroid, toMultiPolygon, type Pt } from './planar';

export type { Gap } from './gaps';
export type { Overlap } from './overlaps';
export type CuratedRegion = Feature<MultiPolygon, RegionData>;
export type CurationLog = { rule: number; op: string; detail: string; areaKm2?: number }[];
export type CurationResult = { regions: CuratedRegion[]; log: CurationLog; gaps: Gap[]; overlaps: Overlap[] };
export type ApplyRulesOptions = {
  /** Returns the GeoJSON of a file named by a rule (`zone` geometry.file, `carve` extraFile). */
  loadFile?: (file: string) => GeoJSON;
};

/** The `rule` of log entries written by pipeline steps rather than rules (clip, auto gaps). */
export const NOT_A_RULE = -1;

type Input = { id: number; name: string; failure: string | null; repaired: boolean; geometry: MultiPolygon; lines: Position[][] };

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

const territoryId = (polity: PolityId): RegionId => `R_${polity}`;
const fmtPt = (p: readonly number[]): string => `[${p[0]}, ${p[1]}]`;
const label = (i: Input): string => `relation ${i.id} (${i.name})`;

function readInputs(features: Feature[]): Input[] {
  const byId = new Map<number, Input>();
  features.forEach((f, n) => {
    const p = f.properties ?? {};
    const id = p['ohmRelation'];
    if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) throw new Error(`applyRules: input feature ${n} has no valid ohmRelation`);
    if (byId.has(id)) throw new Error(`applyRules: relation ${id} appears more than once in the input`);
    const name = typeof p['name'] === 'string' ? p['name'] : '';
    if (p['assemblyFailed'] === true) {
      const g = f.geometry;
      const lines = g === null ? [] : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : null;
      if (lines === null) throw new Error(`applyRules: relation ${id} failed assembly but has ${g?.type} geometry, not linework`);
      byId.set(id, { id, name, failure: String(p['assemblyFailure'] ?? 'assembly failed'), repaired: false, geometry: EMPTY, lines });
    } else {
      byId.set(id, { id, name, failure: null, repaired: false, geometry: toMultiPolygon(f.geometry, `applyRules: relation ${id}`), lines: [] });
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

  private record(rule: number, op: string, detail: string, km2?: number): void {
    this.log.push(km2 === undefined ? { rule, op, detail } : { rule, op, detail, areaKm2: km2 });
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
    const polys = polygonsOf(this.options.loadFile(file), `${file}`);
    if (polys.length === 0) this.fail(i, `${file} holds no polygons`);
    return polys;
  }

  private regionGeometries(): { id: RegionId; geometry: MultiPolygon }[] {
    return [...this.regions.values()].map((r) => ({ id: r.id, geometry: r.geometry }));
  }

  /** The current gap that contains `near`, recorded as resolved by rule. */
  private async gapAt(i: number, near: Pt): Promise<GapPiece> {
    const pieces = await findGaps(this.regionGeometries(), this.land, this.lakes);
    const piece = pieces.find((p) => pointInPolygon(near, p.geometry.coordinates)) ?? this.fail(i, `no gap contains ${fmtPt(near)}`);
    this.gaps.push({ near: piece.near, areaKm2: piece.areaKm2, resolved: 'rule' });
    return piece;
  }

  // ---- 0. closeRings ----

  private closeRings(): void {
    const seen = new Set<number>();
    for (const [i, r] of this.each('closeRings')) {
      const input = this.input(i, r.ohmRelation);
      if (input.failure === null) this.fail(i, `relation ${r.ohmRelation} did not fail assembly; closeRings is not needed`);
      if (seen.has(r.ohmRelation)) this.fail(i, `relation ${r.ohmRelation} has more than one closeRings rule`);
      seen.add(r.ohmRelation);
      let result: ReturnType<typeof closeRings>;
      try {
        result = closeRings(input.lines, r.maxGapKm, label(input));
      } catch (e) {
        this.fail(i, e instanceof Error ? e.message : String(e));
      }
      input.geometry = result.geometry;
      input.repaired = true;
      for (const g of result.snapped) {
        this.record(i, 'closeRings', `${label(input)}: snapped a ${g.km.toFixed(3)} km gap between ${fmtPt(g.from)} and ${fmtPt(g.to)}`);
      }
      if (result.degenerateRings > 0) this.record(i, 'closeRings', `${label(input)}: dropped ${result.degenerateRings} ring(s) with no area (dangling ways)`);
      if (result.snapped.length === 0) this.record(i, 'closeRings', `${label(input)}: rings closed without snapping`);
      this.record(i, 'closeRings', `${label(input)}: polygonised into ${result.geometry.coordinates.length} polygon(s)`, areaKm2(result.geometry));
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
    await this.addToTerritory(i, r.newPolity, movedGeometry, { sources: [...src.sources, ...r.sources], approximate: src.approximate });
    this.record(i, 'splitParts', `moved ${moved.length} part(s) of ${r.polity} to ${r.newPolity}`, areaKm2(movedGeometry));
  }

  // ---- 3. carve ----

  private async carve(i: number, r: RuleOf<'carve'>): Promise<void> {
    const from = this.requireTerritory(i, r.from);
    if (!this.admin1) this.fail(i, 'carve needs admin1 features, but none were given');
    const masks: MultiPolygon[] = [];
    for (const code of r.admin1) {
      const matches = this.admin1.filter((f) => f.properties?.['adm1_code'] === code);
      if (matches.length === 0) this.fail(i, `admin-1 ${code} not found (matched on adm1_code)`);
      if (matches.length > 1) this.fail(i, `admin-1 ${code} matches ${matches.length} features`);
      masks.push(toMultiPolygon(matches[0]!.geometry, `admin-1 ${code}`));
    }
    if (r.extraFile) masks.push(...this.loadPolygons(i, r.extraFile));
    const carved = (await clipEach([{ key: from.id, geometry: from.geometry }], masks)).get(from.id)!;
    if (isEmpty(carved)) this.fail(i, `the carve area does not intersect ${r.from}`);
    const rest = (await eraseEach([{ key: from.id, geometry: from.geometry }], masks)).get(from.id)!;
    this.setGeometry(i, from, rest, 'carve');
    // The carve line is an approximate boundary of both regions.
    from.approximate = true;
    await this.addToTerritory(i, r.polity, carved, { sources: [...from.sources, ...r.sources], note: r.note, approximate: true });
    this.record(i, 'carve', `carved ${r.polity} out of ${r.from} (admin-1 ${r.admin1.join(', ')}${r.extraFile ? ` + ${r.extraFile}` : ''})`, areaKm2(carved));
  }

  // ---- 4. subtract ----

  private async subtract(i: number, r: RuleOf<'subtract'>): Promise<void> {
    const from = this.requireTerritory(i, r.from);
    const minus = r.minus.map((p) => this.requireTerritory(i, p).geometry);
    const before = areaKm2(from.geometry);
    const rest = (await eraseEach([{ key: from.id, geometry: from.geometry }], minus)).get(from.id)!;
    this.setGeometry(i, from, rest, 'subtract');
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
      this.record(i, 'zone', `${r.id}: overlap of ${g.overlapOf.join(' and ')} removed from both`, areaKm2(geometry));
    } else if ('gapNear' in g) {
      const piece = await this.gapAt(i, g.gapNear);
      geometry = { type: 'MultiPolygon', coordinates: [piece.geometry.coordinates] };
      this.record(i, 'zone', `${r.id}: gap near ${fmtPt(piece.near)}`, piece.areaKm2);
    } else {
      const polys = this.loadPolygons(i, g.file);
      geometry = (await unionByKey(polys.map((p) => ({ key: r.id, geometry: p })))).get(r.id)!;
      approximate = true; // hand-drawn, not an OHM boundary
      this.record(i, 'zone', `${r.id}: from ${g.file}`, areaKm2(geometry));
      const box = bboxOf(geometry);
      const hit = [...this.regions.values()].filter((x) => bboxesIntersect(bboxOf(x.geometry), box));
      const rest = await eraseEach(
        hit.map((x) => ({ key: x.id, geometry: x.geometry })),
        [geometry],
      );
      for (const x of hit) {
        const removed = areaKm2(x.geometry) - areaKm2(rest.get(x.id)!);
        if (removed <= 0) continue;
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

  // ---- 6. clip to land, cut out lakes ----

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
      if (removed > 0) this.record(NOT_A_RULE, 'clip', `${r.id}: sea and lakes removed`, removed);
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
    const pieces = await findGaps(this.regionGeometries(), this.land, this.lakes);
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
  }

  // ---- 9. output and overlap check ----

  private async finish(): Promise<CurationResult> {
    const regions: CuratedRegion[] = [];
    for (const r of [...this.regions.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
      const geometry = canonicalMultiPolygon(r.geometry);
      if (isEmpty(geometry)) throw new Error(`applyRules: region ${r.id} vanished when rounded to the output precision`);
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
 * `adm1_code`) is needed only by `carve`. Throws on any invalid rule or reference.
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
  const landGeometry = toMultiPolygon(land.geometry, 'applyRules: land');
  const lakeGeometries = lakes.map((l, n) => toMultiPolygon(l.geometry, `applyRules: lake ${n}`));
  return new Curation(readInputs(features), parsed, landGeometry, lakeGeometries, admin1, options).run();
}

