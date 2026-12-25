import { stateHash, type GameState } from '../../src/engine';
import { loadSave, serializeSave, type SaveRecord } from '../../src/persistence/saveFormat';
import { createMemorySaveStore } from '../../src/persistence/saveStore';
import { configureSim, useGameStore } from '../../src/store/gameStore';
import { createInProcessSimClient, type SimClient } from '../../src/worker/simClient';
import { minimalBundle } from '../content/fixtures/minimalBundle';
import { fakeTime } from '../worker/fakeTime';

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

type Recorded = { client: SimClient; listeners: ((s: GameState) => void)[] };

/** In-process clients on one fake clock; each records the snapshot listeners the store registers. */
function simSetup() {
  const time = fakeTime();
  const saveStore = createMemorySaveStore();
  const clients: Recorded[] = [];
  configureSim({
    createClient(initial) {
      const client = createInProcessSimClient(initial, { now: time.now, schedule: time.schedule });
      const rec: Recorded = { client, listeners: [] };
      clients.push(rec);
      return {
        ...client,
        onSnapshot(cb) {
          rec.listeners.push(cb);
          return client.onSnapshot(cb);
        },
      };
    },
    saveStore,
    clock: () => '2026-12-25T10:00:00.000Z',
  });
  return { time, saveStore, clients };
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
    sim.time.step(5000);
    expect(useGameStore.getState().state?.date).toBe('1936-01-01');
    useGameStore.getState().togglePause();
    sim.time.step(1000);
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
    sim.time.step(5000);
    expect(useGameStore.getState().state?.tick).toBe(0);
  });

  it('setSpeed sets the speed of the store and the sim', () => {
    useGameStore.getState().startGame('AAA');
    useGameStore.getState().setSpeed(3);
    expect(useGameStore.getState().speed).toBe(3);
    useGameStore.getState().togglePause();
    sim.time.step(1000);
    expect(useGameStore.getState().state?.tick).toBe(5);
  });

  it('a snapshot of 1936-02-01 triggers one autosave to auto', async () => {
    useGameStore.getState().startGame('AAA');
    useGameStore.getState().setSpeed(5);
    useGameStore.getState().togglePause();
    sim.time.step(1000); // 30 days: 1936-01-31
    expect(useGameStore.getState().state?.date).toBe('1936-01-31');
    await settle();
    expect(await sim.saveStore.list()).toEqual([]);
    sim.time.step(34); // one day: 1936-02-01
    expect(useGameStore.getState().state?.date).toBe('1936-02-01');
    await settle();
    sim.time.step(34);
    await settle();
    const saves = await sim.saveStore.list();
    expect(saves).toHaveLength(1);
    expect(saves[0]).toMatchObject({ slot: 'auto', status: 'ok', meta: { date: '1936-02-01', tick: 31, savedAt: '2026-12-25T10:00:00.000Z' } });
    expect(useGameStore.getState().saves).toEqual(saves);
  });

  it('autosaves when one snapshot jumps over the 1st (01-31 to 02-02)', async () => {
    useGameStore.getState().startGame('AAA');
    useGameStore.getState().setSpeed(5);
    useGameStore.getState().togglePause();
    sim.time.step(1000);
    expect(useGameStore.getState().state?.date).toBe('1936-01-31');
    sim.time.step(67); // two days in one loop
    expect(useGameStore.getState().state?.date).toBe('1936-02-02');
    await settle();
    const saves = await sim.saveStore.list();
    expect(saves).toMatchObject([{ slot: 'auto', status: 'ok', meta: { date: '1936-02-02' } }]);
  });

  it('saveTo then loadFrom restores the same stateHash, paused', async () => {
    useGameStore.getState().startGame('AAA');
    useGameStore.getState().setSpeed(4);
    useGameStore.getState().togglePause();
    sim.time.step(1000);
    await useGameStore.getState().saveTo('slot1');
    const saved = stateHash(useGameStore.getState().state!);
    sim.time.step(1000);
    expect(stateHash(useGameStore.getState().state!)).not.toBe(saved);
    expect(useGameStore.getState().saves.map((i) => i.slot)).toContain('slot1');

    await useGameStore.getState().loadFrom('slot1');
    const s = useGameStore.getState();
    expect(stateHash(s.state!)).toBe(saved);
    expect(s.running).toBe(false);
    expect(s.saveError).toBeNull();
    expect(stateHash(await sim.clients[0]!.client.getState())).toBe(saved);
    sim.time.step(5000);
    expect(stateHash(useGameStore.getState().state!)).toBe(saved);
  });

  it('saveTo saves the sim state, not an older snapshot', async () => {
    useGameStore.getState().startGame('AAA');
    const shown = useGameStore.getState().state!;
    useGameStore.getState().togglePause();
    sim.time.step(1000);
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
    sim.time.step(1000);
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
    sim.time.step(1000);
    const seen: (string | null)[] = [];
    const unsub = useGameStore.subscribe((s) => seen.push(s.state?.playerPolity ?? null));
    for (const cb of first.listeners) cb({ ...useGameStore.getState().state!, playerPolity: 'AAA' });
    sim.time.step(1000);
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
});
