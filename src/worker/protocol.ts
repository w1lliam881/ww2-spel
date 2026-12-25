/** Messages between the UI thread and the sim worker. Both directions are structured-cloned. */
import type { Command, GameState } from '../engine';
import type { SpeedIndex } from './simHost';

/** UI → worker. `init` comes first; `getState` is answered by a `state` message with the same `id`. */
export type ToWorker =
  | { t: 'init'; state: GameState }
  | { t: 'play' }
  | { t: 'pause' }
  | { t: 'speed'; i: SpeedIndex }
  | { t: 'command'; c: Command }
  | { t: 'getState'; id: number }
  | { t: 'replace'; state: GameState };

/** Worker → UI. A `snapshot` is the latest state after a loop that ran ticks; older ones are never sent. */
export type FromWorker = { t: 'snapshot'; state: GameState } | { t: 'state'; id: number; state: GameState } | { t: 'error'; message: string };
