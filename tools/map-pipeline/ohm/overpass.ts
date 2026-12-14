/**
 * The only network client for OpenHistoricalMap: posts Overpass QL to the OHM Overpass API with a
 * 300 s timeout and up to three retries with exponential backoff.
 */
export const OVERPASS_URL = 'https://overpass-api.openhistoricalmap.org/api/interpreter';
export const OVERPASS_TIMEOUT_S = 300;

const HEADER = `[out:json][timeout:${OVERPASS_TIMEOUT_S}];`;
const idList = (ids: readonly number[]): string => [...ids].sort((a, b) => a - b).join(',');

/** Query 1: tags of every country-level administrative boundary relation, any date. */
export const tagsQuery = (): string => `${HEADER}rel["boundary"="administrative"]["admin_level"="2"];out tags;`;
/** Query 2: the relations with their member geometry. */
export const geometryQuery = (ids: readonly number[]): string => `${HEADER}rel(id:${idList(ids)});out geom;`;
/** Query 3: tags of the relations' member ways (for the license check). */
export const wayTagsQuery = (ids: readonly number[]): string => `${HEADER}rel(id:${idList(ids)});way(r);out tags;`;

export type OverpassElement = { type: string; id: number; tags?: Record<string, string>; [k: string]: unknown };
export type OverpassResponse = { osm3s?: { timestamp_osm_base?: string }; elements: OverpassElement[]; remark?: string };

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;
export type OverpassOptions = {
  retries?: number;
  timeoutMs?: number;
  backoffMs?: number;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  log?: (msg: string) => void;
};

class FatalError extends Error {}

/** Runs one Overpass query. Retries network errors, timeouts, 429, 5xx and runtime-error remarks. */
export async function runOverpass(query: string, opts: OverpassOptions = {}): Promise<OverpassResponse> {
  const retries = opts.retries ?? 3;
  const timeoutMs = opts.timeoutMs ?? OVERPASS_TIMEOUT_S * 1000;
  const backoffMs = opts.backoffMs ?? 15_000;
  const fetchImpl: FetchLike = opts.fetchImpl ?? ((url, init) => fetch(url, init));
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) {
      const wait = backoffMs * 3 ** (attempt - 1);
      opts.log?.(`overpass: retry ${attempt}/${retries} in ${wait / 1000} s after: ${lastError instanceof Error ? lastError.message : String(lastError)}`);
      await sleep(wait);
    }
    try {
      const res = await fetchImpl(OVERPASS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ data: query }).toString(),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        const msg = `Overpass HTTP ${res.status} ${res.statusText}`.trim();
        if (res.status === 429 || res.status >= 500) throw new Error(msg);
        throw new FatalError(msg);
      }
      const body = (await res.json()) as OverpassResponse;
      if (typeof body.remark === 'string' && /error/i.test(body.remark)) throw new Error(`Overpass remark: ${body.remark}`);
      if (!Array.isArray(body.elements)) throw new Error('Overpass response has no elements array');
      return body;
    } catch (e) {
      if (e instanceof FatalError) throw e;
      lastError = e;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
