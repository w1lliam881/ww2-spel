/**
 * Reads the pinned OHM snapshot written by fetch-ohm (see simplify.ts): TopoJSON with the object
 * `ohm` (assembled polygons) and the object `ohmFailed` (linework of relations that failed assembly,
 * with `assemblyFailed: true`; ruling R24).
 */
import type { Feature } from 'geojson';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';

export const SNAPSHOT_POLYGONS = 'ohm';
export const SNAPSHOT_LINEWORK = 'ohmFailed';

/** Every snapshot feature, polygons and failed linework together, sorted by `ohmRelation`. */
export function snapshotFeatures(topology: Topology): Feature[] {
  const out: Feature[] = [];
  for (const name of [SNAPSHOT_POLYGONS, SNAPSHOT_LINEWORK]) {
    const object = topology.objects[name] as GeometryCollection | undefined;
    if (!object) throw new Error(`snapshot has no "${name}" object (objects: ${Object.keys(topology.objects).join(', ')})`);
    out.push(...feature(topology, object).features);
  }
  const relation = (f: Feature): number => Number(f.properties?.['ohmRelation']);
  return out.sort((a, b) => relation(a) - relation(b));
}
