import { loadScenario, ScenarioLoadError } from '../../src/content/loadScenario';
import { minimalBundle } from './fixtures/minimalBundle';

function mockFetch(bundle: unknown, topo: unknown = { type: 'Topology' }): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/bundle.json')) return new Response(JSON.stringify(bundle), { status: 200 });
    if (url.endsWith('/regions.topo.json')) return new Response(JSON.stringify(topo), { status: 200 });
    return new Response('nope', { status: 404 });
  }) as typeof fetch;
}

describe('loadScenario', () => {
  it('loads a valid bundle and attaches the topology', async () => {
    const b = await loadScenario('/generated', '1936-01-01', mockFetch(minimalBundle()));
    expect(Object.keys(b.polities)).toEqual(['AAA', 'BBB', 'CCC']);
    expect(b.topology).toEqual({ type: 'Topology' });
  });

  it('rejects an unknown region owner with the issue path', async () => {
    const bad = minimalBundle();
    bad.regions.R_X = { ...bad.regions.R_A!, id: 'R_X', owner: 'ZZZ' };
    const err = await loadScenario('/generated', '1936-01-01', mockFetch(bad)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ScenarioLoadError);
    expect((err as ScenarioLoadError).issues.map((i) => i.path)).toContain('regions.R_X.owner');
  });

  it('rejects a bundle with the wrong shape', async () => {
    const err = await loadScenario('/generated', '1936-01-01', mockFetch({ manifest: 1 })).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ScenarioLoadError);
  });

  it('rejects when a file cannot be fetched', async () => {
    const f = (async () => new Response('', { status: 404 })) as unknown as typeof fetch;
    await expect(loadScenario('/generated', '1936-01-01', f)).rejects.toBeInstanceOf(ScenarioLoadError);
  });

  it('rejects when only the topology fetch fails', async () => {
    const f = (async (input: RequestInfo | URL) =>
      String(input).endsWith('/bundle.json') ? new Response(JSON.stringify(minimalBundle())) : new Response('', { status: 404 })) as typeof fetch;
    await expect(loadScenario('/generated', '1936-01-01', f)).rejects.toThrow(/regions\.topo\.json/);
  });

  it('rejects invalid JSON', async () => {
    const f = (async () => new Response('{not json', { status: 200 })) as unknown as typeof fetch;
    await expect(loadScenario('/generated', '1936-01-01', f)).rejects.toThrow(/not valid JSON/);
  });

  it('rejects a network failure', async () => {
    const f = (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    await expect(loadScenario('/generated', '1936-01-01', f)).rejects.toThrow(/offline/);
  });

  it.each([null, 42, { type: 'Nope' }])('rejects a malformed topology %j', async (topo) => {
    const err = await loadScenario('/generated', '1936-01-01', mockFetch(minimalBundle(), topo)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ScenarioLoadError);
    expect((err as ScenarioLoadError).issues.map((i) => i.path)).toContain('topology');
  });
});
