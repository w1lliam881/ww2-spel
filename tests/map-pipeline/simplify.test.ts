// @vitest-environment node
import type { Feature, FeatureCollection, Polygon } from 'geojson';
import { describe, expect, it } from 'vitest';
import { SIMPLIFY_COMMAND, simplifyToTopoJSON } from '../../tools/map-pipeline/ohm/simplify';
import { snapshotFeatures } from '../../tools/map-pipeline/ohm/snapshot';

/** Two neighbours sharing a wiggly border with sub-100 m bumps, and a tiny island. */
function fixture(): FeatureCollection {
  const border: [number, number][] = [];
  for (let i = 0; i <= 100; i++) border.push([10 + i * 0.01, 50 + (i % 2 === 0 ? 0 : 0.0002)]);
  const west: Feature = {
    type: 'Feature',
    properties: { ohmRelation: 1, name: 'North' },
    geometry: { type: 'Polygon', coordinates: [[...border, [11, 51], [10, 51], [10, 50]]] },
  };
  const east: Feature = {
    type: 'Feature',
    properties: { ohmRelation: 2, name: 'South' },
    geometry: { type: 'Polygon', coordinates: [[...[...border].reverse(), [10, 49], [11, 49], [11, 50]]] },
  };
  const islet: Feature = {
    type: 'Feature',
    properties: { ohmRelation: 3, name: 'Islet' },
    geometry: { type: 'Polygon', coordinates: [[[20, 40], [20.0003, 40], [20.0003, 40.0003], [20, 40.0003], [20, 40]]] },
  };
  return { type: 'FeatureCollection', features: [west, east, islet] };
}

type Topo = {
  type: string;
  arcs: number[][][];
  objects: Record<string, { geometries: { arcs: number[][]; properties: Record<string, unknown> }[] }>;
  transform?: { scale: [number, number] };
};

describe('simplifyToTopoJSON', () => {
  it('is deterministic: two runs on the same input give byte-identical output', async () => {
    const a = await simplifyToTopoJSON(fixture());
    const b = await simplifyToTopoJSON(fixture());
    expect(a).toBe(b);
  });

  it('produces a TopoJSON with one shared arc for the common border', async () => {
    const topo = JSON.parse(await simplifyToTopoJSON(fixture())) as Topo;
    expect(topo.type).toBe('Topology');
    const geoms = topo.objects['ohm']!.geometries;
    expect(geoms.map((g) => g.properties['ohmRelation'])).toEqual([1, 2, 3]);
    const arcIds = (g: (typeof geoms)[number]) => new Set(g.arcs.flat().map((i) => (i < 0 ? ~i : i)));
    const shared = [...arcIds(geoms[0]!)].filter((i) => arcIds(geoms[1]!).has(i));
    expect(shared.length).toBeGreaterThan(0);
  });

  it('removes sub-tolerance wiggles, keeps tiny islands and rounds to a 0.0001° grid', async () => {
    const topo = JSON.parse(await simplifyToTopoJSON(fixture())) as Topo;
    const vertices = topo.arcs.reduce((n, arc) => n + arc.length, 0);
    expect(vertices).toBeLessThan(40); // the 101-vertex border collapses at ~100 m tolerance
    expect(topo.objects['ohm']!.geometries[2]!.arcs.length).toBeGreaterThan(0);
    expect(topo.transform?.scale[0]).toBeCloseTo(0.0001, 10);
    expect(topo.transform?.scale[1]).toBeCloseTo(0.0001, 10);
  });

  it('writes failed relations as linework in a second object that shares arcs with its neighbours (R24)', async () => {
    const fc = fixture();
    const south = fc.features[1]!;
    // The southern neighbour failed assembly: its ring is the shared border plus an open line.
    const failed: Feature = {
      type: 'Feature',
      properties: { ...south.properties, assemblyFailed: true, assemblyFailure: 'unclosed ring(s)', omittedWays: [7, 9] },
      geometry: { type: 'MultiLineString', coordinates: [(south.geometry as Polygon).coordinates[0]!.slice(0, -1)] },
    };
    const lines: FeatureCollection = { type: 'FeatureCollection', features: [failed] };
    const topo = JSON.parse(await simplifyToTopoJSON({ ...fc, features: [fc.features[0]!, fc.features[2]!] }, lines)) as Topo;
    expect(Object.keys(topo.objects)).toEqual(['ohm', 'ohmFailed']);
    const [poly] = topo.objects['ohm']!.geometries;
    const [line] = topo.objects['ohmFailed']!.geometries;
    expect(line!.properties).toMatchObject({ ohmRelation: 2, assemblyFailed: true, omittedWays: [7, 9] });
    const arcIds = (g: { arcs: unknown }) => new Set((g.arcs as number[] | number[][]).flat(2).map((i) => (i < 0 ? ~i : i)));
    expect([...arcIds(line!)].filter((i) => arcIds(poly!).has(i)).length).toBeGreaterThan(0);

    // mapshaper writes a one-line MultiLineString as a LineString (as it writes one-part MultiPolygons as Polygons).
    const features = snapshotFeatures(topo as never);
    expect(features.map((f) => [f.properties?.['ohmRelation'], f.geometry?.type])).toEqual([
      [1, 'Polygon'],
      [2, 'LineString'],
      [3, 'Polygon'],
    ]);
  });

  it('writes an empty ohmFailed object when nothing failed', async () => {
    const topo = JSON.parse(await simplifyToTopoJSON(fixture())) as Topo;
    expect(topo.objects['ohmFailed']!.geometries).toEqual([]);
  });

  it('states the exact command', () => {
    expect(SIMPLIFY_COMMAND).toBe('-i ohm.json ohmFailed.json combine-files -simplify dp interval=100 keep-shapes -o snapshot.topo.json format=topojson precision=0.0001');
  });
});
