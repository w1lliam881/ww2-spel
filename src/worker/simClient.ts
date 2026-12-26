/**
 * The UI's handle on a running sim. `createWorkerSimClient` runs it in a Web Worker;
 * `createInProcessSimClient` runs the same `SimHost` on the calling thread, for tests and Node.
 */
import type { Command, GameState } from '../engine';
import type { FromWorker, ToWorker } from './protocol';
import { SimHost, type SpeedIndex } from './simHost';

export interface SimClient {
  play(): void;
  pause(): void;
  setSpeed(i: SpeedIndex): void;
  submit(c: Command): void;
  /** The sim's current state, at a tick boundary. Rejects once the client is disposed. */
  getState(): Promise<GameState>;
  /** Swaps in `s`. No snapshot of the state before it reaches a listener afterwards. */
  replace(s: GameState): void;
  /** Calls `cb` with each snapshot; returns an unsubscribe function. */
  onSnapshot(cb: (s: GameState) => void): () => void;
  /**
   * Calls `cb` when the sim fails. A failed tick (`fatal: false`) pauses the sim and keeps its last
   * good state. A crashed worker (`fatal: true`) is dead: `getState` rejects from then on and the other
   * calls do nothing.
   */
  onError(cb: (e: SimError) => void): () => void;
  /** Stops the sim for good: no snapshot is delivered afterwards. */
  dispose(): void;
}

export type SimError = { message: string; fatal: boolean };

const LOOP_MS = 16;

/** A tiny listener set; every call sees a copy, so a listener may unsubscribe while it runs. */
function listenerSet<T>() {
  const listeners = new Set<(v: T) => void>();
  return {
    add(cb: (v: T) => void): () => void {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    call(v: T): void {
      for (const cb of [...listeners]) cb(v);
    },
    clear: () => listeners.clear(),
  };
}

export type InProcessDeps = { now(): number; schedule(cb: () => void): () => void };

const defaultInProcessDeps: InProcessDeps = {
  now: () => performance.now(),
  schedule(cb) {
    const id = setTimeout(cb, LOOP_MS);
    return () => clearTimeout(id);
  },
};

export function createInProcessSimClient(initial: GameState, deps: InProcessDeps = defaultInProcessDeps): SimClient {
  const snapshots = listenerSet<GameState>();
  const errors = listenerSet<SimError>();
  let disposed = false;
  const host: SimHost = new SimHost({
    state: initial,
    now: deps.now,
    // Like the worker: a failed tick pauses the sim and is reported, the state stays as it was.
    schedule: (cb) =>
      deps.schedule(() => {
        try {
          cb();
        } catch (e) {
          host.pause();
          errors.call({ message: e instanceof Error ? e.message : String(e), fatal: false });
        }
      }),
    emit: (s) => snapshots.call(s),
  });
  return {
    play: () => host.play(),
    pause: () => host.pause(),
    setSpeed: (i) => host.setSpeed(i),
    submit: (c) => host.submit(c),
    getState: () => (disposed ? Promise.reject(new Error('sim client disposed')) : Promise.resolve(host.getState())),
    replace: (s) => host.replaceState(s),
    onSnapshot: (cb) => (disposed ? () => {} : snapshots.add(cb)),
    onError: (cb) => (disposed ? () => {} : errors.add(cb)),
    dispose() {
      disposed = true;
      snapshots.clear();
      errors.clear();
      host.dispose();
    },
  };
}

type Pending = { resolve(s: GameState): void; reject(e: Error): void };

/** The production worker. Vite finds and bundles `sim.worker.ts` from this exact `new Worker(new URL(...))` form. */
const startWorker = (): Worker => new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });

/** `makeWorker` is injectable so tests can drive the message races with a fake worker. */
export function createWorkerSimClient(initial: GameState, makeWorker: () => Worker = startWorker): SimClient {
  const worker = makeWorker();
  const snapshots = listenerSet<GameState>();
  const errors = listenerSet<SimError>();
  const pending = new Map<number, Pending>();
  let nextId = 1;
  let disposed = false;
  let crashed = false;
  /**
   * After `replace`, the id of a `getState` sent right behind it. Snapshots are dropped until its
   * answer comes: messages keep their order, so every snapshot before that answer predates the replace.
   */
  let barrier: number | null = null;

  const send = (m: ToWorker): void => {
    if (!disposed && !crashed) worker.postMessage(m);
  };
  const request = (p: Pending): number => {
    const id = nextId++;
    pending.set(id, p);
    send({ t: 'getState', id });
    return id;
  };
  const rejectAll = (e: Error): void => {
    for (const p of pending.values()) p.reject(e);
    pending.clear();
  };

  worker.onmessage = (e: MessageEvent<FromWorker>) => {
    if (disposed || crashed) return;
    const m = e.data;
    switch (m.t) {
      case 'snapshot':
        if (barrier === null) snapshots.call(m.state);
        return;
      case 'state': {
        if (m.id === barrier) barrier = null;
        const p = pending.get(m.id);
        pending.delete(m.id);
        p?.resolve(m.state);
        return;
      }
      case 'error':
        console.error(`sim worker: ${m.message}`);
        errors.call({ message: m.message, fatal: false });
        return;
    }
  };
  worker.onerror = (e: ErrorEvent) => {
    if (disposed || crashed) return;
    crashed = true;
    const message = `sim worker failed: ${e.message}`;
    console.error(message);
    rejectAll(new Error(message));
    errors.call({ message, fatal: true });
  };

  send({ t: 'init', state: initial });

  return {
    play: () => send({ t: 'play' }),
    pause: () => send({ t: 'pause' }),
    setSpeed: (i) => send({ t: 'speed', i }),
    submit: (c) => send({ t: 'command', c }),
    getState() {
      if (disposed) return Promise.reject(new Error('sim client disposed'));
      if (crashed) return Promise.reject(new Error('sim worker failed'));
      return new Promise<GameState>((resolve, reject) => void request({ resolve, reject }));
    },
    replace(s) {
      if (disposed || crashed) return;
      send({ t: 'replace', state: s });
      barrier = request({ resolve: () => {}, reject: () => {} });
    },
    onSnapshot: (cb) => (disposed ? () => {} : snapshots.add(cb)),
    onError: (cb) => (disposed ? () => {} : errors.add(cb)),
    dispose() {
      if (disposed) return;
      disposed = true;
      snapshots.clear();
      errors.clear();
      worker.terminate();
      rejectAll(new Error('sim client disposed'));
    },
  };
}
