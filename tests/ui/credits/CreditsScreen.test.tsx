import { fireEvent, render, screen } from '@testing-library/react';
import { initI18n } from '../../../src/i18n';
import { useGameStore } from '../../../src/store/gameStore';
import type { MapAttribution, ScenarioBundle } from '../../../src/content/schema';
import { CreditsScreen } from '../../../src/ui/credits/CreditsScreen';
import { minimalBundle } from '../../content/fixtures/minimalBundle';
import { realSources } from '../realData';

const ATTRIBUTIONS: MapAttribution[] = [
  { ruleId: 'cc-by-4.0-ign-es', licenseId: 'CC-BY-4.0', text: 'Obra derivada de Líneas límite municipales (LILIM) CC-BY 4.0 ign.es', displayOnMap: true, verified: true },
  { ruleId: 'cc-by-4.0-kartverket', licenseId: 'CC-BY-4.0', text: '© Kartverket (Norwegian Mapping Authority), CC BY 4.0', displayOnMap: true, verified: true },
  { ruleId: 'cc0-public-domain-newberry', licenseId: 'CC0-1.0', text: 'Atlas of Historical County Boundaries, The Newberry Library', displayOnMap: false, verified: false },
];

function bundle(): ScenarioBundle {
  const b = minimalBundle();
  b.sources = realSources();
  b.attributions = ATTRIBUTIONS;
  return b;
}

beforeAll(() => initI18n('en'));

beforeEach(() => {
  useGameStore.setState({ status: 'ready', bundle: bundle(), screen: 'credits', lang: 'en' });
});

describe('CreditsScreen', () => {
  it('lists every source with a credit or redistributed data, with its license name and link', () => {
    render(<CreditsScreen />);
    const sources = Object.values(bundle().sources).filter((s) => s.credit !== undefined || s.redistributed);
    expect(sources.map((s) => s.id).sort()).toEqual(['maddison-2023', 'natural-earth', 'openhistoricalmap', 'wikidata']);
    for (const s of sources) {
      const heading = screen.getByRole('heading', { level: 3, name: s.title });
      const item = heading.closest('li');
      if (!item) throw new Error(`no item for ${s.id}`);
      if (s.license) {
        expect(item).toHaveTextContent(s.license.name);
        expect(item.querySelector(`a[href="${s.license.url}"]`)).not.toBeNull();
      }
      if (s.credit) expect(item).toHaveTextContent(s.credit);
    }
  });

  it('includes the Maddison citation text', () => {
    render(<CreditsScreen />);
    expect(document.body).toHaveTextContent(
      'Bolt, Jutta and Jan Luiten van Zanden (2024), "Maddison style estimates of the evolution of the world economy: A new 2023 update", Journal of Economic Surveys, 1–41. DOI: 10.1111/joes.12618',
    );
  });

  it('lists every map attribution, including those not shown on the map (Kartverket, IGN, OpenHistoricalMap)', () => {
    render(<CreditsScreen />);
    for (const a of ATTRIBUTIONS) expect(screen.getByText(a.text)).toBeInTheDocument();
    expect(screen.getByText(/Map data courtesy of the OpenHistoricalMap project/)).toBeInTheDocument();
  });

  it('goes back to the selection screen', () => {
    render(<CreditsScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(useGameStore.getState().screen).toBe('select');
  });
});
