import { advance, stateHash, type GameState } from '../../src/engine';
import { loadSave, serializeSave, type SaveRecord } from '../../src/persistence/saveFormat';
import { createMemorySaveStore } from '../../src/persistence/saveStore';
import { configureSim, defaultFrame, FRAME_BACKUP_MS, useGameStore } from '../../src/store/gameStore';
import { createInProcessSimClient, type SimClient, type SimError } from '../../src/worker/simClient';
import { minimalBundle } from '../content/fixtures/minimalBundle';
import { fakeTime, manualFrames } from '../worker/fakeTime';

function stubFetch(): void {
  vi.stubGlobal('fetch', (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/bundle.json')) return new Response(JSON.stringify(minimalBundle()), { status: 200 });
    if (url.endsWith('/regions.topo.json')) return new Response('{"type":"Topology"}', { status: 200 });
    return new Response('', { status: 404 });
  }) as typeof fetch);
}

const initial = useGameStore.getState();
beforeEach(() => {
  // In-process sims on a clock that never moves, and saves in memory: no worker, timer or IndexedDB.
  const time = fakeTime();
  configureSim({
    createClient: (s) => createInProcessSimClient(s, { now: time.now, schedule: time.schedule }),
    saveStore: createMemorySaveStore(),
    clock: () => '2026-12-25T10:00:00.000Z',
    frame: manualFrames().schedule,
  });
  useGameStore.setState(initial, true);
  stubFetch();
});
afterEach(() => vi.unstubAllGlobals());

describe('game store', () => {
  it('goes idle -> loading -> ready', async () => {
    const seen: string[] = [useGameStore.getState().status];
    useGameStore.subscribe((s) => seen.push(s.status));
    await useGameStore.getState().load('1936-01-01');
    expect(seen).toEqual(['idle', 'loading', 'ready']);
    const s = useGameStore.getState();
    expect(s.state?.playerPolity).toBeNull();
    expect(s.bundle?.manifest.id).toBe('1936-01-01');
  });

  it('records an error when loading fails', async () => {
    vi.stubGlobal('fetch', (async () => new Response('', { status: 500 })) as unknown as typeof fetch);
    await useGameStore.getState().load('1936-01-01');
    expect(useGameStore.getState().status).toBe('error');
    expect(useGameStore.getState().error).toBeTruthy();
    expect(useGameStore.getState().bundle).toBeNull();
    expect(useGameStore.getState().state).toBeNull();
  });

  it('a failed reload clears the earlier bundle and state', async () => {
    await useGameStore.getState().load('1936-01-01');
    vi.stubGlobal('fetch', (async () => new Response('', { status: 500 })) as unknown as typeof fetch);
    await useGameStore.getState().load('1936-01-01');
    const s = useGameStore.getState();
    expect(s.status).toBe('error');
    expect(s.bundle).toBeNull();
    expect(s.state).toBeNull();
  });

  it('startGame throws while loading', async () => {
    await useGameStore.getState().load('1936-01-01');
    const p = useGameStore.getState().load('1936-01-01');
    expect(useGameStore.getState().status).toBe('loading');
    expect(() => useGameStore.getState().startGame('AAA')).toThrow();
    await p;
  });

  it('startGame throws before any load', () => {
    expect(() => useGameStore.getState().startGame('AAA')).toThrow();
  });

  it('a stale concurrent load does not overwrite a newer one', async () => {
    const slow = minimalBundle();
    slow.manifest.dataVersion = 'slow';
    const fast = minimalBundle();
    fast.manifest.dataVersion = 'fast';
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let call = 0;
    vi.stubGlobal('fetch', (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (!url.endsWith('/bundle.json')) return new Response('{"type":"Topology"}');
      const mine = ++call;
      if (mine === 1) await gate;
      return new Response(JSON.stringify(mine === 1 ? slow : fast));
    }) as typeof fetch);
    const first = useGameStore.getState().load('1936-01-01');
    const second = useGameStore.getState().load('1936-01-01');
    await second;
    release();
    await first;
    expect(useGameStore.getState().bundle?.manifest.dataVersion).toBe('fast');
    expect(useGameStore.getState().status).toBe('ready');
  });

  it('a reload resets screen and selection', async () => {
    await useGameStore.getState().load('1936-01-01');
    useGameStore.getState().select('AAA');
    useGameStore.getState().startGame('AAA');
    await useGameStore.getState().load('1936-01-01');
    const s = useGameStore.getState();
    expect(s.screen).toBe('select');
    expect(s.selectedPolity).toBeNull();
    expect(s.state?.playerPolity).toBeNull();
  });

  it('startGame sets the player and the game screen', async () => {
    await useGameStore.getState().load('1936-01-01');
    useGameStore.getState().startGame('AAA');
    const s = useGameStore.getState();
    expect(s.screen).toBe('game');
    expect(s.state?.playerPolity).toBe('AAA');
  });

  it('startGame on a non-playable colony throws and stays on select', async () => {
    const b = minimalBundle();
    b.polities.CCC!.playability = { playable: false, rationale: 'Colony' };
    vi.stubGlobal('fetch', (async (input: RequestInfo | URL) =>
      new Response(String(input).endsWith('/bundle.json') ? JSON.stringify(b) : '{"type":"Topology"}', { status: 200 })) as typeof fetch);
    await useGameStore.getState().load('1936-01-01');
    expect(() => useGameStore.getState().startGame('CCC')).toThrow();
    expect(useGameStore.getState().screen).toBe('select');
    expect(useGameStore.getState().state?.playerPolity).toBeNull();
  });

  it('back() from credits and from game returns to select', async () => {
    await useGameStore.getState().load('1936-01-01');
    useGameStore.getState().openCredits();
    expect(useGameStore.getState().screen).toBe('credits');
    useGameStore.getState().back();
    expect(useGameStore.getState().screen).toBe('select');
    useGameStore.getState().startGame('AAA');
    useGameStore.getState().back();
    expect(useGameStore.getState().screen).toBe('select');
    expect(useGameStore.getState().state?.playerPolity).toBeNull();
  });

  it('select and hover track ids; setLang changes language', () => {
    useGameStore.getState().select('AAA');
    useGameStore.getState().hover('BBB');
    expect(useGameStore.getState().selectedPolity).toBe('AAA');
    expect(useGameStore.getState().hoveredPolity).toBe('BBB');
    useGameStore.getState().setLang('sv');
    expect(useGameStore.getState().lang).toBe('sv');
  });
});

type Recorded = { client: SimClient; listeners: ((s: GameState) => void)[]; errorListeners: ((e: SimError) => void)[] };

/** In-process clients on one fake clock; each records the snapshot listeners the store registers. */
function simSetup(opts: { cancellableFrames?: boolean } = {}) {
  const time = fakeTime();
  const frames = manualFrames({ cancellable: opts.cancellableFrames ?? true });
  const saveStore = createMemorySaveStore();
  const clients: Recorded[] = [];
  configureSim({
    createClient(initial) {
      const client = createInProcessSimClient(initial, { now: time.now, schedule: time.schedule });
      const rec: Recorded = { client, listeners: [], errorListeners: [] };
      clients.push(rec);
      return {
        ...client,
        // Late-bound, so a test can swap the client's getState.
        getState: () => rec.client.getState(),
        onSnapshot(cb) {
          rec.listeners.push(cb);
          return client.onSnapshot(cb);
        },
        onError(cb) {
          rec.errorListeners.push(cb);
          return client.onError(cb);
        },
      };
    },
    saveStore,
    clock: () => '2026-12-25T10:00:00.000Z',
    frame: frames.schedule,
  });
  /** Moves sim time on, then lets the store apply what it has coalesced (one frame). */
  const step = (ms: number) => {
    time.step(ms);
    frames.flush();
  };
  return { time, frames, step, saveStore, clients };
}

/** Lets pending promise callbacks (store writes, `refreshSaves`) run. */
const settle = () => new Promise<void>((r) => setTimeout(r, 0));

describe('game store with the sim', () => {
  let sim: ReturnType<typeof simSetup>;
  beforeEach(async () => {
    sim = simSetup();
    await useGameStore.getState().load('1936-01-01');
  });

  it('startGame starts paused at 1936-01-01 at speed 1, and play advances time', () => {
    useGameStore.getState().startGame('AAA');
    let s = useGameStore.getState();
    expect(s.state?.date).toBe('1936-01-01');
    expect(s.running).toBe(false);
    expect(s.speed).toBe(1);
    sim.step(5000);
    expect(useGameStore.getState().state?.date).toBe('1936-01-01');
    useGameStore.getState().togglePause();
    sim.step(1000);
    s = useGameStore.getState();
    expect(s.running).toBe(true);
    expect(s.state?.date).toBe('1936-01-02');
  });

  it('togglePause sets running, and pausing stops time', () => {
    useGameStore.getState().startGame('AAA');
    useGameStore.getState().togglePause();
    expect(useGameStore.getState().running).toBe(true);
    useGameStore.getState().togglePause();
    expect(useGameStore.getState().running).toBe(false);
    sim.step(5000);
    expect(useGameStore.getState().state?.tick).toBe(0);
  });

  it('setSpeed sets the speed of the store and the sim', () => {
    useGameStore.getState().startGame('AAA');
    useGameStore.getState().setSpeed(3);
    expect(useGameStore.getState().speed).toBe(3);
    useGameStore.getState().togglePause();
    sim.step(1000);
    expect(useGameStore.getState().state?.tick).toBe(5);
  });

  it('a snapshot of 1936-02-01 triggers one autosave to auto', async () => {
    useGameStore.getState().startGame('AAA');
    useGameStore.getState().setSpeed(4);
    useGameStore.getState().togglePause();
    sim.step(3000); // 30 days at 10 days/s: 1936-01-31
    expect(useGameStore.getState().state?.date).toBe('1936-01-31');
    await settle();
    expect(await sim.saveStore.list()).toEqual([]);
    sim.step(100); // one day: 1936-02-01
    expect(useGameStore.getState().state?.date).toBe('1936-02-01');
    await settle();
    sim.step(100);
    await settle();
    const saves = await sim.saveStore.list();
    expect(saves).toHaveLength(1);
    expect(saves[0]).toMatchObject({ slot: 'auto', status: 'ok', meta: { date: '1936-02-01', tick: 31, savedAt: '2026-12-25T10:00:00.000Z' } });
    expect(useGameStore.getState().saves).toEqual(saves);
  });

  it('autosaves when one snapshot jumps over the 1st (01-31 to 02-03)', async () => {
    useGameStore.getState().startGame('AAA');
    useGameStore.getState().setSpeed(5);
    useGameStore.getState().togglePause();
    sim.step(1000);
    expect(useGameStore.getState().state?.date).toBe('1936-01-31');
    sim.step(100); // three days in one loop, one snapshot
    expect(useGameStore.getState().state?.date).toBe('1936-02-03');
    await settle();
    const saves = await sim.saveStore.list();
    expect(saves).toMatchObject([{ slot: 'auto', status: 'ok', meta: { date: '1936-02-03' } }]);
  });

  it('saveTo then loadFrom restores the same stateHash, paused', async () => {
    useGameStore.getState().startGame('AAA');
    useGameStore.getState().setSpeed(4);
    useGameStore.getState().togglePause();
    sim.step(1000);
    await useGameStore.getState().saveTo('slot1');
    const saved = stateHash(useGameStore.getState().state!);
    sim.step(1000);
    expect(stateHash(useGameStore.getState().state!)).not.toBe(saved);
    expect(useGameStore.getState().saves.map((i) => i.slot)).toContain('slot1');

    await useGameStore.getState().loadFrom('slot1');
    const s = useGameStore.getState();
    expect(stateHash(s.state!)).toBe(saved);
    expect(s.running).toBe(false);
    expect(s.saveError).toBeNull();
    expect(stateHash(await sim.clients[0]!.client.getState())).toBe(saved);
    sim.step(5000);
    expect(stateHash(useGameStore.getState().state!)).toBe(saved);
  });

  it('saveTo saves the sim state, not an older snapshot', async () => {
    useGameStore.getState().startGame('AAA');
    const shown = useGameStore.getState().state!;
    useGameStore.getState().togglePause();
    sim.step(1000);
    useGameStore.getState().togglePause();
    // The store shows an older state than the sim holds.
    useGameStore.setState({ state: shown });
    await useGameStore.getState().saveTo('slot2');
    const saved = loadSave(await sim.saveStore.read('slot2'), { dataVersion: shown.dataVersion, scenarioId: shown.scenarioId });
    expect(saved.tick).toBe(1);
    expect(stateHash(saved)).toBe(stateHash(await sim.clients[0]!.client.getState()));
  });

  it('loadFrom of a corrupt record sets saveError and leaves state unchanged', async () => {
    useGameStore.getState().startGame('AAA');
    const before = useGameStore.getState().state!;
    const good = serializeSave(before, 'slot3', '2026-12-25T10:00:00.000Z');
    await sim.saveStore.write({ ...good, state: { ...good.state, tick: -1 } } as SaveRecord);
    await useGameStore.getState().loadFrom('slot3');
    const s = useGameStore.getState();
    expect(s.saveError).toBe('corrupt');
    expect(s.state).toBe(before);
    expect(stateHash(await sim.clients[0]!.client.getState())).toBe(stateHash(before));
  });

  it('loadFrom of a save from other data sets saveError to its code', async () => {
    useGameStore.getState().startGame('AAA');
    const before = useGameStore.getState().state!;
    await sim.saveStore.write(serializeSave({ ...before, dataVersion: 'other' }, 'slot1', '2026-12-25T10:00:00.000Z'));
    await useGameStore.getState().loadFrom('slot1');
    expect(useGameStore.getState().saveError).toBe('dataVersionMismatch');
    expect(useGameStore.getState().state).toBe(before);
  });

  it('loadFrom of an empty slot sets saveError to empty', async () => {
    useGameStore.getState().startGame('AAA');
    await useGameStore.getState().loadFrom('slot2');
    expect(useGameStore.getState().saveError).toBe('empty');
  });

  it('after back(), a snapshot from the disposed client is ignored', () => {
    useGameStore.getState().startGame('AAA');
    const old = sim.clients[0]!;
    useGameStore.getState().togglePause();
    sim.step(1000);
    const late = useGameStore.getState().state!;
    useGameStore.getState().back();
    expect(sim.time.pending()).toBe(0);
    const preview = useGameStore.getState().state;
    expect(preview?.playerPolity).toBeNull();
    for (const cb of old.listeners) cb(late);
    const s = useGameStore.getState();
    expect(s.state).toBe(preview);
    expect(s.screen).toBe('select');
    expect(s.running).toBe(false);
  });

  it('startGame for another polity right after the first shows only its snapshots', () => {
    useGameStore.getState().startGame('AAA');
    const first = sim.clients[0]!;
    useGameStore.getState().togglePause();
    useGameStore.getState().startGame('BBB');
    expect(useGameStore.getState().running).toBe(false);
    useGameStore.getState().togglePause();
    sim.step(1000);
    const seen: (string | null)[] = [];
    const unsub = useGameStore.subscribe((s) => seen.push(s.state?.playerPolity ?? null));
    for (const cb of first.listeners) cb({ ...useGameStore.getState().state!, playerPolity: 'AAA' });
    sim.step(1000);
    unsub();
    expect(useGameStore.getState().state?.playerPolity).toBe('BBB');
    expect(useGameStore.getState().state?.tick).toBe(2);
    expect(seen.every((p) => p === 'BBB')).toBe(true);
    expect(seen.length).toBeGreaterThan(0);
  });

  it('a reload disposes the running sim', async () => {
    useGameStore.getState().startGame('AAA');
    useGameStore.getState().togglePause();
    await useGameStore.getState().load('1936-01-01');
    expect(sim.time.pending()).toBe(0);
    expect(useGameStore.getState().running).toBe(false);
  });

  it('refreshSaves lists unreadable slots too', async () => {
    useGameStore.getState().startGame('AAA');
    const good = serializeSave(useGameStore.getState().state!, 'slot2', '2026-12-25T10:00:00.000Z');
    await sim.saveStore.write({ ...good, meta: { ...good.meta, formatVersion: 99 } });
    await useGameStore.getState().refreshSaves();
    expect(useGameStore.getState().saves).toEqual([{ slot: 'slot2', status: 'unreadable', reason: 'tooNew' }]);
  });

  /** States 1..n days after `from`, as the sim would emit them. */
  function daysAfter(from: GameState, n: number): GameState[] {
    const out: GameState[] = [];
    let s = from;
    for (let i = 0; i < n; i++) out.push((s = advance(s, [])));
    return out;
  }

  it('coalesces snapshots: five before one flush give one state update, with the last state', () => {
    useGameStore.getState().startGame('AAA');
    const [rec] = sim.clients;
    const snaps = daysAfter(useGameStore.getState().state!, 5);
    let updates = 0;
    const unsub = useGameStore.subscribe((s, prev) => {
      if (s.state !== prev.state) updates++;
    });
    for (const snap of snaps) for (const cb of rec!.listeners) cb(snap);
    expect(updates).toBe(0);
    expect(sim.frames.pending()).toBe(1);
    sim.frames.flush();
    unsub();
    expect(updates).toBe(1);
    expect(useGameStore.getState().state).toBe(snaps[4]);
  });

  for (const cancellable of [true, false]) {
    it(`a flush already scheduled applies nothing after back() or a new game (frame cancel ${cancellable ? 'works' : 'is a no-op'})`, () => {
      sim = simSetup({ cancellableFrames: cancellable });
      useGameStore.getState().startGame('AAA');
      const first = sim.clients[0]!;
      const late = daysAfter(useGameStore.getState().state!, 3)[2]!;
      for (const cb of first.listeners) cb(late);
      useGameStore.getState().back();
      const preview = useGameStore.getState().state;
      sim.frames.flush();
      expect(useGameStore.getState().state).toBe(preview);

      useGameStore.getState().startGame('AAA');
      const second = sim.clients[1]!;
      for (const cb of first.listeners) cb(late);
      for (const cb of second.listeners) cb(daysAfter(useGameStore.getState().state!, 1)[0]!);
      useGameStore.getState().startGame('BBB');
      const fresh = useGameStore.getState().state;
      sim.frames.flush();
      expect(useGameStore.getState().state).toBe(fresh);
      expect(useGameStore.getState().state?.playerPolity).toBe('BBB');
    });
  }

  it('a month change inside coalesced snapshots still autosaves once', async () => {
    useGameStore.getState().startGame('AAA');
    const [rec] = sim.clients;
    const snaps = daysAfter(useGameStore.getState().state!, 33); // 01-02 .. 02-03
    for (const snap of snaps.slice(0, 29)) for (const cb of rec!.listeners) cb(snap);
    sim.frames.flush(); // applies 01-30
    expect(useGameStore.getState().state?.date).toBe('1936-01-30');
    for (const snap of snaps.slice(29, 32)) for (const cb of rec!.listeners) cb(snap); // 01-31, 02-01, 02-02
    sim.frames.flush();
    expect(useGameStore.getState().state?.date).toBe('1936-02-02');
    for (const cb of rec!.listeners) cb(snaps[32]!);
    sim.frames.flush();
    await settle();
    expect(await sim.saveStore.list()).toMatchObject([{ slot: 'auto', status: 'ok', meta: { date: '1936-02-02' } }]);
  });

  it('loadFrom drops a snapshot still waiting for its frame', async () => {
    useGameStore.getState().startGame('AAA');
    await useGameStore.getState().saveTo('slot1');
    const saved = useGameStore.getState().state!;
    for (const cb of sim.clients[0]!.listeners) cb(daysAfter(saved, 4)[3]!);
    await useGameStore.getState().loadFrom('slot1');
    sim.frames.flush();
    expect(stateHash(useGameStore.getState().state!)).toBe(stateHash(saved));
  });

  it('a save error of an operation from the previous game does not reach the next game', async () => {
    useGameStore.getState().startGame('AAA');
    const before = useGameStore.getState().state!;
    const good = serializeSave(before, 'slot3', '2026-12-25T10:00:00.000Z');
    await sim.saveStore.write({ ...good, state: { ...good.state, tick: -1 } } as SaveRecord);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const read = sim.saveStore.read.bind(sim.saveStore);
    sim.saveStore.read = async (slot) => {
      await gate;
      return read(slot);
    };
    const loading = useGameStore.getState().loadFrom('slot3');
    useGameStore.getState().startGame('BBB');
    release();
    await loading;
    expect(useGameStore.getState().saveError).toBeNull();
    expect(useGameStore.getState().state?.playerPolity).toBe('BBB');

    // A failing write of a save from the previous game is not reported either.
    const write = sim.saveStore.write.bind(sim.saveStore);
    let releaseWrite!: () => void;
    const writeGate = new Promise<void>((r) => (releaseWrite = r));
    sim.saveStore.write = async () => {
      await writeGate;
      throw new Error('disk full');
    };
    const saving = useGameStore.getState().saveTo('slot1');
    await settle();
    useGameStore.getState().back();
    useGameStore.getState().startGame('AAA');
    releaseWrite();
    await saving;
    expect(useGameStore.getState().saveError).toBeNull();
    sim.saveStore.write = write;
  });

  it('a store that cannot be listed or read sets storageUnavailable, not storageFailed', async () => {
    sim.saveStore.list = () => Promise.reject(new Error('IndexedDB blocked'));
    sim.saveStore.read = () => Promise.reject(new Error('IndexedDB blocked'));
    useGameStore.getState().startGame('AAA');
    await settle();
    expect(useGameStore.getState().saveError).toBe('storageUnavailable');
    useGameStore.setState({ saveError: null });
    await useGameStore.getState().loadFrom('slot1');
    expect(useGameStore.getState().saveError).toBe('storageUnavailable');
  });

  it('a save that cannot be written sets storageFailed', async () => {
    useGameStore.getState().startGame('AAA');
    await settle();
    sim.saveStore.write = () => Promise.reject(new Error('disk full'));
    await useGameStore.getState().saveTo('slot1');
    expect(useGameStore.getState().saveError).toBe('storageFailed');
  });

  it('a failed tick pauses the game and sets saveError to simFailed; saving still works', async () => {
    useGameStore.getState().startGame('AAA');
    useGameStore.getState().togglePause();
    for (const cb of sim.clients[0]!.errorListeners) cb({ message: 'boom', fatal: false });
    expect(useGameStore.getState().running).toBe(false);
    expect(useGameStore.getState().saveError).toBe('simFailed');
    await useGameStore.getState().saveTo('slot1');
    expect(useGameStore.getState().saveError).toBeNull();
  });

  it('after a worker crash, saveTo and loadFrom settle with simFailed and play does nothing', async () => {
    useGameStore.getState().startGame('AAA');
    await useGameStore.getState().saveTo('slot1');
    for (const cb of sim.clients[0]!.errorListeners) cb({ message: 'worker died', fatal: true });
    useGameStore.setState({ saveError: null });
    await useGameStore.getState().saveTo('slot2');
    expect(useGameStore.getState().saveError).toBe('simFailed');
    useGameStore.setState({ saveError: null });
    await useGameStore.getState().loadFrom('slot1');
    expect(useGameStore.getState().saveError).toBe('simFailed');
    useGameStore.getState().togglePause();
    expect(useGameStore.getState().running).toBe(false);
    expect(await sim.saveStore.read('slot2')).toBeNull();
  });

  it('saveTo sets simFailed when the sim rejects getState while the game runs', async () => {
    useGameStore.getState().startGame('AAA');
    sim.clients[0]!.client.getState = () => Promise.reject(new Error('sim worker failed'));
    await useGameStore.getState().saveTo('slot1');
    expect(useGameStore.getState().saveError).toBe('simFailed');
  });
});


describe('the default frame scheduler (rAF raced against a backup timer)', () => {
  type Raf = { cb: FrameRequestCallback; id: number };
  let rafs: Raf[];
  let cancelled: number[];
  beforeEach(() => {
    vi.useFakeTimers();
    rafs = [];
    cancelled = [];
    let nextId = 1;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      const id = nextId++;
      rafs.push({ cb, id });
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => void cancelled.push(id));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs on the timer when rAF never fires, once', () => {
    const cb = vi.fn();
    defaultFrame(cb);
    vi.advanceTimersByTime(FRAME_BACKUP_MS - 1);
    expect(cb).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cancelled).toEqual([rafs[0]!.id]);
    rafs[0]!.cb(0); // a late frame does nothing
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('rAF firing first cancels the timer, so nothing runs twice', () => {
    const cb = vi.fn();
    defaultFrame(cb);
    rafs[0]!.cb(0);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(10 * FRAME_BACKUP_MS);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('its cancel stops both', () => {
    const cb = vi.fn();
    const cancel = defaultFrame(cb);
    cancel();
    expect(cancelled).toEqual([rafs[0]!.id]);
    expect(vi.getTimerCount()).toBe(0);
    rafs[0]!.cb(0);
    vi.advanceTimersByTime(10 * FRAME_BACKUP_MS);
    expect(cb).not.toHaveBeenCalled();
  });

  it('in a hidden tab (rAF never fires) the store still applies snapshots and autosaves every month', async () => {
    const time = fakeTime();
    const saveStore = createMemorySaveStore();
    // The default frame scheduler: `frame` is not given.
    configureSim({
      createClient: (s) => createInProcessSimClient(s, { now: time.now, schedule: time.schedule }),
      saveStore,
      clock: () => '2026-12-25T10:00:00.000Z',
    });
    useGameStore.setState(initial, true);
    await useGameStore.getState().load('1936-01-01');
    useGameStore.getState().startGame('AAA');
    useGameStore.getState().setSpeed(5);
    useGameStore.getState().togglePause();
    const autosaved: string[] = [];
    const write = saveStore.write.bind(saveStore);
    saveStore.write = async (rec) => {
      autosaved.push(rec.meta.date);
      return write(rec);
    };
    // About 70 days, one sim loop per 250 ms of the backup timer.
    for (let i = 0; i < 9; i++) {
      time.step(250);
      await vi.advanceTimersByTimeAsync(FRAME_BACKUP_MS);
    }
    expect(useGameStore.getState().state?.tick).toBeGreaterThan(60);
    // One autosave per new month, each from the first snapshot the timer applied in it (7–8 days a step).
    expect(autosaved).toEqual(['1936-02-07', '1936-03-01']);
    expect(rafs.length).toBeGreaterThan(0); // rAF was asked, and never answered
  });
});
