/**
 * The sim worker: wires the protocol to one `SimHost`. The wall clock lives here (and in the client
 * and store defaults), never in `SimHost` or the engine.
 */
import type { FromWorker, ToWorker } from './protocol';
import { SimHost } from './simHost';

/** The pause between loops; a loop runs as many ticks as the elapsed time has earned. */
const LOOP_MS = 16;

let host: SimHost | null = null;

const post = (m: FromWorker): void => self.postMessage(m);

/** A failed tick or message stops the sim and reports to the UI; the state stays as it was. */
function fail(e: unknown): void {
  host?.pause();
  post({ t: 'error', message: e instanceof Error ? e.message : String(e) });
}

function schedule(cb: () => void): () => void {
  const id = setTimeout(() => {
    try {
      cb();
    } catch (e) {
      fail(e);
    }
  }, LOOP_MS);
  return () => clearTimeout(id);
}

function handle(m: ToWorker): void {
  if (m.t === 'init') {
    host?.dispose();
    host = new SimHost({ state: m.state, now: () => performance.now(), schedule, emit: (state) => post({ t: 'snapshot', state }) });
    return;
  }
  if (!host) throw new Error(`sim worker got ${m.t} before init`);
  switch (m.t) {
    case 'play':
      return host.play();
    case 'pause':
      return host.pause();
    case 'speed':
      return host.setSpeed(m.i);
    case 'command':
      return host.submit(m.c);
    case 'getState':
      return post({ t: 'state', id: m.id, state: host.getState() });
    case 'replace':
      return host.replaceState(m.state);
    default: {
      const unknown: never = m;
      throw new Error(`unknown sim message ${JSON.stringify(unknown)}`);
    }
  }
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  try {
    handle(e.data);
  } catch (err) {
    fail(err);
  }
};
