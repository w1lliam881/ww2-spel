import { useGameStore } from '../../src/store/gameStore';
import { minimalBundle } from '../content/fixtures/minimalBundle';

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
