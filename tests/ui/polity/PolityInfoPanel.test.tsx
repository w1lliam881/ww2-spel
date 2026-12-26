import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { initI18n } from '../../../src/i18n';
import { configureSim, useGameStore } from '../../../src/store/gameStore';
import { createMemorySaveStore } from '../../../src/persistence/saveStore';
import { createInProcessSimClient } from '../../../src/worker/simClient';
import { fakeTime } from '../../worker/fakeTime';
import { toScenarioInput } from '../../../src/content/toScenarioInput';
import { advance, createInitialState, type GameState } from '../../../src/engine';
import type { PolityData, ScenarioBundle } from '../../../src/content/schema';
import { PolityInfoPanel } from '../../../src/ui/polity/PolityInfoPanel';
import { minimalBundle, pol, unknownFact } from '../../content/fixtures/minimalBundle';
import { bundleWithReal } from '../realData';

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

function row(list: HTMLElement, label: string): HTMLElement {
  const li = within(list).getByText(label).closest('li');
  if (!li) throw new Error(`no row ${label}`);
  return li;
}

const historical = () => screen.getByRole('region', { name: '1 January 1936 (historical)' });
const statusList = () => screen.getByRole('list', { name: 'Status' });
const gameSection = () => screen.getByRole('region', { name: 'Game values (design choices)' });

beforeAll(() => initI18n('en'));

// "Play as" starts a sim: run it in-process on a clock that never moves (jsdom has no Worker or IndexedDB).
beforeEach(() => {
  const time = fakeTime();
  configureSim({ createClient: (s) => createInProcessSimClient(s, { now: time.now, schedule: time.schedule }), saveStore: createMemorySaveStore() });
});

describe('PolityInfoPanel', () => {
  it('renders "Unknown" for every row of a polity whose facts are all unknown, with no NaN, undefined or null text', () => {
    const b = minimalBundle();
    const a = pol(b, 'AAA');
    const facts: (keyof PolityData)[] = [
      'officialName',
      'legalStatus',
      'deFactoStatus',
      'recognition',
      'capital',
      'headOfState',
      'headOfGovernment',
      'governmentDescription',
      'regimeCategory',
      'population',
      'gdpPerCapita',
    ];
    for (const k of facts) (a as Record<string, unknown>)[k] = unknownFact();
    a.relationships = [];
    useBundle(b);
    const { container } = render(<PolityInfoPanel polityId="AAA" />);

    const rows = within(historical()).getAllByRole('listitem');
    // official name, capital, head of state, head of government, government, population, GDP per capita,
    // legal status, de facto status, recognition
    expect(rows).toHaveLength(10);
    for (const r of rows) expect(within(r).getAllByText('Unknown').length).toBeGreaterThanOrEqual(1);
    expect(row(gameSection(), 'Regime category')).toHaveTextContent('Unknown');
    expect(container.textContent).not.toMatch(/NaN|undefined|null/);
  });

  it('shows the ✓ badge for a verified fact, with both source titles in its tooltip', () => {
    const b = minimalBundle();
    pol(b, 'AAA').capital = { value: { name: { en: 'Alphaville' }, lon: 1, lat: 2 }, confidence: 'verified', sources: ['s1', 's2'] };
    useBundle(b);
    render(<PolityInfoPanel polityId="AAA" />);
    const capital = row(historical(), 'Capital');
    expect(capital).toHaveTextContent('Alphaville');
    expect(within(capital).getByText('✓')).toBeInTheDocument();
    expect(within(capital).getByText('Verified')).toBeInTheDocument();
    const tip = within(capital).getByRole('tooltip');
    expect(tip).toHaveTextContent('Source s1');
    expect(tip).toHaveTextContent('Source s2');
  });

  it('puts the note of an estimated fact in its tooltip, with the ≈ badge', () => {
    useBundle(minimalBundle());
    render(<PolityInfoPanel polityId="AAA" />);
    const population = row(historical(), 'Population');
    expect(population).toHaveTextContent('1,000,000');
    expect(within(population).getByText('≈')).toBeInTheDocument();
    expect(within(population).getByRole('tooltip')).toHaveTextContent('single source; not cross-checked');
  });

  it('"Play as" on a playable polity starts the game', () => {
    useBundle(minimalBundle());
    render(<PolityInfoPanel polityId="AAA" />);
    fireEvent.click(screen.getByRole('button', { name: 'Play as Polity AAA' }));
    expect(useGameStore.getState().screen).toBe('game');
    expect(useGameStore.getState().state?.playerPolity).toBe('AAA');
  });

  it('"Play as" is disabled for a colony, and says why', () => {
    const b = minimalBundle();
    pol(b, 'CCC').playability = { playable: false, rationale: 'Dependency: not playable in Stage 1.' };
    useBundle(b);
    render(<PolityInfoPanel polityId="CCC" />);
    const button = screen.getByRole('button', { name: 'Play as Polity CCC' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(/Dependency: not playable in Stage 1\./);
    fireEvent.click(button);
    expect(useGameStore.getState().screen).toBe('select');
  });

  it('shows Manchukuo as a partially recognised state, a client of Japan and claimed by China, in three distinct rows, with playability apart', () => {
    useBundle(bundleWithReal(['MAN', 'JPN', 'CHN']));
    render(<PolityInfoPanel polityId="MAN" />);
    const list = statusList();
    const rows = ['Partially recognised state', 'Client of Japan', 'Claimed by China'].map((text) => {
      const li = within(list).getByText(text).closest('li');
      expect(li).not.toBeNull();
      return li;
    });
    expect(new Set(rows).size).toBe(3);
    for (const r of rows) expect(r?.querySelector('[data-confidence]')).not.toBeNull();

    const playable = screen.getByText('Playable (game design choice)');
    expect(list).not.toContainElement(playable);
    expect(historical()).not.toContainElement(playable);
    expect(gameSection()).toContainElement(playable);
    expect(gameSection()).toHaveTextContent('although de facto a Japanese client');
  });

  it('heads the facts "1 January 1936 (historical)" and keeps gameplay values outside it, labelled "Game value"', () => {
    useBundle(minimalBundle());
    render(<PolityInfoPanel polityId="AAA" />);
    const hist = historical();
    const game = gameSection();
    expect(hist).not.toHaveTextContent('Authoritarian');
    expect(hist).not.toHaveTextContent('Game value');
    expect(hist).not.toHaveTextContent('Playable');
    expect(row(game, 'Regime category')).toHaveTextContent('Authoritarian');
    expect(row(game, 'Regime category')).toHaveTextContent('Game value');
    expect(row(game, 'Playability')).toHaveTextContent('Game value');
    expect(row(game, 'Map colour')).toHaveTextContent('Game value');
  });

  it('lists the cited sources once each, by title', () => {
    const b = minimalBundle();
    pol(b, 'AAA').capital = { value: { name: { en: 'Alphaville' }, lon: 1, lat: 2 }, confidence: 'verified', sources: ['s1', 's2'] };
    useBundle(b);
    render(<PolityInfoPanel polityId="AAA" />);
    const sources = within(screen.getByRole('list', { name: 'Sources' })).getAllByRole('listitem');
    expect(sources.map((s) => s.textContent)).toEqual(['Source s1', 'Source s2']);
  });

  it('renders "Unknown" for an empty-string fact instead of a blank value', () => {
    const b = minimalBundle();
    pol(b, 'AAA').officialName = { value: { en: '' }, confidence: 'estimated', sources: ['s1'] };
    useBundle(b);
    render(<PolityInfoPanel polityId="AAA" />);
    expect(row(historical(), 'Official name')).toHaveTextContent('Unknown');
  });

  it('has no "Now (simulated)" section on the selection screen', () => {
    useBundle(minimalBundle());
    render(<PolityInfoPanel polityId="AAA" />);
    expect(screen.queryByRole('region', { name: 'Now (simulated)' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Why?' })).toBeNull();
  });
});

describe('PolityInfoPanel during a game', () => {
  function playing(b: ScenarioBundle, days: number): GameState {
    let s = createInitialState(toScenarioInput(b), { playerPolity: 'GER', seed: 1 });
    for (let i = 0; i < days; i++) s = advance(s, []);
    useGameStore.setState({ status: 'ready', bundle: b, state: s, screen: 'game', lang: 'en', selectedPolity: 'GER', hoveredPolity: null });
    return s;
  }
  const now = () => screen.getByRole('region', { name: 'Now (simulated)' });

  it('shows the historical and the simulated population, different after one simulated month', () => {
    const b = bundleWithReal(['GER']);
    const s = playing(b, 31);
    const { container } = render(<PolityInfoPanel polityId="GER" />);
    const historicalPop = row(historical(), 'Population');
    const simulatedPop = row(now(), 'Population');
    expect(historicalPop).toHaveTextContent('67,349,000');
    const simulated = s.polities.GER!.population!;
    expect(simulated).not.toBe(67349000);
    expect(simulatedPop).toHaveTextContent(simulated.toLocaleString('en-GB'));
    expect(simulatedPop).not.toHaveTextContent('67,349,000');
    expect(container.textContent).not.toMatch(/NaN/);
  });

  it('keeps the historical section exactly as on the selection screen', () => {
    const b = bundleWithReal(['GER']);
    useBundle(b);
    const select = render(<PolityInfoPanel polityId="GER" />);
    const before = historical().innerHTML.replace(/:r[0-9a-z]+:|«r[0-9a-z]+»|_r_[0-9a-z]+_/g, 'ID');
    select.unmount();
    playing(b, 31);
    render(<PolityInfoPanel polityId="GER" />);
    expect(historical().innerHTML.replace(/:r[0-9a-z]+:|«r[0-9a-z]+»|_r_[0-9a-z]+_/g, 'ID')).toBe(before);
  });

  it('puts "Now (simulated)" above the historical section during a game', () => {
    playing(bundleWithReal(['GER']), 31);
    render(<PolityInfoPanel polityId="GER" />);
    expect(now().compareDocumentPosition(historical()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('follows the sim: a later snapshot updates the simulated population', () => {
    const b = bundleWithReal(['GER']);
    const s = playing(b, 31);
    render(<PolityInfoPanel polityId="GER" />);
    let next = s;
    for (let i = 0; i < 29; i++) next = advance(next, []);
    act(() => useGameStore.setState({ state: next }));
    expect(row(now(), 'Population')).toHaveTextContent(next.polities.GER!.population!.toLocaleString('en-GB'));
  });

  it('shows "Not simulated" for a polity whose population is null, and no NaN', () => {
    const b = bundleWithReal(['GER']);
    pol(b, 'AAA').population = unknownFact();
    pol(b, 'AAA').populationGrowth = unknownFact();
    playing(b, 31);
    expect(useGameStore.getState().state?.polities.AAA?.population).toBeNull();
    const { container } = render(<PolityInfoPanel polityId="AAA" />);
    expect(row(now(), 'Population')).toHaveTextContent('Not simulated');
    expect(screen.queryByRole('button', { name: 'Why?' })).toBeNull();
    expect(container.textContent).not.toMatch(/NaN|undefined|null/);
  });

  it('"Why?" opens the explanation for that polity, and hides "Play as"', () => {
    const b = bundleWithReal(['GER']);
    playing(b, 31);
    render(<PolityInfoPanel polityId="GER" />);
    expect(screen.queryByRole('button', { name: /^Play as/ })).toBeNull();
    const why = screen.getByRole('button', { name: 'Why?' });
    expect(why).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(why);
    expect(why).toHaveAttribute('aria-expanded', 'true');
    const explanation = screen.getByRole('region', { name: 'Why did the population change?' });
    expect(explanation).toHaveTextContent('Maddison Project Database 2023');
    expect(explanation).toHaveTextContent('gameplay value');
  });
});
