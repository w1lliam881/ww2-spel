/**
 * Paces the simulation in real time. Pure TypeScript: the clock (`now`) and the loop scheduler
 * (`schedule`) are injected, so tests drive it with fake time and the worker with `performance.now()`
 * and `setTimeout`. It never reads the wall clock itself.
 */
import { advance, type Command, type GameState } from '../engine';

/** Days per real second at speed index 1–5. */
export const SPEEDS = [1, 2, 5, 10, 30] as const;
export type SpeedIndex = 1 | 2 | 3 | 4 | 5;

/**
 * Most ticks one loop may run. After a long gap (a hidden tab, a stalled worker), the game runs at
 * most this many days, then drops the rest of the backlog instead of bursting through it.
 */
export const MAX_CATCHUP_TICKS = 30;

/**
 * Least real time between two snapshots while the game runs. Each snapshot is structured-cloned across
 * the worker boundary, which costs milliseconds once the state is large, so ticks run at full pace but
 * are reported at most ten times a second. Pause, a speed change and a replace report at once.
 */
export const SNAPSHOT_INTERVAL_MS = 100;

export type SimHostDeps = {
  state: GameState;
  /** Monotonic milliseconds. */
  now(): number;
  /** Runs `cb` once, soon; returns a function that cancels it. */
  schedule(cb: () => void): () => void;
  /**
   * Receives the latest state: at most once per `SNAPSHOT_INTERVAL_MS` while running, and at once on
   * pause or a speed change (if ticks ran since the last emit) and on `replaceState`.
   */
  emit(s: GameState): void;
};

export const daysPerSecond = (i: SpeedIndex): number => SPEEDS[i - 1] as number;

export function isSpeedIndex(i: unknown): i is SpeedIndex {
  return i === 1 || i === 2 || i === 3 || i === 4 || i === 5;
}

export class SimHost {
  private state: GameState;
  private readonly deps: SimHostDeps;
  private queue: Command[] = [];
  private speed: SpeedIndex = 1;
  private running = false;
  private disposed = false;
  /** Ticks earned but not yet run; the fraction carries over to the next loop. */
  private progress = 0;
  /** `now()` when `progress` was last brought up to date. */
  private last = 0;
  private cancel: (() => void) | null = null;
  /** Whether the state changed (ticks ran, or a replace) since the last emit. */
  private unreported = false;
  /** `now()` at the last emit. */
  private lastEmit = Number.NEGATIVE_INFINITY;

  constructor(deps: SimHostDeps) {
    this.deps = deps;
    this.state = deps.state;
  }

  play(): void {
    if (this.disposed || this.running) return;
    this.running = true;
    this.progress = 0;
    this.last = this.deps.now();
    this.cancel = this.deps.schedule(this.loop);
  }

  /** Stops time; ticks not yet reported are emitted at once, so the paused state is exact. */
  pause(): void {
    this.running = false;
    this.cancel?.();
    this.cancel = null;
    this.flush();
  }

  setSpeed(i: SpeedIndex): void {
    if (!isSpeedIndex(i)) throw new RangeError(`speed index must be 1 to 5, not ${String(i)}`);
    // Time already played counts at the old speed.
    if (this.running) this.accrue();
    this.speed = i;
    this.flush();
  }

  /** Queues `c`; it is applied at the start of the next tick. */
  submit(c: Command): void {
    if (this.disposed) return;
    this.queue.push(c);
  }

  getState(): GameState {
    return this.state;
  }

  /** Swaps in `s` (a loaded save) and emits it. Queued commands belonged to the old state and are dropped. */
  replaceState(s: GameState): void {
    this.state = s;
    this.queue = [];
    this.progress = 0;
    this.last = this.deps.now();
    if (this.disposed) return;
    this.unreported = true;
    this.flush();
  }

  /** Stops for good: nothing is scheduled or emitted afterwards. */
  dispose(): void {
    this.disposed = true;
    this.pause();
    this.queue = [];
  }

  /** Emits the state if it changed since the last emit. */
  private flush(): void {
    if (this.disposed || !this.unreported) return;
    // Cleared before `emit`, which may call back into the host.
    this.unreported = false;
    this.lastEmit = this.deps.now();
    this.deps.emit(this.state);
  }

  private accrue(): void {
    const t = this.deps.now();
    this.progress += ((t - this.last) * daysPerSecond(this.speed)) / 1000;
    this.last = t;
  }

  private readonly loop = (): void => {
    this.cancel = null;
    if (this.disposed || !this.running) return;
    this.accrue();
    const due = Math.floor(this.progress);
    const ticks = Math.min(due, MAX_CATCHUP_TICKS);
    this.progress = due > MAX_CATCHUP_TICKS ? 0 : this.progress - ticks;
    for (let i = 0; i < ticks; i++) {
      // The queue is cleared only after `advance` succeeds, so a failed tick keeps its commands.
      this.state = advance(this.state, this.queue);
      this.queue = [];
      // Set per tick, so a later tick that throws still leaves the good ones to report on pause.
      this.unreported = true;
    }
    // Pacing decides only how often ticks are reported, never which ticks run.
    if (this.deps.now() - this.lastEmit >= SNAPSHOT_INTERVAL_MS) this.flush();
    // `emit` may have paused, disposed, or paused and replayed the host (which already scheduled a loop).
    if (this.running && !this.disposed && this.cancel === null) this.cancel = this.deps.schedule(this.loop);
  };
}
