import { act, render, screen } from '@testing-library/react';
import { App } from '../../src/ui/App';
import { initI18n } from '../../src/i18n';
import { useGameStore } from '../../src/store/gameStore';
import { toScenarioInput } from '../../src/content/toScenarioInput';
import { createInitialState } from '../../src/engine';
import { minimalBundle } from '../content/fixtures/minimalBundle';

const realLoad = useGameStore.getState().load;

beforeAll(() => initI18n('en'));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  useGameStore.setState({ load: realLoad });
});

function ready(screenName: 'select' | 'game' | 'credits'): void {
  const b = minimalBundle();
  useGameStore.setState({
    status: 'ready',
    bundle: b,
    state: createInitialState(toScenarioInput(b), { playerPolity: screenName === 'game' ? 'AAA' : null, seed: 1 }),
    screen: screenName,
    lang: 'en',
    selectedPolity: null,
    hoveredPolity: null,
  });
}

it('loads the 1936 scenario on mount and shows a translated loading state', async () => {
  let resolve: () => void = () => {};
  const load = vi.fn<(id: string) => Promise<void>>(() => {
    useGameStore.setState({ status: 'loading' });
    return new Promise<void>((r) => (resolve = r));
  });
  useGameStore.setState({ load, status: 'idle', bundle: null, state: null });
  render(<App />);
  expect(load).toHaveBeenCalledWith('1936-01-01');
  expect(screen.getByRole('heading', { name: 'World at War – 1936' })).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Loading the 1936 scenario…');
  await act(async () => resolve());
});

it('shows a translated error with a retry button when loading fails', async () => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
  useGameStore.setState({ status: 'idle', bundle: null, state: null });
  render(<App />);
  expect(await screen.findByRole('alert')).toHaveTextContent('The scenario could not be loaded.');
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
});

it.each([
  ['select', 'Choose a country on the map or in the list.'],
  ['game', 'Time controls arrive in Stage 2.'],
  ['credits', 'Credits'],
] as const)('switches on the %s screen', (name, text) => {
  const load = vi.fn(() => Promise.resolve());
  ready(name);
  useGameStore.setState({ load });
  render(<App />);
  expect(screen.getAllByText(text).length).toBeGreaterThan(0);
});
