import type { PolityId } from '../../content/schema';

/** Polities whose land covers less than this many projected px² (at zoom 1) get a marker. */
export const MARKER_AREA_PX = 12;
/** Marker radius in screen pixels, constant at every zoom level. */
export const MARKER_RADIUS_PX = 4;

export function needsMarker(projectedAreaPx: number): boolean {
  return projectedAreaPx < MARKER_AREA_PX;
}

export type MarkerRegion = { id: string; owner: PolityId | null; area: number; centroid: [number, number] };
export type Marker = { polity: PolityId; x: number; y: number };

/**
 * Markers for every polity whose owned regions together cover less than MARKER_AREA_PX: at its
 * projected capital, else at the centroid of its largest region. A polity with no region is marked
 * only when its capital is known. Output follows `polityIds` order.
 */
export function computeMarkers(input: {
  polityIds: PolityId[];
  regions: MarkerRegion[];
  capitals: Record<PolityId, { lon: number; lat: number } | null | undefined>;
  project: (lon: number, lat: number) => [number, number] | null;
}): Marker[] {
  const area = new Map<PolityId, number>();
  const largest = new Map<PolityId, MarkerRegion>();
  for (const r of input.regions) {
    if (r.owner === null) continue;
    area.set(r.owner, (area.get(r.owner) ?? 0) + r.area);
    const best = largest.get(r.owner);
    if (!best || r.area > best.area) largest.set(r.owner, r);
  }
  const markers: Marker[] = [];
  for (const polity of input.polityIds) {
    if (!needsMarker(area.get(polity) ?? 0)) continue;
    const capital = Object.hasOwn(input.capitals, polity) ? input.capitals[polity] : undefined;
    const at = (capital ? input.project(capital.lon, capital.lat) : null) ?? largest.get(polity)?.centroid ?? null;
    if (at && Number.isFinite(at[0]) && Number.isFinite(at[1])) markers.push({ polity, x: at[0], y: at[1] });
  }
  return markers;
}
