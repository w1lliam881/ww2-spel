import type { ScenarioBundle } from '../../src/content/schema';
import { toScenarioInput } from '../../src/content/toScenarioInput';
import { createInitialState } from '../../src/engine';
import { createMemorySaveStore, type SaveStore } from '../../src/persistence/saveStore';
import { configureSim, useGameStore } from '../../src/store/gameStore';
import { createInProcessSimClient } from '../../src/worker/simClient';
import { fakeTime, manualFrames } from '../worker/fakeTime';

/**
 * The sim for UI tests: in-process clients on a fake clock, saves in memory and a manual frame
 * scheduler, so time moves and snapshots land only when a test says so.
 */
export function uiSim(saveStore: SaveStore = createMemorySaveStore()) {
  const time = fakeTime();
  const frames = manualFrames();
  let disposed = 0;
  configureSim({
    createClient(initial) {
      const client = createInProcessSimClient(initial, { now: time.now, schedule: time.schedule });
      return {
        ...client,
        dispose() {
          disposed++;
          client.dispose();
        },
      };
    },
    saveStore,
    clock: () => '2026-12-25T10:00:00.000Z',
    frame: frames.schedule,
  });
  return {
    saveStore,
    /** Moves sim time on by `ms`, then applies the coalesced snapshot (one frame). */
    step(ms: number) {
      time.step(ms);
      frames.flush();
    },
    disposed: () => disposed,
  };
}

/** The store as after a finished scenario load on the selection screen. */
export function readyStore(b: ScenarioBundle): void {
  useGameStore.setState({
    status: 'ready',
    error: null,
    bundle: b,
    state: createInitialState(toScenarioInput(b), { playerPolity: null, seed: 1 }),
    screen: 'select',
    creditsFrom: 'select',
    lang: 'en',
    selectedPolity: null,
    hoveredPolity: null,
    running: false,
    speed: 1,
    saves: [],
    saveError: null,
  });
}

/** Lets pending promise callbacks (store writes, `refreshSaves`) run. */
export const settle = () => new Promise<void>((r) => setTimeout(r, 0));
