/**
 * The only network client for OpenHistoricalMap: posts Overpass QL to the OHM Overpass API with a
 * 300 s server timeout (360 s on the client, so a query the server finishes in time is not cut off
 * during transfer) and up to three retries with exponential backoff (via fetchWithRetry).
 */
import { fetchWithRetry, type RetryOptions } from '../http';

export const OVERPASS_URL = 'https://overpass-api.openhistoricalmap.org/api/interpreter';
export const OVERPASS_TIMEOUT_S = 300;
export const OVERPASS_CLIENT_TIMEOUT_MS = 360_000;

const HEADER = `[out:json][timeout:${OVERPASS_TIMEOUT_S}];`;
const idList = (ids: readonly number[]): string => [...ids].sort((a, b) => a - b).join(',');

/** Query 1: tags of every country-level administrative boundary relation, any date. */
export const tagsQuery = (): string => `${HEADER}rel["boundary"="administrative"]["admin_level"="2"];out tags;`;
/** Query 2: the relations with their member geometry. */
export const geometryQuery = (ids: readonly number[]): string => `${HEADER}rel(id:${idList(ids)});out geom;`;
/** Query 3: tags of the relations' member ways (for the license check). Untagged ways are listed too. */
export const wayTagsQuery = (ids: readonly number[]): string => `${HEADER}rel(id:${idList(ids)});way(r);out tags;`;

export type OverpassElement = { type: string; id: number; tags?: Record<string, string>; [k: string]: unknown };
export type OverpassResponse = { osm3s?: { timestamp_osm_base?: string }; elements: OverpassElement[]; remark?: string };

async function readOverpass(res: Response): Promise<OverpassResponse> {
  const text = await res.text();
  let body: OverpassResponse;
  try {
    body = JSON.parse(text) as OverpassResponse;
  } catch {
    throw new Error(`Overpass returned non-JSON (HTTP ${res.status}) from ${OVERPASS_URL}: ${text.slice(0, 500)}`);
  }
  if (typeof body.remark === 'string' && /error/i.test(body.remark)) throw new Error(`Overpass remark from ${OVERPASS_URL}: ${body.remark.slice(0, 500)}`);
  if (!Array.isArray(body.elements)) throw new Error(`Overpass response from ${OVERPASS_URL} has no elements array: ${text.slice(0, 500)}`);
  return body;
}

/** Runs one Overpass query. Retries network errors, timeouts, 408/429/5xx, non-JSON bodies and runtime-error remarks. */
export async function runOverpass(query: string, opts: RetryOptions = {}): Promise<OverpassResponse> {
  return fetchWithRetry(
    OVERPASS_URL,
    { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ data: query }).toString() },
    readOverpass,
    { timeoutMs: OVERPASS_CLIENT_TIMEOUT_MS, ...opts },
  );
}
