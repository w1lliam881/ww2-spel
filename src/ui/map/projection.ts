import { geoPath } from 'd3-geo';
import { geoMiller } from 'd3-geo-projection';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { Feature, Geometry } from 'geojson';

/** Width of the map's SVG user space; the height follows from the projection. */
export const MAP_WIDTH = 1000;
export const MAP_NORTH = 84;
export const MAP_SOUTH = -58;
export const TOPOLOGY_OBJECT = 'regions';

export type ProjectedRegion = { id: string; d: string; area: number; centroid: [number, number] };
export type MapGeometry = {
  width: number;
  height: number;
  regions: ProjectedRegion[];
  project(lon: number, lat: number): [number, number] | null;
};

/**
 * Projects the scenario topology with Miller cylindrical, fitted so that longitude −180…180 spans
 * MAP_WIDTH and latitude 84°N…58°S the height, clipped to that rectangle. Do this once per topology.
 */
export function buildMapGeometry(topology: unknown): MapGeometry {
  const topo = topology as Topology<{ regions?: GeometryCollection }>;
  const object = topo.objects?.[TOPOLOGY_OBJECT];
  if (!object || object.type !== 'GeometryCollection') throw new Error(`topology has no "${TOPOLOGY_OBJECT}" geometry collection`);

  const eps = 1e-9;
  const projection = geoMiller().fitWidth(MAP_WIDTH, {
    type: 'MultiPoint',
    coordinates: [
      [-180 + eps, MAP_NORTH],
      [180 - eps, MAP_SOUTH],
    ],
  });
  const top = projection([0, MAP_NORTH])![1];
  const bottom = projection([0, MAP_SOUTH])![1];
  const [tx, ty] = projection.translate();
  projection.translate([tx, ty - top]);
  const height = bottom - top;
  projection.clipExtent([
    [0, 0],
    [MAP_WIDTH, height],
  ]);

  const path = geoPath(projection).digits(1);
  const collection = feature(topo, object) as unknown as { features: Feature<Geometry>[] };
  const regions: ProjectedRegion[] = [];
  for (const f of collection.features) {
    const d = path(f);
    if (!d) continue;
    const [cx, cy] = path.centroid(f);
    regions.push({ id: String(f.id), d, area: path.area(f), centroid: [cx, cy] });
  }
  return {
    width: MAP_WIDTH,
    height,
    regions,
    project(lon, lat) {
      const p = projection([lon, lat]);
      return p && Number.isFinite(p[0]) && Number.isFinite(p[1]) ? [p[0], p[1]] : null;
    },
  };
}
