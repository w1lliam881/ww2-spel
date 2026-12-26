import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { initI18n } from '../../../src/i18n';
import { useGameStore } from '../../../src/store/gameStore';
import { GameScreen } from '../../../src/ui/game/GameScreen';
import { minimalBundle } from '../../content/fixtures/minimalBundle';
import { readyStore, uiSim } from '../simHarness';

const timeBar = () => screen.getByRole('group', { name: 'Game time' });
const playButton = () => within(timeBar()).getByRole('button', { name: 'Play' });

let sim: ReturnType<typeof uiSim>;

beforeAll(() => initI18n('en'));

beforeEach(() => {
  sim = uiSim();
  readyStore(minimalBundle());
  useGameStore.getState().startGame('AAA');
});

describe('TimeBar', () => {
  it('shows the game date, a play button that is not pressed, five speed buttons and a Saves button', () => {
    render(<GameScreen />);
    expect(within(timeBar()).getByText('1 January 1936')).toBeInTheDocument();
    expect(playButton()).toHaveAttribute('aria-pressed', 'false');
    for (const n of [1, 2, 3, 4, 5]) expect(within(timeBar()).getByRole('button', { name: `Speed ${n}` })).toBeInTheDocument();
    expect(within(timeBar()).getByRole('button', { name: 'Speed 1' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(timeBar()).getByRole('button', { name: 'Saves' })).toBeInTheDocument();
  });

  it('the play button runs time and the date follows the sim', () => {
    render(<GameScreen />);
    fireEvent.click(playButton());
    expect(useGameStore.getState().running).toBe(true);
    expect(playButton()).toHaveAttribute('aria-pressed', 'true');
    act(() => sim.step(1000));
    expect(within(timeBar()).getByText('2 January 1936')).toBeInTheDocument();
    fireEvent.click(playButton());
    expect(useGameStore.getState().running).toBe(false);
    expect(playButton()).toHaveAttribute('aria-pressed', 'false');
  });

  it('clicking "Speed 4" calls setSpeed(4) and marks it pressed', () => {
    const setSpeed = vi.spyOn(useGameStore.getState(), 'setSpeed');
    // The component reads the action from the store, so put the spy there.
    useGameStore.setState({ setSpeed });
    render(<GameScreen />);
    fireEvent.click(within(timeBar()).getByRole('button', { name: 'Speed 4' }));
    expect(setSpeed).toHaveBeenCalledWith(4);
    expect(useGameStore.getState().speed).toBe(4);
    expect(within(timeBar()).getByRole('button', { name: 'Speed 4' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(timeBar()).getByRole('button', { name: 'Speed 1' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('Space toggles pause', () => {
    render(<GameScreen />);
    fireEvent.keyDown(document.body, { key: ' ', code: 'Space' });
    expect(useGameStore.getState().running).toBe(true);
    fireEvent.keyDown(document.body, { key: ' ', code: 'Space' });
    expect(useGameStore.getState().running).toBe(false);
  });

  it('Space while the search <input> is focused does not toggle pause', () => {
    render(
      <>
        <input type="search" aria-label="Search countries" />
        <GameScreen />
      </>,
    );
    const input = screen.getByRole('searchbox', { name: 'Search countries' });
    input.focus();
    fireEvent.keyDown(input, { key: ' ', code: 'Space' });
    expect(useGameStore.getState().running).toBe(false);
  });

  it('Space on the focused play button toggles exactly once', () => {
    render(<GameScreen />);
    const button = playButton();
    button.focus();
    // A browser turns Space on a focused button into keydown, keyup and one click; jsdom sends only
    // what is dispatched, so dispatch all three. The click is the only toggle.
    const notCancelled = fireEvent.keyDown(button, { key: ' ', code: 'Space' });
    fireEvent.keyUp(button, { key: ' ', code: 'Space' });
    if (notCancelled) fireEvent.click(button);
    expect(useGameStore.getState().running).toBe(true);
    expect(button).toHaveAttribute('aria-pressed', 'true');
  });

  it('Space with a modifier or held down does not toggle pause', () => {
    render(<GameScreen />);
    fireEvent.keyDown(document.body, { key: ' ', code: 'Space', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: ' ', code: 'Space', repeat: true });
    expect(useGameStore.getState().running).toBe(false);
  });
});
