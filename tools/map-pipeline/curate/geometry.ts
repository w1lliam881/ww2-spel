/**
 * Polygon set operations for the curation engine, run by mapshaper on in-memory GeoJSON.
 *
 * Why mapshaper (see tools/map-pipeline/README.md): it builds a shared arc topology with snapping
 * before every operation, so the slivers and near-coincident edges of real OHM and Natural Earth
 * polygons do not break it, and it is fast (clipping all 1936 countries to Natural Earth land takes
 * about 1.5 s, against about 70 s with polygon-clipping, which also failed on the world union).
 * Its default snapping only merges points within ~1e-13° (float noise), so input coordinates pass
 * through unchanged. Results are deterministic for identical inputs.
 *
 * Each item carries a string key; every function returns a Map from key to MultiPolygon, with an
 * empty MultiPolygon for an item that has nothing left. mapshaper assigns holes to outer rings by
 * bbox alone, so every result goes through planar.ts `regroupHoles`: each hole is given to the outer
 * ring that contains it, and holes inside no outer ring are dropped.
 */
import type { Feature, FeatureCollection, MultiPolygon, Position } from 'geojson';
import mapshaper from 'mapshaper';
import { concat, EMPTY, isEmpty, regroupHoles, toMultiPolygon } from './planar';

export type Keyed = { key: string; geometry: MultiPolygon };
/** A region's id and geometry, as the gap and overlap checks take them. */
export type RegionGeometry = { id: string; geometry: MultiPolygon };

const KEY = 'rid';
const OUTPUT = 'out.json';

/**
 * One Polygon feature per part. mapshaper 0.8 loses the other parts of a multi-part feature when a
 * clip or erase removes one part exactly (a land island equal to a region's coast, say): erasing
 * [0,2]² from the MultiPolygon {[0,2]², a 50 m islet} returns nothing. Parts as separate features
 * are cut on their own; byKey regroups them by key.
 */
function collection(items: { key: string; geometry: MultiPolygon }[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: items.flatMap((i) => i.geometry.coordinates.map((rings) => ({ type: 'Feature' as const, properties: { [KEY]: i.key }, geometry: { type: 'Polygon' as const, coordinates: rings } }))),
  };
}

const masks = (gs: MultiPolygon[]): FeatureCollection => collection(gs.map((geometry, i) => ({ key: `m${i}`, geometry })));

async function run(command: string, inputs: Record<string, FeatureCollection>): Promise<Feature[]> {
  // mapshaper may annotate its input, so it gets its own copies.
  const output = await mapshaper.applyCommands(`-quiet ${command} -o ${OUTPUT} geojson-type=FeatureCollection`, structuredClone(inputs));
  const content = output[OUTPUT];
  if (content === undefined) throw new Error(`mapshaper produced no ${OUTPUT} for: ${command}`);
  return (JSON.parse(content.toString()) as FeatureCollection).features;
}

/** Groups output features by key into MultiPolygons; every key in `keys` is present. */
function byKey(features: Feature[], keys: string[]): Map<string, MultiPolygon> {
  const parts = new Map<string, MultiPolygon[]>(keys.map((k) => [k, []]));
  for (const f of features) {
    const key = String(f.properties?.[KEY]);
    const list = parts.get(key);
    if (!list) throw new Error(`mapshaper returned an unknown key ${key}`);
    list.push(toMultiPolygon(f.geometry, `mapshaper output for ${key}`));
  }
  // mapshaper groups holes with outer rings by bbox only; regroupHoles fixes the grouping.
  return new Map([...parts].map(([k, gs]) => [k, gs.length === 0 ? EMPTY : regroupHoles(concat(gs)).geometry]));
}

function uniqueKeys(items: Keyed[]): string[] {
  const keys = items.map((i) => i.key);
  if (new Set(keys).size !== keys.length) throw new Error('geometry: duplicate keys');
  return keys;
}

/**
 * Each target ∩ union(clip) − union(erase). `clip: null` skips the clip step. Overlaps between
 * targets are kept: every target is cut on its own.
 */
export async function clipAndErase(targets: Keyed[], clip: MultiPolygon[] | null, erase: MultiPolygon[]): Promise<Map<string, MultiPolygon>> {
  const keys = uniqueKeys(targets);
  const clipMasks = clip === null ? null : clip.filter((g) => !isEmpty(g));
  const eraseMasks = erase.filter((g) => !isEmpty(g));
  if (clipMasks !== null && clipMasks.length === 0) return new Map(keys.map((k) => [k, EMPTY]));
  if (clipMasks === null && eraseMasks.length === 0) return new Map(targets.map((t) => [t.key, t.geometry]));
  const steps = [clipMasks ? '-clip clip.json' : '', eraseMasks.length > 0 ? '-erase erase.json' : ''].filter(Boolean).join(' ');
  const out = new Map<string, MultiPolygon>();
  for (const batch of batches(targets, [...(clipMasks ?? []), ...eraseMasks])) {
    const inputs: Record<string, FeatureCollection> = { 'in.json': collection(batch) };
    if (clipMasks) inputs['clip.json'] = masks(clipMasks);
    if (eraseMasks.length > 0) inputs['erase.json'] = masks(eraseMasks);
    const batchKeys = batch.map((t) => t.key);
    const cut = inputs['in.json']!.features.length === 0 ? new Map(batchKeys.map((k) => [k, EMPTY])) : byKey(await run(`-i in.json ${steps}`, inputs), batchKeys);
    for (const [k, g] of cut) out.set(k, g);
  }
  return new Map(targets.map((t) => [t.key, dropFilledHoles(t.geometry, out.get(t.key)!)]));
}

/**
 * mapshaper 0.8 -clip can return a hole of the target as a part of the result when the hole is exactly
 * a part of the clip mask: what is left of a territory once a Natural Earth admin area is carved out
 * of it has the area's islands as holes, and clipping it to Natural Earth land gave them back. A part
 * of the result that is exactly a hole of the target lies outside the target, so it is dropped (unless
 * the target also has that part, filling its own hole).
 */
function dropFilledHoles(target: MultiPolygon, result: MultiPolygon): MultiPolygon {
  const holes = new Set(target.coordinates.flatMap((p) => p.slice(1).map((h) => partKey([h]))));
  if (holes.size === 0) return result;
  for (const p of target.coordinates) holes.delete(partKey(p));
  const kept = result.coordinates.filter((p) => !holes.has(partKey(p)));
  return kept.length === result.coordinates.length ? result : kept.length === 0 ? EMPTY : { type: 'MultiPolygon', coordinates: kept };
}

/**
 * The outer ring of a part, independent of its start vertex and direction: the smallest of the walks
 * that start at an occurrence of the ring's smallest vertex, in either direction. A ring that touches
 * itself there has several such occurrences, and each must be tried (review m-3).
 */
export function partKey(rings: Position[][]): string {
  const ring = rings[0]!.slice(0, -1).map((p) => `${p[0]},${p[1]}`);
  const n = ring.length;
  let min = ring[0]!;
  for (const v of ring) if (v < min) min = v;
  const walk = (start: number, step: number): string => Array.from({ length: n }, (_, k) => ring[(((start + step * k) % n) + n) % n]).join(' ');
  let best: string | undefined;
  for (let i = 0; i < n; i++) {
    if (ring[i] !== min) continue;
    for (const w of [walk(i, 1), walk(i, -1)]) if (best === undefined || w < best) best = w;
  }
  return best ?? '';
}

/**
 * Splits the targets into mapshaper runs. mapshaper 0.8 leaves a part uncut when it is identical to
 * a part of another target or of a mask and other polygons of the same run overlap it: an island
 * that two OHM relations both include, or the Nahwa enclave inside Madha, survive erasing the
 * overlap that holds them. Such targets are cut alone, one run each; the rest share one run. Real
 * data has few: those of a zone's overlap and the odd duplicated islet.
 */
function batches(targets: Keyed[], maskGeometries: MultiPolygon[]): Keyed[][] {
  const seen = new Map<string, number>();
  const count = (k: string): void => void seen.set(k, (seen.get(k) ?? 0) + 1);
  for (const g of maskGeometries) for (const k of new Set(g.coordinates.map(partKey))) count(k);
  const partKeys = targets.map((t) => new Set(t.geometry.coordinates.map(partKey)));
  for (const keys of partKeys) for (const k of keys) count(k);
  const alone: Keyed[][] = [];
  const shared: Keyed[] = [];
  targets.forEach((t, i) => ([...partKeys[i]!].some((k) => seen.get(k)! > 1) ? alone.push([t]) : shared.push(t)));
  return shared.length > 0 ? [shared, ...alone] : alone;
}

export const eraseEach = (targets: Keyed[], erase: MultiPolygon[]): Promise<Map<string, MultiPolygon>> => clipAndErase(targets, null, erase);
export const clipEach = (targets: Keyed[], clip: MultiPolygon[]): Promise<Map<string, MultiPolygon>> => clipAndErase(targets, clip, []);

/** The union of all items with the same key (items with different keys may overlap; they are kept apart). */
export async function unionByKey(items: Keyed[]): Promise<Map<string, MultiPolygon>> {
  const keys = [...new Set(items.map((i) => i.key))];
  const input = collection(items);
  if (input.features.length === 0) return new Map(keys.map((k) => [k, EMPTY]));
  // allow-overlaps: without it dissolve2 flattens overlaps between different keys, giving the
  // shared area to only one of them.
  return byKey(await run(`-i in.json -dissolve2 ${KEY} allow-overlaps`, { 'in.json': input }), keys);
}

/** The flat mosaic of the items: every piece with the keys of all items that cover it. */
export async function mosaic(items: Keyed[]): Promise<{ keys: string[]; geometry: MultiPolygon }[]> {
  uniqueKeys(items);
  const input = collection(items);
  if (input.features.length === 0) return [];
  const pieces = await run(`-i in.json -mosaic calc="keys=collect(${KEY})"`, { 'in.json': input });
  // Pieces inside holes of the input belong to no item: mapshaper gives them keys = null.
  return pieces
    .filter((f) => f.geometry !== null)
    .map((f) => ({ keys: ((f.properties?.['keys'] as unknown[] | null) ?? []).map(String), geometry: regroupHoles(toMultiPolygon(f.geometry, 'mosaic piece')).geometry }));
}
