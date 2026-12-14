// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { geometryQuery, runOverpass, tagsQuery, wayTagsQuery } from '../../tools/map-pipeline/ohm/overpass';

/** A fake fetch that replays canned responses; no network is touched. */
function fakeFetch(responses: (() => Response)[]) {
  const calls: RequestInit[] = [];
  const impl = async (_url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    calls.push(init ?? {});
    const next = responses.shift();
    if (!next) throw new Error('no more canned responses');
    return next();
  };
  return { impl, calls };
}
const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
const noSleep = async () => {};

describe('Overpass queries', () => {
  it('builds the three query kinds with a 300 s server timeout', () => {
    expect(tagsQuery()).toBe('[out:json][timeout:300];rel["boundary"="administrative"]["admin_level"="2"];out tags;');
    expect(geometryQuery([3, 1, 2])).toBe('[out:json][timeout:300];rel(id:1,2,3);out geom;');
    expect(wayTagsQuery([5, 4])).toBe('[out:json][timeout:300];rel(id:4,5);way(r);out tags;');
  });
});

describe('runOverpass', () => {
  it('posts the query form-encoded and returns the JSON', async () => {
    const { impl, calls } = fakeFetch([json({ osm3s: { timestamp_osm_base: 't' }, elements: [] })]);
    const res = await runOverpass('q;', { fetchImpl: impl, sleep: noSleep });
    expect(res.elements).toEqual([]);
    expect(calls[0]!.method).toBe('POST');
    expect(String(calls[0]!.body)).toBe('data=q%3B');
  });

  it('retries on a server error and succeeds', async () => {
    const { impl, calls } = fakeFetch([json({}, 504), json({}, 429), json({ elements: [1] })]);
    const res = await runOverpass('q', { fetchImpl: impl, sleep: noSleep });
    expect(res.elements).toEqual([1]);
    expect(calls).toHaveLength(3);
  });

  it('treats a runtime-error remark as a failure and gives up after three retries', async () => {
    const remark = json({ elements: [], remark: 'runtime error: Query timed out in "query" at line 1 after 301 seconds.' });
    const { impl, calls } = fakeFetch([remark, remark, remark, remark]);
    await expect(runOverpass('q', { fetchImpl: impl, sleep: noSleep })).rejects.toThrow(/runtime error/);
    expect(calls).toHaveLength(4);
  });

  it('does not retry a 400 Bad Request', async () => {
    const { impl, calls } = fakeFetch([json({}, 400)]);
    await expect(runOverpass('q', { fetchImpl: impl, sleep: noSleep })).rejects.toThrow(/400/);
    expect(calls).toHaveLength(1);
  });
});
