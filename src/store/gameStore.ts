import { create } from 'zustand';
import { loadScenario } from '../content/loadScenario';
import type { PolityId, ScenarioBundle } from '../content/schema';
import { toScenarioInput } from '../content/toScenarioInput';
import { createInitialState, type GameState } from '../engine';

export type Screen = 'select' | 'game' | 'credits';
export type Lang = 'en' | 'sv';

export type GameStore = {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  bundle: ScenarioBundle | null;
  state: GameState | null;
  screen: Screen;
  lang: Lang;
  selectedPolity: PolityId | null;
  hoveredPolity: PolityId | null;
  load(id: string): Promise<void>;
  select(id: PolityId | null): void;
  hover(id: PolityId | null): void;
  startGame(id: PolityId): void;
  openCredits(): void;
  back(): void;
  setLang(l: Lang): void;
};

let loadSeq = 0;

/** Fixed seed until real seed handling arrives with the sim host. */
const SEED = 1;

export const useGameStore = create<GameStore>((set, get) => ({
  status: 'idle',
  error: null,
  bundle: null,
  state: null,
  screen: 'select',
  lang: 'en',
  selectedPolity: null,
  hoveredPolity: null,

  async load(id) {
    const seq = ++loadSeq;
    set({ status: 'loading', error: null, screen: 'select', selectedPolity: null, hoveredPolity: null });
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
    // Throws (leaving the store untouched) for an unknown or non-playable polity.
    const state = createInitialState(toScenarioInput(bundle), { playerPolity: id, seed: SEED });
    set({ state, screen: 'game' });
  },

  openCredits: () => set({ screen: 'credits' }),

  back() {
    const { bundle, screen } = get();
    if (screen === 'game' && bundle) {
      set({ screen: 'select', state: createInitialState(toScenarioInput(bundle), { playerPolity: null, seed: SEED }) });
    } else {
      set({ screen: 'select' });
    }
  },

  setLang: (lang) => set({ lang }),
}));
