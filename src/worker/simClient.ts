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
  /** Stops the sim for good: no snapshot is delivered afterwards. */
  dispose(): void;
}

const LOOP_MS = 16;

export type InProcessDeps = { now(): number; schedule(cb: () => void): () => void };

const defaultInProcessDeps: InProcessDeps = {
  now: () => performance.now(),
  schedule(cb) {
    const id = setTimeout(cb, LOOP_MS);
    return () => clearTimeout(id);
  },
};

export function createInProcessSimClient(initial: GameState, deps: InProcessDeps = defaultInProcessDeps): SimClient {
  const listeners = new Set<(s: GameState) => void>();
  let disposed = false;
  const host = new SimHost({
    state: initial,
    now: deps.now,
    schedule: deps.schedule,
    emit: (s) => {
      for (const cb of [...listeners]) cb(s);
    },
  });
  return {
    play: () => host.play(),
    pause: () => host.pause(),
    setSpeed: (i) => host.setSpeed(i),
    submit: (c) => host.submit(c),
    getState: () => (disposed ? Promise.reject(new Error('sim client disposed')) : Promise.resolve(host.getState())),
    replace: (s) => host.replaceState(s),
    onSnapshot(cb) {
      if (disposed) return () => {};
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    dispose() {
      disposed = true;
      listeners.clear();
      host.dispose();
    },
  };
}

type Pending = { resolve(s: GameState): void; reject(e: Error): void };

export function createWorkerSimClient(initial: GameState): SimClient {
  const worker = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
  const listeners = new Set<(s: GameState) => void>();
  const pending = new Map<number, Pending>();
  let nextId = 1;
  let disposed = false;
  /**
   * After `replace`, the id of a `getState` sent right behind it. Snapshots are dropped until its
   * answer comes: messages keep their order, so every snapshot before that answer predates the replace.
   */
  let barrier: number | null = null;

  const send = (m: ToWorker): void => {
    if (!disposed) worker.postMessage(m);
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
    if (disposed) return;
    const m = e.data;
    switch (m.t) {
      case 'snapshot':
        if (barrier === null) for (const cb of [...listeners]) cb(m.state);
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
        return;
    }
  };
  worker.onerror = (e: ErrorEvent) => {
    console.error(`sim worker failed: ${e.message}`);
    rejectAll(new Error(`sim worker failed: ${e.message}`));
  };

  send({ t: 'init', state: initial });

  return {
    play: () => send({ t: 'play' }),
    pause: () => send({ t: 'pause' }),
    setSpeed: (i) => send({ t: 'speed', i }),
    submit: (c) => send({ t: 'command', c }),
    getState: () =>
      disposed ? Promise.reject(new Error('sim client disposed')) : new Promise<GameState>((resolve, reject) => void request({ resolve, reject })),
    replace(s) {
      send({ t: 'replace', state: s });
      barrier = request({ resolve: () => {}, reject: () => {} });
    },
    onSnapshot(cb) {
      if (disposed) return () => {};
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      listeners.clear();
      worker.terminate();
      rejectAll(new Error('sim client disposed'));
    },
  };
}
