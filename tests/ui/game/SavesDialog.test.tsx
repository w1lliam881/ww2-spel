import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { initI18n } from '../../../src/i18n';
import { serializeSave } from '../../../src/persistence/saveFormat';
import { useGameStore } from '../../../src/store/gameStore';
import { GameScreen } from '../../../src/ui/game/GameScreen';
import { minimalBundle } from '../../content/fixtures/minimalBundle';
import { readyStore, settle, uiSim } from '../simHarness';

let sim: ReturnType<typeof uiSim>;

beforeAll(() => initI18n('en'));
afterAll(() => initI18n('en'));

beforeEach(async () => {
  await initI18n('en');
  sim = uiSim();
  readyStore(minimalBundle());
  useGameStore.getState().startGame('AAA');
  await act(settle);
});

const dialog = () => screen.getByRole('dialog', { name: 'Saves' });
const slot = (name: string) => within(dialog()).getByRole('listitem', { name });

async function openDialog(): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Saves' }));
  await act(settle);
}

/** A stored record whose state carries another data version, for the mismatch error. */
async function storeOtherDataVersion(slotId: 'slot1' | 'slot2'): Promise<void> {
  const state = structuredClone(useGameStore.getState().state!);
  state.dataVersion = '9.9.9';
  await sim.saveStore.write(serializeSave(state, slotId, '2026-12-24T09:00:00.000Z'));
}

describe('SavesDialog', () => {
  it('lists the four slots, empty at first, with no Save button on the autosave', async () => {
    render(<GameScreen />);
    await openDialog();
    for (const name of ['Autosave', 'Slot 1', 'Slot 2', 'Slot 3']) expect(slot(name)).toHaveTextContent('Empty');
    expect(within(slot('Autosave')).queryByRole('button', { name: /^Save/ })).toBeNull();
    expect(within(slot('Autosave')).getByRole('button', { name: 'Load Autosave' })).toBeDisabled();
    expect(within(slot('Slot 1')).getByRole('button', { name: 'Save in Slot 1' })).toBeEnabled();
    expect(within(slot('Slot 1')).getByRole('button', { name: 'Load Slot 1' })).toBeDisabled();
  });

  it('says the autosave is written once a month, in en and sv', async () => {
    const view = render(<GameScreen />);
    await openDialog();
    expect(slot('Autosave')).toHaveTextContent('Saved automatically once a month.');
    expect(slot('Autosave')).not.toHaveTextContent('1st');
    view.unmount();
    await act(() => initI18n('sv'));
    render(<GameScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Sparade spel' }));
    await act(settle);
    const d = screen.getByRole('dialog', { name: 'Sparade spel' });
    expect(within(d).getByRole('listitem', { name: 'Autosparning' })).toHaveTextContent('Sparas automatiskt en gång i månaden.');
  });

  it('saves to an empty slot at once and then shows its date and country', async () => {
    render(<GameScreen />);
    await openDialog();
    fireEvent.click(within(slot('Slot 2')).getByRole('button', { name: 'Save in Slot 2' }));
    await act(settle);
    expect(slot('Slot 2')).toHaveTextContent('1 January 1936');
    expect(slot('Slot 2')).toHaveTextContent('Polity AAA');
    expect(slot('Slot 2')).not.toHaveTextContent('Empty');
    expect(within(slot('Slot 2')).getByRole('button', { name: 'Load Slot 2' })).toBeEnabled();
  });

  it('asks before saving over an occupied slot, and Cancel keeps the old save', async () => {
    const old = structuredClone(useGameStore.getState().state!);
    await sim.saveStore.write(serializeSave(old, 'slot1', '2026-12-24T09:00:00.000Z'));
    useGameStore.getState().togglePause();
    act(() => sim.step(3000));
    useGameStore.getState().togglePause();
    render(<GameScreen />);
    await openDialog();
    fireEvent.click(within(slot('Slot 1')).getByRole('button', { name: 'Save in Slot 1' }));
    await act(settle);
    expect(within(slot('Slot 1')).getByText('Replace the save in Slot 1?')).toBeInTheDocument();
    expect(((await sim.saveStore.read('slot1')) as { meta: { tick: number } }).meta.tick).toBe(0);
    fireEvent.click(within(slot('Slot 1')).getByRole('button', { name: 'Cancel' }));
    await act(settle);
    expect(within(slot('Slot 1')).queryByText('Replace the save in Slot 1?')).toBeNull();
    expect(((await sim.saveStore.read('slot1')) as { meta: { tick: number } }).meta.tick).toBe(0);

    fireEvent.click(within(slot('Slot 1')).getByRole('button', { name: 'Save in Slot 1' }));
    fireEvent.click(within(slot('Slot 1')).getByRole('button', { name: 'Replace' }));
    await act(settle);
    expect(((await sim.saveStore.read('slot1')) as { meta: { tick: number } }).meta.tick).toBe(3);
    expect(slot('Slot 1')).toHaveTextContent('4 January 1936');
  });

  it('shows an unreadable slot as occupied with its reason, disables Load and asks before saving over it', async () => {
    const state = useGameStore.getState().state!;
    const tooNew = serializeSave(state, 'slot1', '2026-12-24T09:00:00.000Z');
    await sim.saveStore.write({ ...tooNew, meta: { ...tooNew.meta, formatVersion: 99 } });
    const damaged = serializeSave(state, 'slot2', '2026-12-24T09:00:00.000Z');
    await sim.saveStore.write({ ...damaged, meta: { ...damaged.meta, date: 42 as unknown as string } });
    render(<GameScreen />);
    await openDialog();
    expect(slot('Slot 1')).toHaveTextContent('From a newer version of the game');
    expect(slot('Slot 2')).toHaveTextContent('Damaged');
    for (const name of ['Slot 1', 'Slot 2']) {
      expect(slot(name)).not.toHaveTextContent('Empty');
      expect(within(slot(name)).getByRole('button', { name: `Load ${name}` })).toBeDisabled();
    }
    fireEvent.click(within(slot('Slot 2')).getByRole('button', { name: 'Save in Slot 2' }));
    expect(within(slot('Slot 2')).getByText('Replace the save in Slot 2?')).toBeInTheDocument();
  });

  it('loads a save into the running game, pauses and closes', async () => {
    const saved = structuredClone(useGameStore.getState().state!);
    await sim.saveStore.write(serializeSave(saved, 'slot3', '2026-12-24T09:00:00.000Z'));
    useGameStore.getState().togglePause();
    act(() => sim.step(5000));
    expect(useGameStore.getState().state?.tick).toBe(5);
    render(<GameScreen />);
    await openDialog();
    fireEvent.click(within(slot('Slot 3')).getByRole('button', { name: 'Load Slot 3' }));
    await act(settle);
    expect(useGameStore.getState().state?.tick).toBe(0);
    expect(useGameStore.getState().running).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a dataVersionMismatch error renders the en text and leaves the running game untouched', async () => {
    await storeOtherDataVersion('slot1');
    const before = useGameStore.getState().state;
    render(<GameScreen />);
    await openDialog();
    fireEvent.click(within(slot('Slot 1')).getByRole('button', { name: 'Load Slot 1' }));
    await act(settle);
    expect(within(dialog()).getByRole('alert')).toHaveTextContent('This save was made with different game data and cannot be loaded.');
    expect(useGameStore.getState().state).toBe(before);
  });

  it('a dataVersionMismatch error renders the sv text', async () => {
    await storeOtherDataVersion('slot1');
    await act(() => initI18n('sv'));
    render(<GameScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Sparade spel' }));
    await act(settle);
    const d = screen.getByRole('dialog', { name: 'Sparade spel' });
    fireEvent.click(within(within(d).getByRole('listitem', { name: 'Plats 1' })).getByRole('button', { name: 'Ladda Plats 1' }));
    await act(settle);
    expect(within(d).getByRole('alert')).toHaveTextContent('Sparfilen gjordes med andra speldata och kan inte laddas.');
  });

  it('simFailed asks the player to load a save or start a new game, and storage errors say read from write', async () => {
    render(<GameScreen />);
    await openDialog();
    const alertText = () => within(dialog()).getByRole('alert').textContent;
    act(() => useGameStore.setState({ saveError: 'simFailed' }));
    expect(alertText()).toBe('The simulation stopped because of an error. Load a save or start a new game.');
    act(() => useGameStore.setState({ saveError: 'storageUnavailable' }));
    expect(alertText()).toMatch(/^Saves are unavailable in this browser\./);
    act(() => useGameStore.setState({ saveError: 'storageFailed' }));
    expect(alertText()).toMatch(/^The game could not be saved\./);
    await act(() => initI18n('sv'));
    act(() => useGameStore.setState({ saveError: 'simFailed' }));
    expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent(
      'Simuleringen stoppades på grund av ett fel. Ladda ett sparat spel eller starta ett nytt.',
    );
  });

  it('has an en and an sv message for every save error code', async () => {
    const codes = ['corrupt', 'tooNew', 'dataVersionMismatch', 'scenarioMismatch', 'empty', 'storageUnavailable', 'storageFailed', 'simFailed'] as const;
    const texts = { en: [] as string[], sv: [] as string[] };
    for (const lang of ['en', 'sv'] as const) {
      await act(() => initI18n(lang));
      const view = render(<GameScreen />);
      fireEvent.click(screen.getByRole('button', { name: lang === 'en' ? 'Saves' : 'Sparade spel' }));
      for (const code of codes) {
        act(() => useGameStore.setState({ saveError: code }));
        const text = within(screen.getByRole('dialog')).getByRole('alert').textContent ?? '';
        expect(text, `${lang} ${code}`).not.toMatch(/saves\.error|^$/);
        texts[lang].push(text);
      }
      view.unmount();
    }
    expect(new Set(texts.en).size).toBe(codes.length);
    expect(new Set(texts.sv).size).toBe(codes.length);
    for (let i = 0; i < codes.length; i++) expect(texts.sv[i], codes[i]).not.toBe(texts.en[i]);
  });

  it('closes with the Close button and with Escape', async () => {
    render(<GameScreen />);
    await openDialog();
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await openDialog();
    fireEvent.keyDown(dialog(), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
