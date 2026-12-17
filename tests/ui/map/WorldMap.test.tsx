import { fireEvent, render, screen, within } from '@testing-library/react';
import { initI18n } from '../../../src/i18n';
import { useGameStore } from '../../../src/store/gameStore';
import { toScenarioInput } from '../../../src/content/toScenarioInput';
import { createInitialState } from '../../../src/engine';
import type { ScenarioBundle } from '../../../src/content/schema';
import { WorldMap } from '../../../src/ui/map/WorldMap';
import { minimalBundle, reg } from '../../content/fixtures/minimalBundle';

/** Three clockwise 10° squares (d3 spherical winding), one per fixture region. */
function square(lon: number, lat: number): number[][] {
  return [
    [lon, lat],
    [lon, lat + 10],
    [lon + 10, lat + 10],
    [lon + 10, lat],
    [lon, lat],
  ];
}
const topology = {
  type: 'Topology',
  arcs: [square(0, 40), square(20, 40), square(30, 0)],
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

function fixture(mutate?: (b: ScenarioBundle) => void): ScenarioBundle {
  const b = minimalBundle();
  b.topology = topology;
  mutate?.(b);
  return b;
}

function useBundle(b: ScenarioBundle): void {
  useGameStore.setState({
    status: 'ready',
    bundle: b,
    state: createInitialState(toScenarioInput(b), { playerPolity: null }),
    hoveredPolity: null,
    selectedPolity: null,
    screen: 'select',
  });
}

function regionPath(container: HTMLElement, id: string): Element {
  const el = container.querySelector(`path[data-region="${id}"]`);
  if (!el) throw new Error(`no path for ${id}`);
  return el;
}

beforeAll(() => initI18n('en'));

describe('WorldMap', () => {
  it('renders one path per region, keyed by region id, with an aria-label', () => {
    useBundle(fixture());
    const { container } = render(<WorldMap onSelect={() => {}} />);
    const paths = container.querySelectorAll('path[data-region]');
    expect([...paths].map((p) => p.getAttribute('data-region')).sort()).toEqual(['R_A', 'R_B', 'R_C']);
    expect(regionPath(container, 'R_A').getAttribute('aria-label')).toContain('Polity AAA');
  });

  it('calls onSelect with the owner when a region is clicked, and with null for the sea', () => {
    useBundle(fixture());
    const onSelect = vi.fn();
    const { container } = render(<WorldMap onSelect={onSelect} />);
    fireEvent.click(regionPath(container, 'R_C'));
    expect(onSelect).toHaveBeenLastCalledWith('CCC');
    fireEvent.click(screen.getByTestId('map-sea'));
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });

  it('shows the polity, its legal status and overlord in the tooltip, and labels an approximate boundary', () => {
    useBundle(fixture());
    const { container } = render(<WorldMap onSelect={() => {}} />);
    fireEvent.mouseOver(regionPath(container, 'R_C'));
    const tip = screen.getByRole('tooltip');
    expect(within(tip).getByText('Polity CCC')).toBeInTheDocument();
    expect(tip).toHaveTextContent('Colony');
    expect(tip).toHaveTextContent('Polity AAA');
    expect(tip).toHaveTextContent('Approximate boundary');
    expect(useGameStore.getState().hoveredPolity).toBe('CCC');
  });

  it('labels a constructed region as a game region and a historical one not at all', () => {
    useBundle(
      fixture((b) => {
        reg(b, 'R_A').boundaryBasis = 'constructed';
        reg(b, 'R_B').boundaryBasis = 'historical';
      }),
    );
    const { container } = render(<WorldMap onSelect={() => {}} />);
    fireEvent.mouseOver(regionPath(container, 'R_A'));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Game region');
    fireEvent.mouseOver(regionPath(container, 'R_B'));
    expect(screen.getByRole('tooltip')).not.toHaveTextContent(/Approximate boundary|Game region/);
  });

  it('highlights every region of the hovered polity in an overlay without touching the base paths', () => {
    useBundle(fixture((b) => (reg(b, 'R_B').owner = 'AAA')));
    const { container } = render(<WorldMap onSelect={() => {}} />);
    fireEvent.mouseOver(regionPath(container, 'R_A'));
    const overlay = container.querySelectorAll('[data-layer="hover"] path');
    expect(overlay).toHaveLength(2);
    fireEvent.mouseLeave(container.querySelector('svg')!);
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(useGameStore.getState().hoveredPolity).toBeNull();
  });

  it('highlights the regions of the highlight prop', () => {
    useBundle(fixture());
    const { container } = render(<WorldMap highlight="BBB" onSelect={() => {}} />);
    const sel = container.querySelectorAll('[data-layer="selected"] path');
    expect(sel).toHaveLength(1);
  });

  it('shows a compact attribution line with every attribution that must be displayed on the map', () => {
    useBundle(
      fixture((b) => {
        b.attributions = [
          { ruleId: 'r-ign', licenseId: 'CC-BY-4.0', text: 'Obra derivada de LILIM CC-BY 4.0 ign.es', displayOnMap: true, verified: true },
          { ruleId: 'r-kv', licenseId: 'CC-BY-4.0', text: '© Kartverket (Norwegian Mapping Authority), CC BY 4.0', displayOnMap: true, verified: true },
          { ruleId: 'r-x', licenseId: 'CC-BY-4.0', text: 'Not on the map', displayOnMap: false, verified: false },
        ];
        b.sources.openhistoricalmap = { id: 'openhistoricalmap', title: 'OpenHistoricalMap', kind: 'dataset', url: 'https://www.openhistoricalmap.org/', redistributed: false };
        b.sources['natural-earth'] = { id: 'natural-earth', title: 'Natural Earth', kind: 'dataset', url: 'https://www.naturalearthdata.com/', redistributed: false };
      }),
    );
    render(<WorldMap onSelect={() => {}} />);
    const line = screen.getByRole('contentinfo');
    expect(line).toHaveTextContent('Obra derivada de LILIM CC-BY 4.0 ign.es');
    expect(line).toHaveTextContent('Kartverket');
    expect(line).toHaveTextContent('OpenHistoricalMap');
    expect(line).toHaveTextContent('Natural Earth');
    expect(line).not.toHaveTextContent('Not on the map');
    fireEvent.click(within(line).getByRole('button', { name: 'Credits' }));
    expect(useGameStore.getState().screen).toBe('credits');
  });

  it('renders nothing but a status while no scenario is loaded', () => {
    useGameStore.setState({ status: 'loading', bundle: null, state: null });
    const { container } = render(<WorldMap onSelect={() => {}} />);
    expect(container.querySelector('path[data-region]')).toBeNull();
  });
});

it('has an English label for every legal status the tooltip can show', async () => {
  const { LEGAL_STATUSES } = await import('../../../src/content/schema');
  const en = (await import('../../../src/i18n/locales/en/ui.json')).default as Record<string, string>;
  for (const s of [...LEGAL_STATUSES, 'unknown']) expect(en, s).toHaveProperty([`legalStatus.${s}`]);
});
