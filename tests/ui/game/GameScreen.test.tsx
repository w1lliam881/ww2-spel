import { fireEvent, render, screen, within } from '@testing-library/react';
import { initI18n } from '../../../src/i18n';
import { useGameStore } from '../../../src/store/gameStore';
import { toScenarioInput } from '../../../src/content/toScenarioInput';
import { createInitialState } from '../../../src/engine';
import { GameScreen } from '../../../src/ui/game/GameScreen';
import { minimalBundle } from '../../content/fixtures/minimalBundle';

beforeAll(() => initI18n('en'));

beforeEach(() => {
  const b = minimalBundle();
  useGameStore.setState({
    status: 'ready',
    bundle: b,
    state: createInitialState(toScenarioInput(b), { playerPolity: 'AAA', seed: 1 }),
    screen: 'game',
    lang: 'en',
    selectedPolity: 'AAA',
    hoveredPolity: null,
  });
});

describe('GameScreen', () => {
  it('shows the player polity and the time bar with the game date, and no Stage 1 notice', () => {
    const { container } = render(<GameScreen />);
    // The top bar; the info panel's own <header> is reported as a banner too.
    const banner = container.querySelector<HTMLElement>('header.top-bar')!;
    expect(banner).toHaveTextContent('Polity AAA');
    expect(within(banner).getByRole('group', { name: 'Game time' })).toHaveTextContent('1 January 1936');
    expect(screen.queryByText(/Time controls arrive in Stage 2/)).toBeNull();
  });

  it('shows the info panel of the selected polity, with its simulated values', () => {
    render(<GameScreen />);
    const panel = screen.getByRole('complementary', { name: 'Country information' });
    expect(within(panel).getByRole('heading', { level: 2, name: 'Polity AAA' })).toBeInTheDocument();
    expect(within(panel).getByRole('region', { name: 'Now (simulated)' })).toBeInTheDocument();
  });

  it('shows no info panel when nothing is selected', () => {
    useGameStore.setState({ selectedPolity: null });
    render(<GameScreen />);
    expect(screen.queryByRole('complementary', { name: 'Country information' })).toBeNull();
  });

  it('returns to the selection screen', () => {
    render(<GameScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Change country' }));
    expect(useGameStore.getState().screen).toBe('select');
    expect(useGameStore.getState().state?.playerPolity).toBeNull();
  });
});
