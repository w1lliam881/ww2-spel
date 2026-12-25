import { fireEvent, render, screen } from '@testing-library/react';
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
  it('shows the player polity, the game date and the Stage 2 notice', () => {
    render(<GameScreen />);
    const banner = screen.getByRole('banner');
    expect(banner).toHaveTextContent('Polity AAA');
    expect(banner).toHaveTextContent('1 January 1936');
    expect(screen.getByRole('status')).toHaveTextContent('Time controls arrive in Stage 2.');
  });

  it('returns to the selection screen', () => {
    render(<GameScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Change country' }));
    expect(useGameStore.getState().screen).toBe('select');
    expect(useGameStore.getState().state?.playerPolity).toBeNull();
  });
});
