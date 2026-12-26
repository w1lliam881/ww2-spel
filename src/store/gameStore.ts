import { create } from 'zustand';
import { loadScenario } from '../content/loadScenario';
import type { PolityId, ScenarioBundle } from '../content/schema';
import { toScenarioInput } from '../content/toScenarioInput';
import { createInitialState, type GameState } from '../engine';
import { loadSave, SaveLoadError, serializeSave, shouldAutosave, type SaveLoadErrorCode, type SaveSlot } from '../persistence/saveFormat';
import { createIdbSaveStore, type SaveSlotInfo, type SaveStore } from '../persistence/saveStore';
import { createWorkerSimClient, type SimClient, type SimError } from '../worker/simClient';
import type { SpeedIndex } from '../worker/simHost';

export type Screen = 'select' | 'game' | 'credits';
export type Lang = 'en' | 'sv';

/**
 * Why the last save action failed, for the UI to translate: a `loadSave` code, `empty` for loading an
 * empty slot, `storageUnavailable` when the save store could not be read or listed (e.g. IndexedDB
 * is unavailable), `storageFailed` when a save could not be written, or `simFailed` when the sim failed: a tick threw (the sim paused) or the worker crashed (saving and
 * loading are then impossible until a new game).
 */
export type SaveErrorCode = SaveLoadErrorCode | 'empty' | 'storageUnavailable' | 'storageFailed' | 'simFailed';

/** Runs `cb` once, at the next frame; returns a function that cancels it. */
export type FrameScheduler = (cb: () => void) => () => void;

export type SimDeps = {
  createClient(initial: GameState): SimClient;
  saveStore: SaveStore;
  /** Wall-clock ISO time for `SaveMeta.savedAt`. */
  clock(): string;
  /** When coalesced snapshots are applied: at most one store update per frame, the latest wins. */
  frame: FrameScheduler;
};

export type GameStore = {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  bundle: ScenarioBundle | null;
  state: GameState | null;
  screen: Screen;
  /** The screen the credits were opened from, where their Back returns to. */
  creditsFrom: 'select' | 'game';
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
  /** Shows the credits. From the game it pauses the sim, which keeps running state and stays paused. */
  openCredits(): void;
  /**
   * Credits opened from the game: back to the same game, sim intact. Credits opened from the selection
   * screen: back to it. The game screen: disposes the sim and goes back to the selection screen.
   */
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

/** The backup timer of the default frame scheduler. */
export const FRAME_BACKUP_MS = 250;

/**
 * The default frame scheduler: `requestAnimationFrame` raced against a `FRAME_BACKUP_MS` timer;
 * whichever fires first runs `cb` and cancels the other, and the returned cancel stops both.
 *
 * Hidden tabs: browsers do not run rAF while a tab is hidden, but the worker keeps ticking. Without
 * the timer no snapshot would be applied and no autosave check would run until the tab is shown
 * again, so several months would give one autosave at most and closing the hidden tab would lose
 * them all. The timer keeps applying the latest snapshot (and autosaving each new month) about four
 * times a second; browsers may throttle it further in background tabs, but do not stop it. Where
 * there is no rAF at all (Node, jsdom), the timer alone schedules the flush.
 */
export const defaultFrame: FrameScheduler = (cb) => {
  let done = false;
  const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null;
  let frameId: number | null = null;
  const cancel = () => {
    done = true;
    clearTimeout(timer);
    if (frameId !== null && raf) cancelAnimationFrame(frameId);
  };
  const fire = () => {
    if (done) return;
    cancel();
    cb();
  };
  const timer = setTimeout(fire, FRAME_BACKUP_MS);
  if (raf) frameId = raf(fire);
  return cancel;
};

const defaultDeps = (): SimDeps => ({
  createClient: createWorkerSimClient,
  saveStore: createIdbSaveStore(),
  clock: () => new Date().toISOString(),
  frame: defaultFrame,
});

let deps: SimDeps | null = null;
const simDeps = (): SimDeps => (deps ??= defaultDeps());

/** One running game's sim. Every async result checks it is still `session` before it touches the store. */
type Session = {
  client: SimClient;
  unsubscribe: () => void;
  /** The latest snapshot not yet applied, and the cancel of its scheduled flush. */
  pending: GameState | null;
  cancelFlush: (() => void) | null;
  /** Date of the last state the store applied, for the monthly autosave. */
  lastDate: string;
  /** The worker crashed: the sim can no longer save, load or run. */
  dead: boolean;
};

let session: Session | null = null;

function dropPending(sess: Session): void {
  sess.cancelFlush?.();
  sess.cancelFlush = null;
  sess.pending = null;
}

function stopSim(): void {
  const sess = session;
  if (!sess) return;
  session = null;
  dropPending(sess);
  sess.unsubscribe();
  sess.client.dispose();
}

/** Sets `saveError` only if `sess` is still the running game, so a late result never reaches the next one. */
function reportSaveError(sess: Session | null, saveError: SaveErrorCode | null): void {
  if (session === sess) useGameStore.setState({ saveError });
}

/**
 * Replaces the sim dependencies (tests use an in-process client, a memory store, a fixed clock and a
 * manual frame scheduler). Disposes the running sim. Omitted fields keep the defaults: the worker
 * client, the IndexedDB store, the wall clock and `requestAnimationFrame`.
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
  creditsFrom: 'select',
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
    set({ running: false, status: 'loading', error: null, screen: 'select', creditsFrom: 'select', selectedPolity: null, hoveredPolity: null });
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
    const { createClient, frame } = simDeps();
    const client = createClient(state);
    const sess: Session = { client, unsubscribe: () => {}, pending: null, cancelFlush: null, lastDate: state.date, dead: false };
    // Snapshots are coalesced: only the latest waits, and one flush per frame applies it.
    const flush = () => {
      sess.cancelFlush = null;
      const snapshot = sess.pending;
      sess.pending = null;
      // A late snapshot of a disposed sim (Back, or a new game) must not overwrite the new state.
      if (session !== sess || snapshot === null) return;
      const prev = sess.lastDate;
      sess.lastDate = snapshot.date;
      set({ state: snapshot });
      // Month or year differs, so coalescing over a 1st still autosaves once.
      if (shouldAutosave(prev, snapshot.date)) void writeSave(sess, snapshot, 'auto', false);
    };
    const offSnapshot = client.onSnapshot((snapshot) => {
      if (session !== sess) return;
      sess.pending = snapshot;
      sess.cancelFlush ??= frame(flush);
    });
    const offError = client.onError((e: SimError) => {
      if (session !== sess) return;
      if (e.fatal) sess.dead = true;
      set({ running: false, saveError: 'simFailed' });
    });
    sess.unsubscribe = () => {
      offSnapshot();
      offError();
    };
    session = sess;
    set({ state, screen: 'game', running: false, speed: 1, saveError: null });
    void get().refreshSaves();
  },

  openCredits() {
    if (get().screen === 'game' && session) {
      session.client.pause();
      set({ screen: 'credits', creditsFrom: 'game', running: false });
    } else {
      set({ screen: 'credits', creditsFrom: 'select' });
    }
  },

  back() {
    const { bundle, screen, creditsFrom } = get();
    if (screen === 'credits' && creditsFrom === 'game' && session) {
      set({ screen: 'game', creditsFrom: 'select' });
      return;
    }
    stopSim();
    set({ running: false });
    if (screen === 'game' && bundle) {
      set({ screen: 'select', creditsFrom: 'select', state: createInitialState(toScenarioInput(bundle), { playerPolity: null, seed: SEED }) });
    } else {
      set({ screen: 'select', creditsFrom: 'select' });
    }
  },

  setLang: (lang) => set({ lang }),

  togglePause() {
    if (!session || session.dead) return;
    const running = !get().running;
    if (running) session.client.play();
    else session.client.pause();
    set({ running });
  },

  setSpeed(speed) {
    session?.client.setSpeed(speed);
    set({ speed });
  },

  async saveTo(slot) {
    const sess = session;
    if (!sess) return;
    if (sess.dead) return reportSaveError(sess, 'simFailed');
    let state: GameState;
    try {
      state = await sess.client.getState();
    } catch {
      // Rejected because the game was left (nothing to report) or because the worker crashed.
      return reportSaveError(sess, 'simFailed');
    }
    await writeSave(sess, state, slot, true);
  },

  async loadFrom(slot) {
    const { bundle } = get();
    const sess = session;
    if (!sess || !bundle) return;
    if (sess.dead) return reportSaveError(sess, 'simFailed');
    let raw: unknown;
    try {
      raw = await simDeps().saveStore.read(slot);
    } catch {
      return reportSaveError(sess, 'storageUnavailable');
    }
    if (session !== sess) return;
    if (sess.dead) return reportSaveError(sess, 'simFailed');
    if (raw === null) return reportSaveError(sess, 'empty');
    let state: GameState;
    try {
      state = loadSave(raw, { dataVersion: bundle.manifest.dataVersion, scenarioId: bundle.manifest.id });
    } catch (e) {
      if (!(e instanceof SaveLoadError)) throw e;
      return reportSaveError(sess, e.code);
    }
    sess.client.pause();
    sess.client.replace(state);
    // A snapshot still waiting for its frame predates the replace.
    dropPending(sess);
    sess.lastDate = state.date;
    set({ state, running: false, saveError: null });
  },

  async refreshSaves() {
    const sess = session;
    try {
      set({ saves: await simDeps().saveStore.list() });
    } catch {
      reportSaveError(sess, 'storageUnavailable');
    }
  },
}));

/**
 * Writes `state` to `slot` for the game `sess`, then refreshes the save list. A manual save
 * (`clearError`) clears `saveError` once the write succeeded; the monthly autosave leaves it alone.
 * The autosave comes from the first snapshot of a new month: snapshots are coalesced, so that state may
 * lie a day or two after the 1st. Like any snapshot, it is a tick-boundary state.
 */
async function writeSave(sess: Session, state: GameState, slot: SaveSlot, clearError: boolean): Promise<void> {
  const { saveStore, clock } = simDeps();
  const record = serializeSave(state, slot, clock());
  try {
    await saveStore.write(record);
  } catch {
    return reportSaveError(sess, 'storageFailed');
  }
  if (clearError) reportSaveError(sess, null);
  await useGameStore.getState().refreshSaves();
}
