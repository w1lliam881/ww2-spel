/**
 * Assembles OpenHistoricalMap boundary relations (Overpass JSON from `out geom`) into GeoJSON polygons.
 *
 * Each relation is converted on its own with osmtogeojson, so one broken relation cannot affect
 * another and shared border ways are simply duplicated per relation. A relation is reported in
 * `failed` (and produces no feature) when it has no `outer` way members, when a member way has no
 * geometry, when osmtogeojson builds no polygon, or when any assembled ring is not closed.
 */
import type { Feature, MultiPolygon, Polygon, Position } from 'geojson';
import osmtogeojson from 'osmtogeojson';
import { isValidOn } from './dates';

export type AssemblyFailure = { id: number; name: string; reason: string };

export type OhmFeatureProperties = {
  ohmRelation: number;
  name: string | null;
  nameEn: string | null;
  startDate: string | null;
  endDate: string | null;
  ambiguousDate: boolean;
};

type Member = { type: string; ref: number; role?: string; geometry?: unknown[] };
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

/** Returns a reason the relation cannot be assembled, or the polygon geometry. */
function assembleOne(rel: Relation): { reason: string } | { geometry: Polygon | MultiPolygon } {
  const members = rel.members ?? [];
  if (members.length === 0) return { reason: 'relation has no members' };
  const ways = members.filter((m) => m.type === 'way');
  if (!ways.some((m) => m.role === 'outer')) return { reason: `no outer-role way members (members: ${roleSummary(members)})` };
  const bare = ways.filter((m) => !Array.isArray(m.geometry) || m.geometry.length === 0 || m.geometry.some((p) => p === null));
  if (bare.length > 0) return { reason: `member way(s) without complete geometry: ${bare.map((m) => m.ref).join(', ')}` };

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
  return { geometry };
}

/**
 * Converts every relation in an Overpass `out geom` response. Features are sorted by relation id.
 * `opts.isoDay` (YYYY-MM-DD) sets `ambiguousDate` from the relation's dates; without it the flag is false.
 */
export function assembleRelations(
  overpassJson: unknown,
  opts: { isoDay?: string } = {},
): { features: Feature<Polygon | MultiPolygon, OhmFeatureProperties>[]; failed: AssemblyFailure[] } {
  const features: Feature<Polygon | MultiPolygon, OhmFeatureProperties>[] = [];
  const failed: AssemblyFailure[] = [];
  for (const rel of relationsOf(overpassJson)) {
    const tags = rel.tags ?? {};
    const result = assembleOne(rel);
    if ('reason' in result) {
      failed.push({ id: rel.id, name: tags['name'] ?? '', reason: result.reason });
      continue;
    }
    features.push({
      type: 'Feature',
      properties: {
        ohmRelation: rel.id,
        name: tags['name'] ?? null,
        nameEn: tags['name:en'] ?? null,
        startDate: tags['start_date'] ?? null,
        endDate: tags['end_date'] ?? null,
        ambiguousDate: opts.isoDay === undefined ? false : isValidOn(tags, opts.isoDay).ambiguous,
      },
      geometry: result.geometry,
    });
  }
  return { features, failed };
}
