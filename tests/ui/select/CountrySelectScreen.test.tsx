import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { initI18n } from '../../../src/i18n';
import { useGameStore } from '../../../src/store/gameStore';
import { toScenarioInput } from '../../../src/content/toScenarioInput';
import { createInitialState } from '../../../src/engine';
import type { ScenarioBundle } from '../../../src/content/schema';
import { CountrySelectScreen } from '../../../src/ui/select/CountrySelectScreen';
import { minimalBundle, pol } from '../../content/fixtures/minimalBundle';

function fixture(): ScenarioBundle {
  const b = minimalBundle();
  pol(b, 'BBB').area = 'asia';
  pol(b, 'CCC').playability = { playable: false, rationale: 'Dependency: not playable in Stage 1.' };
  return b;
}

function useBundle(b: ScenarioBundle): void {
  useGameStore.setState({
    status: 'ready',
    bundle: b,
    state: createInitialState(toScenarioInput(b), { playerPolity: null, seed: 1 }),
    screen: 'select',
    lang: 'en',
    selectedPolity: null,
    hoveredPolity: null,
  });
}

const list = () => screen.getByRole('navigation', { name: 'Countries' });

beforeAll(() => initI18n('en'));

afterEach(() => {
  // jsdom has no scrollIntoView; remove the stub some tests install.
  delete (Element.prototype as Partial<Element>).scrollIntoView;
});

describe('CountrySelectScreen', () => {
  it('shows the title, the start date and a Credits button', () => {
    useBundle(fixture());
    render(<CountrySelectScreen />);
    expect(screen.getByRole('heading', { level: 1, name: 'World at War – 1936' })).toBeInTheDocument();
    expect(screen.getByRole('banner')).toHaveTextContent('1 January 1936');
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Credits' }));
    expect(useGameStore.getState().screen).toBe('credits');
  });

  it('lists playable polities grouped by area with counts, and hides non-playable ones until toggled', () => {
    useBundle(fixture());
    render(<CountrySelectScreen />);
    expect(within(list()).getByRole('button', { name: 'Europe (1)' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(list()).getByRole('button', { name: 'Asia (1)' })).toBeInTheDocument();
    expect(within(list()).getByRole('button', { name: 'Polity AAA' })).toBeInTheDocument();
    expect(within(list()).queryByRole('button', { name: /Polity CCC/ })).toBeNull();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Show non-playable' }));
    expect(within(list()).getByRole('button', { name: 'Europe (2)' })).toBeInTheDocument();
    expect(within(list()).getByRole('button', { name: /Polity CCC/ })).toBeInTheDocument();
  });

  it('collapses and expands an area group', () => {
    useBundle(fixture());
    render(<CountrySelectScreen />);
    const europe = within(list()).getByRole('button', { name: 'Europe (1)' });
    fireEvent.click(europe);
    expect(europe).toHaveAttribute('aria-expanded', 'false');
    expect(within(list()).queryByRole('button', { name: 'Polity AAA' })).toBeNull();
    fireEvent.click(europe);
    expect(within(list()).getByRole('button', { name: 'Polity AAA' })).toBeInTheDocument();
  });

  it('selecting in the list selects in the store and opens the info panel', () => {
    useBundle(fixture());
    render(<CountrySelectScreen />);
    expect(screen.getByText('Choose a country on the map or in the list.')).toBeInTheDocument();
    const item = within(list()).getByRole('button', { name: 'Polity BBB' });
    fireEvent.click(item);
    expect(useGameStore.getState().selectedPolity).toBe('BBB');
    expect(item).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('heading', { level: 2, name: 'Polity BBB' })).toBeInTheDocument();
  });

  it('a selection made elsewhere (the map) is reflected in the list', () => {
    useBundle(fixture());
    render(<CountrySelectScreen />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show non-playable' }));
    act(() => useGameStore.getState().select('CCC'));
    expect(within(list()).getByRole('button', { name: /Polity CCC/ })).toHaveAttribute('aria-current', 'true');
    expect(within(list()).getByRole('button', { name: 'Polity AAA' })).not.toHaveAttribute('aria-current');
  });

  it('a map selection in a collapsed group expands it and scrolls the entry into view', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    useBundle(fixture());
    render(<CountrySelectScreen />);
    fireEvent.click(within(list()).getByRole('button', { name: 'Europe (1)' }));
    expect(within(list()).queryByRole('button', { name: 'Polity AAA' })).toBeNull();
    act(() => useGameStore.getState().select('AAA'));
    expect(within(list()).getByRole('button', { name: 'Europe (1)' })).toHaveAttribute('aria-expanded', 'true');
    const item = within(list()).getByRole('button', { name: 'Polity AAA' });
    expect(item).toHaveAttribute('aria-current', 'true');
    expect(scroll.mock.contexts).toContain(item);
  });

  it('a map selection of a non-playable polity switches on "Show non-playable" and scrolls to it', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    useBundle(fixture());
    render(<CountrySelectScreen />);
    const toggle = screen.getByRole('checkbox', { name: 'Show non-playable' });
    expect(toggle).not.toBeChecked();
    act(() => useGameStore.getState().select('CCC'));
    expect(toggle).toBeChecked();
    const item = within(list()).getByRole('button', { name: /Polity CCC/ });
    expect(item).toHaveAttribute('aria-current', 'true');
    expect(scroll.mock.contexts).toContain(item);
  });

  it('filters the list by the search box, across names and aliases, with a no-match message', () => {
    const b = fixture();
    pol(b, 'BBB').aliases = ['Bravoland'];
    useBundle(b);
    render(<CountrySelectScreen />);
    const search = screen.getByRole('searchbox', { name: 'Search countries' });
    fireEvent.change(search, { target: { value: 'bravo' } });
    expect(within(list()).getByRole('button', { name: 'Polity BBB' })).toBeInTheDocument();
    expect(within(list()).queryByRole('button', { name: 'Polity AAA' })).toBeNull();
    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(screen.getByText('No country matches “zzz”.')).toBeInTheDocument();
  });
});
