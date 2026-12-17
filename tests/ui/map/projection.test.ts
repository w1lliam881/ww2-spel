import { buildMapGeometry, MAP_WIDTH } from '../../../src/ui/map/projection';

const topology = {
  type: 'Topology',
  arcs: [
    [
      [0, 0],
      [0, 10],
      [10, 10],
      [10, 0],
      [0, 0],
    ],
  ],
  objects: { regions: { type: 'GeometryCollection', geometries: [{ type: 'Polygon', id: 'R_A', arcs: [[0]] }] } },
};

describe('buildMapGeometry', () => {
  it('projects the world from -180..180 across the map width and 84°N..58°S down its height', () => {
    const g = buildMapGeometry(topology);
    expect(g.width).toBe(MAP_WIDTH);
    const [x0, yTop] = g.project(-180, 84)!;
    const [x1, yBottom] = g.project(180, -58)!;
    expect(x0).toBeCloseTo(0, 3);
    expect(x1).toBeCloseTo(MAP_WIDTH, 3);
    expect(yTop).toBeCloseTo(0, 3);
    expect(yBottom).toBeCloseTo(g.height, 3);
  });

  it('gives each region a path, a positive area and a centroid inside its bounds', () => {
    const g = buildMapGeometry(topology);
    expect(g.regions).toHaveLength(1);
    const r = g.regions[0]!;
    expect(r.id).toBe('R_A');
    expect(r.d).toMatch(/^M/);
    expect(r.area).toBeGreaterThan(0);
    expect(r.area).toBeLessThan(g.width * g.height / 100);
    const [a, b] = g.project(0, 10)!;
    const [c, d] = g.project(10, 0)!;
    expect(r.centroid[0]).toBeGreaterThan(a);
    expect(r.centroid[0]).toBeLessThan(c);
    expect(r.centroid[1]).toBeGreaterThan(b);
    expect(r.centroid[1]).toBeLessThan(d);
  });

  it('rejects a topology without a regions object', () => {
    expect(() => buildMapGeometry({ type: 'Topology', arcs: [], objects: {} })).toThrow(/regions/);
  });
});
