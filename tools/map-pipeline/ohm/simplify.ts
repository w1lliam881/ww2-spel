/**
 * Topology-preserving simplification of the assembled OHM features with mapshaper.
 *
 * The polygons (`ohm.json`) and the linework of relations that failed assembly (`ohmFailed.json`,
 * ruling R24) are imported into one dataset with `combine-files`, so mapshaper builds one shared arc
 * topology first and every shared border is simplified once, identically for both neighbours — also
 * where a failed relation's linework runs along a neighbour's border. Douglas–Peucker at a 100 m
 * tolerance (mapshaper measures `interval` in metres for unprojected lon/lat data); `keep-shapes`
 * stops small islands and microstates from vanishing. The TopoJSON output has two objects, `ohm` and
 * `ohmFailed` (possibly empty), and is quantised on a 0.0001° grid, i.e. coordinates rounded to
 * 4 decimals and delta-encoded.
 */
import type { FeatureCollection } from 'geojson';
import mapshaper from 'mapshaper';
import { stableStringify } from '../stable';

export const SIMPLIFY_INPUT = 'ohm.json';
export const SIMPLIFY_LINEWORK_INPUT = 'ohmFailed.json';
export const SIMPLIFY_OUTPUT = 'snapshot.topo.json';
export const SIMPLIFY_COMMAND = `-i ${SIMPLIFY_INPUT} ${SIMPLIFY_LINEWORK_INPUT} combine-files -simplify dp interval=100 keep-shapes -o ${SIMPLIFY_OUTPUT} format=topojson precision=0.0001`;

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

/** Runs {@link SIMPLIFY_COMMAND} and returns the TopoJSON text with object keys in sorted order. */
export async function simplifyToTopoJSON(polygons: FeatureCollection, linework: FeatureCollection = EMPTY): Promise<string> {
  // mapshaper may annotate its input, so it gets its own copies.
  const output = await mapshaper.applyCommands(`-quiet ${SIMPLIFY_COMMAND}`, {
    [SIMPLIFY_INPUT]: structuredClone(polygons),
    [SIMPLIFY_LINEWORK_INPUT]: structuredClone(linework),
  });
  const content = output[SIMPLIFY_OUTPUT];
  if (content === undefined) throw new Error(`mapshaper produced no ${SIMPLIFY_OUTPUT} (got: ${Object.keys(output).join(', ')})`);
  return stableStringify(JSON.parse(content.toString()));
}
