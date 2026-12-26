import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { initI18n } from '../../../src/i18n';
import { serializeSave } from '../../../src/persistence/saveFormat';
import { useGameStore } from '../../../src/store/gameStore';
import { GameScreen } from '../../../src/ui/game/GameScreen';
import { minimalBundle } from '../../content/fixtures/minimalBundle';
import { readyStore, settle, uiSim } from '../simHarness';

const timeBar = () => screen.getByRole('group', { name: 'Game time' });
const playButton = () => within(timeBar()).getByRole('button', { name: 'Play' });

let sim: ReturnType<typeof uiSim>;

/**
 * Space on `el` as a browser does it: keydown, keyup, and, on a button, a click unless either key
 * event was cancelled. jsdom sends only what is dispatched, so the click is synthesised here.
 */
function pressSpace(el: HTMLElement): void {
  el.focus();
  const down = fireEvent.keyDown(el, { key: ' ', code: 'Space' });
  const up = fireEvent.keyUp(el, { key: ' ', code: 'Space' });
  if (down && up && el instanceof HTMLButtonElement) fireEvent.click(el);
}

beforeAll(() => initI18n('en'));
afterAll(() => initI18n('en'));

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

  it('click Speed 3, then Space toggles pause and does not change speed', () => {
    render(<GameScreen />);
    const speed3 = within(timeBar()).getByRole('button', { name: 'Speed 3' });
    // A mouse click focuses the button in real browsers.
    speed3.focus();
    fireEvent.click(speed3);
    expect(useGameStore.getState().speed).toBe(3);
    useGameStore.getState().setSpeed(2);
    pressSpace(speed3);
    expect(useGameStore.getState().running).toBe(true);
    expect(useGameStore.getState().speed).toBe(2);
    pressSpace(speed3);
    expect(useGameStore.getState().running).toBe(false);
  });

  it('focus Change country, Space toggles pause and the game is still running', () => {
    render(<GameScreen />);
    pressSpace(screen.getByRole('button', { name: 'Change country' }));
    const s = useGameStore.getState();
    expect(s.running).toBe(true);
    expect(s.screen).toBe('game');
    expect(s.state?.playerPolity).toBe('AAA');
    expect(sim.disposed()).toBe(0);
  });

  it('open and close Saves, then Space toggles pause and the dialog stays closed', async () => {
    render(<GameScreen />);
    fireEvent.click(within(timeBar()).getByRole('button', { name: 'Saves' }));
    await act(settle);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    const saves = within(timeBar()).getByRole('button', { name: 'Saves' });
    expect(document.activeElement).toBe(saves);
    pressSpace(saves);
    expect(useGameStore.getState().running).toBe(true);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Space while the Saves dialog is open does not toggle pause', async () => {
    render(<GameScreen />);
    fireEvent.click(within(timeBar()).getByRole('button', { name: 'Saves' }));
    await act(settle);
    const dialog = screen.getByRole('dialog');
    expect(document.activeElement).toBe(dialog);
    fireEvent.keyDown(dialog, { key: ' ', code: 'Space' });
    pressSpace(within(dialog).getByRole('button', { name: 'Save in Slot 1' }));
    expect(useGameStore.getState().running).toBe(false);
  });

  it.each([
    ['textarea', () => document.createElement('textarea')],
    ['select', () => document.createElement('select')],
    [
      'contentEditable',
      () => {
        const div = document.createElement('div');
        div.setAttribute('contenteditable', 'true');
        return div;
      },
    ],
  ])('Space in a %s does not toggle pause', (_, make) => {
    render(<GameScreen />);
    const el = document.body.appendChild(make());
    el.tabIndex = 0;
    el.focus();
    fireEvent.keyDown(el, { key: ' ', code: 'Space' });
    expect(useGameStore.getState().running).toBe(false);
    el.remove();
  });

  it('shows a translated alert in the time bar when the sim fails, saves are unavailable or an autosave fails', async () => {
    render(<GameScreen />);
    expect(within(timeBar()).queryByRole('alert')).toBeNull();
    act(() => useGameStore.setState({ saveError: 'simFailed' }));
    expect(within(timeBar()).getByRole('alert')).toHaveTextContent('The simulation stopped with an error.');
    act(() => useGameStore.setState({ saveError: 'storageUnavailable' }));
    expect(within(timeBar()).getByRole('alert')).toHaveTextContent('Saves are unavailable in this browser.');
    expect(within(timeBar()).getByRole('alert')).not.toHaveTextContent(/saving failed/i);
    act(() => useGameStore.setState({ saveError: 'storageFailed' }));
    expect(within(timeBar()).getByRole('alert')).toHaveTextContent('Saving failed. Open Saves for details.');
    await act(() => initI18n('sv'));
    expect(within(screen.getByRole('group', { name: 'Speltid' })).getByRole('alert')).toHaveTextContent('Det gick inte att spara.');
    act(() => useGameStore.setState({ saveError: 'storageUnavailable' }));
    expect(within(screen.getByRole('group', { name: 'Speltid' })).getByRole('alert')).toHaveTextContent(
      'Sparning är inte tillgänglig i den här webbläsaren.',
    );
    act(() => useGameStore.setState({ saveError: 'simFailed' }));
    expect(within(screen.getByRole('group', { name: 'Speltid' })).getByRole('alert')).toHaveTextContent('Simuleringen stoppades av ett fel.');
    await act(() => initI18n('en'));
    // A load error belongs to the dialog only.
    act(() => useGameStore.setState({ saveError: 'dataVersionMismatch' }));
    expect(within(timeBar()).queryByRole('alert')).toBeNull();
  });

  describe('while the Saves dialog is open, wherever focus is', () => {
    async function openWithOccupiedSlot1(): Promise<HTMLElement> {
      await sim.saveStore.write(serializeSave(useGameStore.getState().state!, 'slot1', '2026-12-24T09:00:00.000Z'));
      render(<GameScreen />);
      fireEvent.click(within(timeBar()).getByRole('button', { name: 'Saves' }));
      await act(settle);
      return within(screen.getByRole('dialog')).getByRole('listitem', { name: 'Slot 1' });
    }
    const spaceOnBody = () => {
      fireEvent.keyDown(document.body, { key: ' ', code: 'Space' });
      fireEvent.keyUp(document.body, { key: ' ', code: 'Space' });
    };

    it('click Save on an occupied slot, then Space on <body> does not toggle pause', async () => {
      const slot1 = await openWithOccupiedSlot1();
      fireEvent.click(within(slot1).getByRole('button', { name: 'Save in Slot 1' }));
      // Focus moves to Cancel on purpose instead of falling to <body>.
      expect(document.activeElement).toBe(within(slot1).getByRole('button', { name: 'Cancel' }));
      spaceOnBody();
      expect(useGameStore.getState().running).toBe(false);
    });

    it('the same after Cancel, which returns focus to Save', async () => {
      const slot1 = await openWithOccupiedSlot1();
      fireEvent.click(within(slot1).getByRole('button', { name: 'Save in Slot 1' }));
      fireEvent.click(within(slot1).getByRole('button', { name: 'Cancel' }));
      expect(document.activeElement).toBe(within(slot1).getByRole('button', { name: 'Save in Slot 1' }));
      spaceOnBody();
      expect(useGameStore.getState().running).toBe(false);
    });

    it('after the dialog closes, Space toggles pause again', async () => {
      await openWithOccupiedSlot1();
      spaceOnBody();
      expect(useGameStore.getState().running).toBe(false);
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
      spaceOnBody();
      expect(useGameStore.getState().running).toBe(true);
    });
  });
});
