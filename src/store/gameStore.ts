import { create } from 'zustand';
import { loadScenario } from '../content/loadScenario';
import type { PolityId, ScenarioBundle } from '../content/schema';
import { toScenarioInput } from '../content/toScenarioInput';
import { createInitialState, type GameState } from '../engine';
import { loadSave, SaveLoadError, serializeSave, shouldAutosave, type SaveLoadErrorCode, type SaveSlot } from '../persistence/saveFormat';
import { createIdbSaveStore, type SaveSlotInfo, type SaveStore } from '../persistence/saveStore';
import { createWorkerSimClient, type SimClient } from '../worker/simClient';
import type { SpeedIndex } from '../worker/simHost';

export type Screen = 'select' | 'game' | 'credits';
export type Lang = 'en' | 'sv';

/**
 * Why the last save action failed, for the UI to translate: a `loadSave` code, `empty` for loading an
 * empty slot, or `storageFailed` when the save store itself failed (e.g. IndexedDB is unavailable).
 */
export type SaveErrorCode = SaveLoadErrorCode | 'empty' | 'storageFailed';

export type SimDeps = {
  createClient(initial: GameState): SimClient;
  saveStore: SaveStore;
  /** Wall-clock ISO time for `SaveMeta.savedAt`. */
  clock(): string;
};

export type GameStore = {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  bundle: ScenarioBundle | null;
  state: GameState | null;
  screen: Screen;
  lang: Lang;
  selectedPolity: PolityId | null;
  hoveredPolity: PolityId | null;
  /** Whether game time runs. A game starts paused. */
  running: boolean;
  speed: SpeedIndex;
  /** The occupied save slots, as of the last `refreshSaves`. */
  saves: SaveSlotInfo[];
  saveError: SaveErrorCode | null;
  load(id: string): Promise<void>;
  select(id: PolityId | null): void;
  hover(id: PolityId | null): void;
  startGame(id: PolityId): void;
  openCredits(): void;
  back(): void;
  setLang(l: Lang): void;
  togglePause(): void;
  setSpeed(i: SpeedIndex): void;
  /** Saves the sim's current state (not the possibly older shown snapshot) to `slot`. */
  saveTo(slot: SaveSlot): Promise<void>;
  /** Loads `slot` into the running game and pauses; on failure sets `saveError` and keeps the game. */
  loadFrom(slot: SaveSlot): Promise<void>;
  refreshSaves(): Promise<void>;
};

let loadSeq = 0;

/** Fixed seed: every new game, and the selection-screen preview, uses seed 1. */
const SEED = 1;

const defaultDeps = (): SimDeps => ({
  createClient: createWorkerSimClient,
  saveStore: createIdbSaveStore(),
  clock: () => new Date().toISOString(),
});

let deps: SimDeps | null = null;
const simDeps = (): SimDeps => (deps ??= defaultDeps());

/** The running game's sim, or null outside a game. Only its snapshots reach the store. */
let client: SimClient | null = null;
let unsubscribe: (() => void) | null = null;
/** Date of the last state the store took from the sim, for the monthly autosave. */
let lastDate = '';

function stopSim(): void {
  unsubscribe?.();
  unsubscribe = null;
  client?.dispose();
  client = null;
}

/**
 * Replaces the sim dependencies (tests use an in-process client, a memory store and a fixed clock).
 * Disposes the running sim. Omitted fields keep the defaults: the worker client, the IndexedDB store
 * and the wall clock.
 */
export function configureSim(next: Partial<SimDeps>): void {
  stopSim();
  deps = { ...defaultDeps(), ...next };
}

export const useGameStore = create<GameStore>((set, get) => ({
  status: 'idle',
  error: null,
  bundle: null,
  state: null,
  screen: 'select',
  lang: 'en',
  selectedPolity: null,
  hoveredPolity: null,
  running: false,
  speed: 1,
  saves: [],
  saveError: null,

  async load(id) {
    const seq = ++loadSeq;
    stopSim();
    set({ running: false, status: 'loading', error: null, screen: 'select', selectedPolity: null, hoveredPolity: null });
    try {
      const bundle = await loadScenario(`${import.meta.env.BASE_URL}generated`, id);
      if (seq !== loadSeq) return;
      set({ status: 'ready', bundle, state: createInitialState(toScenarioInput(bundle), { playerPolity: null, seed: SEED }) });
    } catch (e) {
      if (seq !== loadSeq) return;
      set({ status: 'error', bundle: null, state: null, error: e instanceof Error ? e.message : String(e) });
    }
  },

  select: (selectedPolity) => set({ selectedPolity }),
  hover: (hoveredPolity) => set({ hoveredPolity }),

  startGame(id) {
    const { bundle, status } = get();
    if (status !== 'ready' || !bundle) throw new Error('scenario not loaded');
    // Throws (leaving the store and any running sim untouched) for an unknown or non-playable polity.
    const state = createInitialState(toScenarioInput(bundle), { playerPolity: id, seed: SEED });
    stopSim();
    const c = simDeps().createClient(state);
    client = c;
    lastDate = state.date;
    unsubscribe = c.onSnapshot((snapshot) => {
      // A late snapshot of a disposed sim (Back, or a new game) must not overwrite the new state.
      if (client !== c) return;
      const prev = lastDate;
      lastDate = snapshot.date;
      set({ state: snapshot });
      if (shouldAutosave(prev, snapshot.date)) void autosave(snapshot);
    });
    set({ state, screen: 'game', running: false, speed: 1, saveError: null });
    void get().refreshSaves();
  },

  openCredits: () => set({ screen: 'credits' }),

  back() {
    const { bundle, screen } = get();
    stopSim();
    set({ running: false });
    if (screen === 'game' && bundle) {
      set({ screen: 'select', state: createInitialState(toScenarioInput(bundle), { playerPolity: null, seed: SEED }) });
    } else {
      set({ screen: 'select' });
    }
  },

  setLang: (lang) => set({ lang }),

  togglePause() {
    if (!client) return;
    const running = !get().running;
    if (running) client.play();
    else client.pause();
    set({ running });
  },

  setSpeed(speed) {
    client?.setSpeed(speed);
    set({ speed });
  },

  async saveTo(slot) {
    const c = client;
    if (!c) return;
    let state: GameState;
    try {
      state = await c.getState();
    } catch {
      return; // The game was left before the sim answered.
    }
    if (await writeSave(state, slot)) set({ saveError: null });
  },

  async loadFrom(slot) {
    const { bundle } = get();
    const c = client;
    if (!c || !bundle) return;
    let raw: unknown;
    try {
      raw = await simDeps().saveStore.read(slot);
    } catch {
      set({ saveError: 'storageFailed' });
      return;
    }
    if (client !== c) return;
    if (raw === null) {
      set({ saveError: 'empty' });
      return;
    }
    let state: GameState;
    try {
      state = loadSave(raw, { dataVersion: bundle.manifest.dataVersion, scenarioId: bundle.manifest.id });
    } catch (e) {
      if (!(e instanceof SaveLoadError)) throw e;
      set({ saveError: e.code });
      return;
    }
    c.pause();
    c.replace(state);
    lastDate = state.date;
    set({ state, running: false, saveError: null });
  },

  async refreshSaves() {
    try {
      set({ saves: await simDeps().saveStore.list() });
    } catch {
      set({ saveError: 'storageFailed' });
    }
  },
}));

/** Writes `state` to `slot` and refreshes the list; false (with `saveError` set) if the store failed. */
async function writeSave(state: GameState, slot: SaveSlot): Promise<boolean> {
  const { saveStore, clock } = simDeps();
  try {
    await saveStore.write(serializeSave(state, slot, clock()));
  } catch {
    useGameStore.setState({ saveError: 'storageFailed' });
    return false;
  }
  await useGameStore.getState().refreshSaves();
  return true;
}

/**
 * The monthly autosave, from the first snapshot of a new month. Snapshots are coalesced, so that
 * state may lie a day or two after the 1st. It is a tick-boundary state like any snapshot.
 */
async function autosave(state: GameState): Promise<void> {
  await writeSave(state, 'auto');
}
