/**
 * Topology-preserving simplification of the assembled OHM features with mapshaper.
 *
 * All features are imported as one layer, so mapshaper builds a shared arc topology first and every
 * shared border is simplified once, identically for both neighbours. Douglas–Peucker at a 100 m
 * tolerance (mapshaper measures `interval` in metres for unprojected lon/lat data); `keep-shapes`
 * stops small islands and microstates from vanishing. The TopoJSON output is quantised on a
 * 0.0001° grid, i.e. coordinates rounded to 4 decimals and delta-encoded.
 */
import type { FeatureCollection } from 'geojson';
import mapshaper from 'mapshaper';
import { stableStringify } from '../stable';

export const SIMPLIFY_INPUT = 'ohm.json';
export const SIMPLIFY_OUTPUT = 'snapshot.topo.json';
export const SIMPLIFY_COMMAND = `-i ${SIMPLIFY_INPUT} name=ohm -simplify dp interval=100 keep-shapes -o ${SIMPLIFY_OUTPUT} format=topojson precision=0.0001`;

/** Runs {@link SIMPLIFY_COMMAND} and returns the TopoJSON text with object keys in sorted order. */
export async function simplifyToTopoJSON(collection: FeatureCollection): Promise<string> {
  // mapshaper may annotate its input, so it gets its own copy.
  const output = await mapshaper.applyCommands(`-quiet ${SIMPLIFY_COMMAND}`, { [SIMPLIFY_INPUT]: structuredClone(collection) });
  const content = output[SIMPLIFY_OUTPUT];
  if (content === undefined) throw new Error(`mapshaper produced no ${SIMPLIFY_OUTPUT} (got: ${Object.keys(output).join(', ')})`);
  return stableStringify(JSON.parse(content.toString()));
}
