/**
 * A fake clock and scheduler for `SimHost`: time moves only when a test says so, and scheduled loops
 * run only on `step`, so pacing is exact and no real timer is left behind.
 */
export type FakeTime = {
  now(): number;
  schedule(cb: () => void): () => void;
  /** Moves the clock on by `ms`, then runs the loops scheduled before this call (once each). */
  step(ms: number): void;
  /** Number of loops waiting to run. */
  pending(): number;
};

export function fakeTime(): FakeTime {
  let t = 0;
  let queue: (() => void)[] = [];
  return {
    now: () => t,
    schedule(cb) {
      queue.push(cb);
      return () => {
        queue = queue.filter((c) => c !== cb);
      };
    },
    step(ms) {
      t += ms;
      const due = queue;
      queue = [];
      for (const cb of due) cb();
    },
    pending: () => queue.length,
  };
}

/** A frame scheduler that runs only when a test calls `flush`; `cancellable: false` ignores cancels. */
export function manualFrames({ cancellable = true } = {}): { schedule(cb: () => void): () => void; flush(): void; pending(): number } {
  let queue: (() => void)[] = [];
  return {
    schedule(cb) {
      queue.push(cb);
      return () => {
        // A no-op cancel models a frame callback that was already on its way.
        if (cancellable) queue = queue.filter((c) => c !== cb);
      };
    },
    flush() {
      const due = queue;
      queue = [];
      for (const cb of due) cb();
    },
    pending: () => queue.length,
  };
}
