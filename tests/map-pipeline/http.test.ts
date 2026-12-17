// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { checkFetchEnvironment, fetchWithRetry, isRetryableStatus, NonRetryableError } from '../../tools/map-pipeline/http';

type Canned = (init: RequestInit) => Promise<Response>;
function fakeFetch(responses: Canned[]) {
  const calls: RequestInit[] = [];
  const impl = async (_url: string, init: RequestInit): Promise<Response> => {
    calls.push(init);
    const next = responses.shift();
    if (!next) throw new Error('no more canned responses');
    return next(init);
  };
  return { impl, calls };
}
const text = (body: string, status = 200) => async () => new Response(body, { status });
const reject = (msg: string) => async () => {
  throw new TypeError(msg);
};
const noSleep = async () => {};
const readText = async (res: Response) => res.text();

describe('isRetryableStatus', () => {
  it('retries 408, 429 and 5xx only', () => {
    expect([408, 429, 500, 502, 503, 504].every(isRetryableStatus)).toBe(true);
    expect([200, 400, 401, 403, 404].some(isRetryableStatus)).toBe(false);
  });
});

describe('fetchWithRetry', () => {
  it('returns what read() returns on success', async () => {
    const { impl } = fakeFetch([text('ok')]);
    await expect(fetchWithRetry('https://x.test/a', {}, readText, { fetchImpl: impl, sleep: noSleep })).resolves.toBe('ok');
  });

  it('retries a rejected fetch and a retryable status, then succeeds; logs each retry', async () => {
    const log: string[] = [];
    const { impl, calls } = fakeFetch([reject('fetch failed'), text('busy', 408), text('ok')]);
    const sleeps: number[] = [];
    const out = await fetchWithRetry('https://x.test/a', {}, readText, {
      fetchImpl: impl,
      sleep: async (ms) => void sleeps.push(ms),
      backoffMs: 10,
      log: (m) => log.push(m),
    });
    expect(out).toBe('ok');
    expect(calls).toHaveLength(3);
    expect(sleeps).toEqual([10, 30]);
    expect(log).toHaveLength(2);
    expect(log[0]).toMatch(/retry 1\/3.*fetch failed/);
    expect(log[1]).toMatch(/retry 2\/3.*HTTP 408/);
  });

  it('gives up after three retries with the status, URL and the first 500 characters of the body', async () => {
    const body = 'E'.repeat(600);
    const { impl, calls } = fakeFetch([text(body, 503), text(body, 503), text(body, 503), text(body, 503)]);
    let err = new Error('did not throw');
    try {
      await fetchWithRetry('https://x.test/b', {}, readText, { fetchImpl: impl, sleep: noSleep });
    } catch (e) {
      err = e as Error;
    }
    expect(calls).toHaveLength(4);
    expect(err.message).toMatch(/HTTP 503/);
    expect(err.message).toContain('https://x.test/b');
    expect(err.message).toContain('E'.repeat(500));
    expect(err.message).not.toContain('E'.repeat(501));
  });

  it('does not retry a 400 and reports its body', async () => {
    const { impl, calls } = fakeFetch([text('parse error: line 1', 400)]);
    await expect(fetchWithRetry('https://x.test/c', {}, readText, { fetchImpl: impl, sleep: noSleep })).rejects.toThrow(/HTTP 400.*parse error: line 1/);
    expect(calls).toHaveLength(1);
  });

  it('retries when read() throws, but not when it throws NonRetryableError', async () => {
    let n = 0;
    const flaky = async (res: Response) => {
      if (n++ === 0) throw new Error('bad body');
      return res.text();
    };
    const a = fakeFetch([text('1'), text('2')]);
    await expect(fetchWithRetry('u', {}, flaky, { fetchImpl: a.impl, sleep: noSleep })).resolves.toBe('2');
    const b = fakeFetch([text('1'), text('2')]);
    const fatal = async () => {
      throw new NonRetryableError('nope');
    };
    await expect(fetchWithRetry('u', {}, fatal, { fetchImpl: b.impl, sleep: noSleep })).rejects.toThrow('nope');
    expect(b.calls).toHaveLength(1);
  });

  it('aborts an attempt that exceeds the timeout, then retries', async () => {
    const hang: Canned = (init) =>
      new Promise<Response>((_resolve, rejectP) => {
        init.signal?.addEventListener('abort', () => rejectP(init.signal?.reason));
      });
    const { impl, calls } = fakeFetch([hang, text('ok')]);
    const out = await fetchWithRetry('u', {}, readText, { fetchImpl: impl, sleep: noSleep, timeoutMs: 20 });
    expect(out).toBe('ok');
    expect(calls).toHaveLength(2);
    expect(calls[0]!.signal).toBeInstanceOf(AbortSignal);
  });
});

describe('checkFetchEnvironment', () => {
  it('is quiet without a proxy', () => {
    expect(checkFetchEnvironment({}, '22.12.0')).toEqual({ warnings: [], errors: [] });
  });

  it('warns when a proxy is set but NODE_USE_ENV_PROXY is not', () => {
    const r = checkFetchEnvironment({ HTTPS_PROXY: 'http://p:1' }, '22.23.5');
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([expect.stringMatching(/NODE_USE_ENV_PROXY=1/)]);
    expect(checkFetchEnvironment({ https_proxy: 'http://p:1' }, '22.23.5').warnings).toHaveLength(1);
    expect(checkFetchEnvironment({ HTTPS_PROXY: 'http://p:1', NODE_USE_ENV_PROXY: '1' }, '22.23.5')).toEqual({ warnings: [], errors: [] });
  });

  it('is an error when a proxy is set and Node is older than 22.21', () => {
    expect(checkFetchEnvironment({ HTTPS_PROXY: 'http://p:1', NODE_USE_ENV_PROXY: '1' }, '22.20.9').errors).toEqual([expect.stringMatching(/22\.21/)]);
    expect(checkFetchEnvironment({ HTTPS_PROXY: 'http://p:1', NODE_USE_ENV_PROXY: '1' }, '23.0.0').errors).toEqual([]);
  });
});
