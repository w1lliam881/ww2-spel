import { advance, createInitialState, type GameState } from '../../src/engine';
import type { FromWorker, ToWorker } from '../../src/worker/protocol';
import { createInProcessSimClient, createWorkerSimClient, type SimError } from '../../src/worker/simClient';
import { P, R, input } from '../engine/helpers';
import { fakeTime } from './fakeTime';

const initial = (): GameState => createInitialState(input([P('AAA'), P('BBB')], [R('R_A', 'AAA')]), { playerPolity: 'AAA', seed: 1 });
const next = (s: GameState): GameState => advance(s, []);

/** Records what the client posts; the test plays the worker's side by calling `reply`. */
class FakeWorker {
  sent: ToWorker[] = [];
  terminated = false;
  onmessage: ((e: MessageEvent<FromWorker>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  postMessage(m: ToWorker): void {
    this.sent.push(m);
  }
  terminate(): void {
    this.terminated = true;
  }
  reply(m: FromWorker): void {
    this.onmessage?.({ data: m } as MessageEvent<FromWorker>);
  }
  crash(message: string): void {
    this.onerror?.({ message } as ErrorEvent);
  }
  /** The ids of the `getState` requests posted so far. */
  ids(): number[] {
    return this.sent.flatMap((m) => (m.t === 'getState' ? [m.id] : []));
  }
}

function setup() {
  const fake = new FakeWorker();
  const start = initial();
  const client = createWorkerSimClient(start, () => fake as unknown as Worker);
  const seen: GameState[] = [];
  const errors: SimError[] = [];
  client.onSnapshot((s) => seen.push(s));
  client.onError((e) => errors.push(e));
  return { fake, start, client, seen, errors };
}

describe('the worker sim client', () => {
  let consoleError: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => consoleError.mockRestore());

  it('posts init first, then the controls as protocol messages', () => {
    const { fake, start, client } = setup();
    client.play();
    client.setSpeed(4);
    client.submit({ type: 'debug.mark', issuer: 'AAA', label: 'x' });
    client.pause();
    expect(fake.sent).toEqual([
      { t: 'init', state: start },
      { t: 'play' },
      { t: 'speed', i: 4 },
      { t: 'command', c: { type: 'debug.mark', issuer: 'AAA', label: 'x' } },
      { t: 'pause' },
    ]);
  });

  it('delivers snapshots to listeners, and not after unsubscribe', () => {
    const { fake, start, client, seen } = setup();
    const other: GameState[] = [];
    const off = client.onSnapshot((s) => other.push(s));
    const a = next(start);
    fake.reply({ t: 'snapshot', state: a });
    off();
    fake.reply({ t: 'snapshot', state: next(a) });
    expect(seen).toEqual([a, next(a)]);
    expect(other).toEqual([a]);
  });

  it('routes state replies by id when two getState calls are in flight', async () => {
    const { fake, start, client } = setup();
    const first = client.getState();
    const second = client.getState();
    const [id1, id2] = fake.ids();
    expect(id1).not.toBe(id2);
    const a = next(start);
    const b = next(a);
    fake.reply({ t: 'state', id: id2!, state: b });
    fake.reply({ t: 'state', id: id1!, state: a });
    expect(await first).toBe(a);
    expect(await second).toBe(b);
  });

  it('drops snapshots posted before the worker processed replace, and delivers those after', () => {
    const { fake, start, client, seen } = setup();
    const loaded = next(next(next(start)));
    client.replace(loaded);
    const replaceAt = fake.sent.findIndex((m) => m.t === 'replace');
    expect(fake.sent[replaceAt]).toEqual({ t: 'replace', state: loaded });
    const barrier = fake.sent[replaceAt + 1];
    expect(barrier?.t).toBe('getState');
    // Posted by the worker before it read `replace`: stale.
    fake.reply({ t: 'snapshot', state: next(start) });
    fake.reply({ t: 'snapshot', state: next(next(start)) });
    expect(seen).toEqual([]);
    fake.reply({ t: 'state', id: (barrier as { id: number }).id, state: loaded });
    const after = next(loaded);
    fake.reply({ t: 'snapshot', state: after });
    expect(seen).toEqual([after]);
  });

  it('with two replaces in a row, only the last barrier reopens delivery', () => {
    const { fake, start, client, seen } = setup();
    client.replace(next(start));
    client.replace(next(next(start)));
    const [id1, id2] = fake.ids();
    fake.reply({ t: 'state', id: id1!, state: next(start) });
    fake.reply({ t: 'snapshot', state: next(start) });
    expect(seen).toEqual([]);
    fake.reply({ t: 'state', id: id2!, state: next(next(start)) });
    const after = next(next(next(start)));
    fake.reply({ t: 'snapshot', state: after });
    expect(seen).toEqual([after]);
  });

  it('after dispose: the worker is terminated, nothing is delivered or posted, pending getState rejects', async () => {
    const { fake, start, client, seen, errors } = setup();
    const pending = client.getState();
    const [id] = fake.ids();
    client.dispose();
    expect(fake.terminated).toBe(true);
    await expect(pending).rejects.toThrow(/disposed/);
    fake.reply({ t: 'snapshot', state: next(start) });
    fake.reply({ t: 'state', id: id!, state: start });
    fake.reply({ t: 'error', message: 'late' });
    expect(seen).toEqual([]);
    expect(errors).toEqual([]);
    const sentBefore = fake.sent.length;
    client.play();
    client.replace(start);
    expect(fake.sent).toHaveLength(sentBefore);
    await expect(client.getState()).rejects.toThrow(/disposed/);
  });

  it('a worker error message reaches onError (not fatal) and the client keeps working', async () => {
    const { fake, start, client, errors } = setup();
    fake.reply({ t: 'error', message: 'invalid date' });
    expect(errors).toEqual([{ message: 'invalid date', fatal: false }]);
    expect(consoleError).toHaveBeenCalledWith('sim worker: invalid date');
    const p = client.getState();
    fake.reply({ t: 'state', id: fake.ids().at(-1)!, state: start });
    expect(await p).toBe(start);
  });

  it('a worker crash is fatal: pending and later getState reject, and nothing more is posted', async () => {
    const { fake, client, errors } = setup();
    const pending = client.getState();
    fake.crash('script error');
    expect(errors).toEqual([{ message: 'sim worker failed: script error', fatal: true }]);
    await expect(pending).rejects.toThrow(/sim worker failed/);
    await expect(client.getState()).rejects.toThrow(/sim worker failed/);
    const sentBefore = fake.sent.length;
    client.play();
    expect(fake.sent).toHaveLength(sentBefore);
  });
});

describe('the in-process sim client', () => {
  it('reports a failed tick as a non-fatal error and pauses', () => {
    const time = fakeTime();
    const broken = { ...initial(), date: '1936-02-30' };
    const client = createInProcessSimClient(broken, { now: time.now, schedule: time.schedule });
    const errors: SimError[] = [];
    client.onError((e) => errors.push(e));
    client.play();
    time.step(1000);
    expect(errors).toHaveLength(1);
    expect(errors[0]!.fatal).toBe(false);
    expect(time.pending()).toBe(0);
    client.dispose();
  });

  it('after dispose, getState rejects and listeners are gone', async () => {
    const time = fakeTime();
    const client = createInProcessSimClient(initial(), { now: time.now, schedule: time.schedule });
    const seen: GameState[] = [];
    client.onSnapshot((s) => seen.push(s));
    client.play();
    client.dispose();
    time.step(5000);
    expect(seen).toEqual([]);
    await expect(client.getState()).rejects.toThrow(/disposed/);
  });
});
