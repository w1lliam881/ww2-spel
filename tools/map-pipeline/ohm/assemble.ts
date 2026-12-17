/**
 * Assembles OpenHistoricalMap boundary relations (Overpass JSON from `out geom`) into GeoJSON polygons.
 *
 * Each relation is converted on its own with osmtogeojson, so one broken relation cannot affect
 * another and shared border ways are simply duplicated per relation. A relation is reported in
 * `failed` (and produces no feature) when:
 * - it has no `outer` way members, or a member way has no complete geometry;
 * - an endpoint of its outer/inner ways is used an odd number of times (a dangling way end);
 * - osmtogeojson builds no polygon, or reports it tainted;
 * - any assembled ring is not closed;
 * - an outer/inner member way does not appear in any output ring. osmtogeojson silently drops rings
 *   with fewer than four points and inner rings outside every outer ring, so this check catches them.
 * Members that assembly ignores (ways with roles other than outer/inner/empty, relation members) are
 * reported in `warnings`; label and admin_centre nodes are expected and not reported.
 * Like osmtogeojson, a way with an empty role is treated as outer.
 *
 * A failed relation is not dropped (ruling R24): it is also returned in `linework`, as a
 * MultiLineString of its raw way geometry with `assemblyFailed: true` and the reason, so the curation
 * rules can repair it (`closeRings`) or drop it explicitly. The linework holds each outer/inner/empty
 * role way with complete geometry once (by way id, in member order); a relation with no such ways
 * contributes all its ways with complete geometry instead. The ids of the ways left out are
 * recorded in `omittedWays`.
 */
import type { Feature, MultiLineString, MultiPolygon, Polygon, Position } from 'geojson';
import osmtogeojson from 'osmtogeojson';
import { isValidOn } from './dates';

export type AssemblyFailure = { id: number; name: string; reason: string };
export type AssemblyWarning = { id: number; name: string; message: string };

export type OhmFeatureProperties = {
  ohmRelation: number;
  name: string | null;
  nameEn: string | null;
  startDate: string | null;
  endDate: string | null;
  ambiguousDate: boolean;
};

/**
 * Properties of a relation kept as raw linework because assembly failed. `omittedWays` lists the
 * way ids left out of the linework (no complete geometry, or a non-ring role while ring-role ways
 * exist), ascending; it is absent when no way was left out.
 */
export type OhmLineworkProperties = OhmFeatureProperties & { assemblyFailed: true; assemblyFailure: string; omittedWays?: number[] };

type Point = { lat: number; lon: number };
type Member = { type: string; ref: number; role?: string; geometry?: (Point | null)[] };
type Relation = { type: 'relation'; id: number; tags?: Record<string, string>; members?: Member[] };

function relationsOf(overpassJson: unknown): Relation[] {
  if (typeof overpassJson !== 'object' || overpassJson === null || !Array.isArray((overpassJson as { elements?: unknown }).elements)) {
    throw new Error('assembleRelations: expected an Overpass JSON document with an elements array');
  }
  const elements = (overpassJson as { elements: unknown[] }).elements;
  return elements
    .filter((e): e is Relation => typeof e === 'object' && e !== null && (e as { type?: unknown }).type === 'relation' && typeof (e as { id?: unknown }).id === 'number')
    .sort((a, b) => a.id - b.id);
}

const isClosed = (ring: Position[]): boolean => {
  const first = ring[0];
  const last = ring[ring.length - 1];
  return ring.length >= 4 && first !== undefined && last !== undefined && first[0] === last[0] && first[1] === last[1];
};

const ringRole = (m: Member): boolean => m.type === 'way' && (m.role === 'outer' || m.role === 'inner' || m.role === undefined || m.role === '');
const pointKey = (lon: number, lat: number): string => `${lon},${lat}`;

/** Members assembly does not use: non-ring way roles and relation members. Nodes are ignored. */
function ignoredMembers(members: Member[]): Member[] {
  return members.filter((m) => (m.type === 'way' && !ringRole(m)) || m.type === 'relation');
}

function roleSummary(members: Member[]): string {
  const counts = new Map<string, number>();
  for (const m of members) {
    const k = `${m.type}:${m.role === undefined || m.role === '' ? '(empty)' : m.role}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, n]) => `${k}×${n}`)
    .join(', ');
}

/** The way's points if it has at least two and none is missing, else null. */
const completeGeometry = (m: Member): Point[] | null =>
  Array.isArray(m.geometry) && m.geometry.length >= 2 && m.geometry.every((p) => p !== null) ? (m.geometry as Point[]) : null;

/** The raw linework of a relation (see the module comment) and the ids of the ways left out. */
function lineworkOf(members: Member[]): { geometry: MultiLineString; omittedWays: number[] } {
  const ways = members.filter((m) => m.type === 'way');
  const ringWays = ways.filter(ringRole);
  const seen = new Set<number>();
  const coordinates: Position[][] = [];
  for (const m of ringWays.length > 0 ? ringWays : ways) {
    const points = completeGeometry(m);
    if (seen.has(m.ref) || points === null) continue;
    seen.add(m.ref);
    coordinates.push(points.map((p) => [p.lon, p.lat]));
  }
  const omittedWays = [...new Set(ways.map((m) => m.ref).filter((ref) => !seen.has(ref)))].sort((a, b) => a - b);
  return { geometry: { type: 'MultiLineString', coordinates }, omittedWays };
}

/** Returns a reason the relation cannot be assembled, or the polygon geometry. */
function assembleOne(rel: Relation): { reason: string } | { geometry: Polygon | MultiPolygon } {
  const members = rel.members ?? [];
  if (members.length === 0) return { reason: 'relation has no members' };
  const ways = members.filter((m) => m.type === 'way');
  if (!ways.some((m) => m.role === 'outer')) return { reason: `no outer-role way members (members: ${roleSummary(members)})` };
  const bare = ways.filter((m) => !Array.isArray(m.geometry) || m.geometry.length === 0 || m.geometry.some((p) => p === null));
  if (bare.length > 0) return { reason: `member way(s) without complete geometry: ${bare.map((m) => m.ref).join(', ')}` };
  // Geometry completeness was checked above, so every point is non-null here.
  const ringWays = ways.filter(ringRole).map((m) => ({ ref: m.ref, geometry: (m.geometry ?? []).filter((p): p is Point => p !== null) }));

  // Every way end must meet an even number of way ends, or some ring cannot close.
  const degree = new Map<string, number>();
  for (const w of ringWays) {
    for (const p of [w.geometry[0]!, w.geometry[w.geometry.length - 1]!]) {
      const k = pointKey(p.lon, p.lat);
      degree.set(k, (degree.get(k) ?? 0) + 1);
    }
  }
  const dangling = [...degree.values()].filter((n) => n % 2 === 1).length;
  if (dangling > 0) return { reason: `unclosed ring(s): ${dangling} dangling way end(s) among the outer/inner ways` };

  // osmtogeojson rewrites member refs in place, so give it a private copy.
  const fc = osmtogeojson({ elements: [structuredClone(rel)] }, { flatProperties: false });
  const feature = fc.features.find((f) => f.id === `relation/${rel.id}`);
  const geometry = feature?.geometry;
  if (!feature || !geometry || (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon')) {
    return { reason: 'osmtogeojson built no polygon from the outer/inner ways' };
  }
  if ((feature.properties as { tainted?: boolean } | null)?.tainted) return { reason: 'assembled polygon is tainted (missing member geometry)' };
  const rings = geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat();
  const open = rings.filter((r) => !isClosed(r)).length;
  if (open > 0) return { reason: `unclosed ring(s): ${open} of ${rings.length} rings do not close` };

  // Every outer/inner way must survive into some ring (osmtogeojson drops short and orphan rings).
  const output = new Set<string>();
  for (const ring of rings) for (const [lon, lat] of ring) output.add(pointKey(lon!, lat!));
  const unused = ringWays.filter((w) => !w.geometry.every((p) => output.has(pointKey(p.lon, p.lat))));
  if (unused.length > 0) {
    const ids = [...new Set(unused.map((w) => w.ref))].sort((a, b) => a - b);
    return { reason: `${ids.length} member way(s) not used in any ring: ${ids.join(', ')}` };
  }
  return { geometry };
}

/**
 * Converts every relation in an Overpass `out geom` response. Features are sorted by relation id.
 * `opts.isoDay` (YYYY-MM-DD) sets `ambiguousDate` from the relation's dates; without it the flag is false.
 */
export function assembleRelations(
  overpassJson: unknown,
  opts: { isoDay?: string } = {},
): {
  features: Feature<Polygon | MultiPolygon, OhmFeatureProperties>[];
  linework: Feature<MultiLineString, OhmLineworkProperties>[];
  failed: AssemblyFailure[];
  warnings: AssemblyWarning[];
} {
  const features: Feature<Polygon | MultiPolygon, OhmFeatureProperties>[] = [];
  const linework: Feature<MultiLineString, OhmLineworkProperties>[] = [];
  const failed: AssemblyFailure[] = [];
  const warnings: AssemblyWarning[] = [];
  for (const rel of relationsOf(overpassJson)) {
    const tags = rel.tags ?? {};
    const ignored = ignoredMembers(rel.members ?? []);
    if (ignored.length > 0) warnings.push({ id: rel.id, name: tags['name'] ?? '', message: `members ignored by assembly: ${roleSummary(ignored)}` });
    const properties: OhmFeatureProperties = {
      ohmRelation: rel.id,
      name: tags['name'] ?? null,
      nameEn: tags['name:en'] ?? null,
      startDate: tags['start_date'] ?? null,
      endDate: tags['end_date'] ?? null,
      ambiguousDate: opts.isoDay === undefined ? false : isValidOn(tags, opts.isoDay).ambiguous,
    };
    const result = assembleOne(rel);
    if ('reason' in result) {
      failed.push({ id: rel.id, name: tags['name'] ?? '', reason: result.reason });
      const { geometry, omittedWays } = lineworkOf(rel.members ?? []);
      linework.push({
        type: 'Feature',
        properties: { ...properties, assemblyFailed: true, assemblyFailure: result.reason, ...(omittedWays.length > 0 ? { omittedWays } : {}) },
        geometry,
      });
      continue;
    }
    features.push({ type: 'Feature', properties, geometry: result.geometry });
  }
  return { features, linework, failed, warnings };
}
