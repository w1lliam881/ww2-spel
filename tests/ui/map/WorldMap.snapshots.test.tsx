import { act, render } from '@testing-library/react';
import { initI18n } from '../../../src/i18n';
import { useGameStore } from '../../../src/store/gameStore';
import { toScenarioInput } from '../../../src/content/toScenarioInput';
import { advance, createInitialState, type GameState } from '../../../src/engine';
import { WorldMap } from '../../../src/ui/map/WorldMap';
import { minimalBundle } from '../../content/fixtures/minimalBundle';

/** Counts every projection of the topology, every projected point and every region fill computed. */
const counts = vi.hoisted(() => ({ geometry: 0, project: 0, fill: 0 }));

vi.mock('../../../src/ui/map/projection', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../../src/ui/map/projection')>();
  return {
    ...mod,
    buildMapGeometry(topology: unknown) {
      counts.geometry++;
      const g = mod.buildMapGeometry(topology);
      return {
        ...g,
        project(lon: number, lat: number) {
          counts.project++;
          return g.project(lon, lat);
        },
      };
    },
  };
});

vi.mock('../../../src/ui/map/mapStyle', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../../src/ui/map/mapStyle')>();
  return {
    ...mod,
    fillFor(...args: Parameters<typeof mod.fillFor>) {
      counts.fill++;
      return mod.fillFor(...args);
    },
  };
});

function square(lon: number, lat: number): number[][] {
  return [
    [lon, lat],
    [lon, lat + 10],
    [lon + 10, lat + 10],
    [lon + 10, lat],
    [lon, lat],
  ];
}

/** Three regions; R_C is tiny so its owner gets a marker, which projects its capital. */
const topology = {
  type: 'Topology',
  arcs: [square(0, 40), square(20, 40), [[30, 0], [30, 0.01], [30.01, 0.01], [30.01, 0], [30, 0]]],
  objects: {
    regions: {
      type: 'GeometryCollection',
      geometries: [
        { type: 'Polygon', id: 'R_A', arcs: [[0]] },
        { type: 'Polygon', id: 'R_B', arcs: [[1]] },
        { type: 'Polygon', id: 'R_C', arcs: [[2]] },
      ],
    },
  },
};

const days = (s: GameState, n: number): GameState => {
  for (let i = 0; i < n; i++) s = advance(s, []);
  return s;
};

beforeAll(() => initI18n('en'));

describe('WorldMap during a game', () => {
  it('does not re-project or re-fill the regions on a snapshot that changes no region', () => {
    const b = minimalBundle();
    b.topology = topology;
    const start = createInitialState(toScenarioInput(b), { playerPolity: 'AAA', seed: 1 });
    useGameStore.setState({ status: 'ready', bundle: b, state: start, screen: 'game', hoveredPolity: null, selectedPolity: 'AAA' });
    const { container } = render(<WorldMap highlight="AAA" onSelect={() => {}} />);
    expect(container.querySelectorAll('path[data-region]')).toHaveLength(3);
    expect(container.querySelector('circle[data-polity="CCC"]')).not.toBeNull();
    const after = { ...counts };
    expect(after.geometry).toBe(1);
    expect(after.project).toBeGreaterThan(0);
    expect(after.fill).toBeGreaterThan(0);

    // Three snapshots, each a new state object with new populations (the 1st of each month).
    let s = start;
    for (const n of [31, 29, 31]) {
      s = days(s, n);
      act(() => useGameStore.setState({ state: s }));
    }
    expect(s.polities.AAA!.population).not.toBe(start.polities.AAA!.population);
    expect(counts).toEqual(after);
  });

  it('does re-fill when a snapshot changes an owner', () => {
    const b = minimalBundle();
    b.topology = topology;
    const start = createInitialState(toScenarioInput(b), { playerPolity: 'AAA', seed: 1 });
    useGameStore.setState({ status: 'ready', bundle: b, state: start, screen: 'game', hoveredPolity: null, selectedPolity: null });
    const { container } = render(<WorldMap onSelect={() => {}} />);
    const fills = counts.fill;
    const next = structuredClone(days(start, 1));
    next.regions.R_B!.owner = 'AAA';
    next.regions.R_B!.controller = 'AAA';
    act(() => useGameStore.setState({ state: next }));
    expect(counts.fill).toBeGreaterThan(fills);
    expect(container.querySelector('path[data-region="R_B"]')?.getAttribute('fill')).toBe('#aa3333');
  });
});
