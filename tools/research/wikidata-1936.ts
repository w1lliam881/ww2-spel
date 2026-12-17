/**
 * Wikidata research input for the 1 January 1936 polity facts.
 *
 * `npm run research:wikidata` sends one SPARQL query per batch of polities to query.wikidata.org and
 * caches the raw answers in `data/research/wikidata-1936-01-01.json` (Wikidata is CC0). The cache is
 * draft input only: every value taken from it is cross-checked against a non-Wikimedia reference
 * before it is entered in a polity file (see the Task 8 report and docs/reports/stage1-data-review.md).
 *
 * `parseWikidataResults` turns the cached answers into per-item candidates for one day:
 * - heads of state (P35, or holders of the item's P1906 office),
 * - heads of government (P6, or holders of the item's P1313 office),
 * - capitals (P36, with P625 coordinates),
 * - official names (P1448, monolingual text),
 * keeping only statements valid on that day (P580 ≤ day < P582; a missing P580 or P582 is open) and
 * preserving every reference URL (P854).
 *
 * Date precision (ruling R50): the query asks for the precision of every P582 end date. An end with
 * year precision (9) is read as the end of that year and one with month precision (10) as the end of
 * that month, so a statement that ended "in 1936" still counts as valid on 1 January 1936. Candidate
 * `end` dates are exclusive: for such ends they are the first day of the next year or month. Start
 * dates (P580) are compared at the day the literal gives; a year-precision start of 1936 therefore
 * counts as valid on 1 January 1936. A missing start is open-ended (an undated statement is kept).
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export type PersonCandidate = { qid: string; label: string; start: string | null; end: string | null; refs: string[] };
export type CapitalCandidate = PersonCandidate & { lon: number | null; lat: number | null };
export type NameCandidate = { text: string; lang: string; start: string | null; end: string | null; refs: string[] };
export type WikidataCandidates = {
  headsOfState: PersonCandidate[];
  headsOfGovernment: PersonCandidate[];
  capitals: CapitalCandidate[];
  /** Official names (P1448). An addition to the brief's interface, used as draft input for `officialName`. */
  officialNames: NameCandidate[];
};

type Binding = Record<string, { type: string; value: string } | undefined>;

const ENTITY = /^https?:\/\/www\.wikidata\.org\/entity\/(Q[1-9][0-9]*)$/;
const ROLES = { hos: 'headsOfState', hog: 'headsOfGovernment', capital: 'capitals' } as const;

function qidOf(v: { value: string } | undefined): string | null {
  const m = v ? ENTITY.exec(v.value) : null;
  return m ? (m[1] as string) : null;
}

/** The calendar day (YYYY-MM-DD) of a Wikidata time literal such as `1934-08-02T00:00:00Z`; null if absent. */
function dayOf(v: { value: string } | undefined): string | null {
  if (!v) return null;
  const m = /^([+-]?\d{4,})-(\d{2})-(\d{2})/.exec(v.value);
  return m ? `${m[1]!.replace(/^\+/, '')}-${m[2]}-${m[3]}` : null;
}

/**
 * The exclusive end day of a P582 literal, widened by its precision (ruling R50): year precision
 * (9) → 1 January of the next year; month precision (10) → the first day of the next month.
 */
function endOf(v: { value: string } | undefined, precision: { value: string } | undefined): string | null {
  const day = dayOf(v);
  if (day === null) return null;
  const p = precision ? Number(precision.value) : 11;
  const m = /^(-?\d+)-(\d{2})-\d{2}$/.exec(day)!;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const pad = (n: number, w: number) => String(n).padStart(w, '0');
  if (p <= 9) return `${pad(year + 1, 4)}-01-01`;
  if (p === 10) return month === 12 ? `${pad(year + 1, 4)}-01-01` : `${pad(year, 4)}-${pad(month + 1, 2)}-01`;
  return day;
}

function bindingsOf(json: unknown): Binding[] {
  const results = (json as { results?: { bindings?: unknown } } | null)?.results;
  if (!results || !Array.isArray(results.bindings)) throw new Error('parseWikidataResults: expected SPARQL JSON results with results.bindings');
  return results.bindings as Binding[];
}

function point(v: { value: string } | undefined): { lon: number; lat: number } | null {
  const m = v ? /^Point\(([-0-9.eE]+) ([-0-9.eE]+)\)$/.exec(v.value) : null;
  return m ? { lon: Number(m[1]), lat: Number(m[2]) } : null;
}

/**
 * Candidates per polity item valid on `isoDay` (YYYY-MM-DD). Statements are kept when
 * start ≤ day < end; a missing start or end is open-ended, and a year- or month-precision end is
 * widened to the end of that year or month. Rows repeating one statement (one per
 * reference) are merged, keeping every reference URL once, in order.
 */
export function parseWikidataResults(json: unknown, isoDay: string): Record<string, WikidataCandidates> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDay)) throw new Error(`parseWikidataResults: day must be YYYY-MM-DD, got "${isoDay}"`);
  const out: Record<string, WikidataCandidates> = {};
  for (const b of bindingsOf(json)) {
    const polity = qidOf(b['polity']);
    const role = b['role']?.value;
    const start = dayOf(b['start']);
    const end = endOf(b['end'], b['endPrecision']);
    if (!polity || (start !== null && start > isoDay) || (end !== null && end <= isoDay)) continue;
    const ref = b['ref']?.value;
    const entry = (out[polity] ??= { headsOfState: [], headsOfGovernment: [], capitals: [], officialNames: [] });

    if (role === 'officialName') {
      const lit = b['item'] as { value: string; 'xml:lang'?: string } | undefined;
      if (!lit?.value) continue;
      const lang = lit['xml:lang'] ?? '';
      let name = entry.officialNames.find((n) => n.text === lit.value && n.lang === lang && n.start === start && n.end === end);
      if (!name) entry.officialNames.push((name = { text: lit.value, lang, start, end, refs: [] }));
      if (ref && !name.refs.includes(ref)) name.refs.push(ref);
      continue;
    }

    const item = qidOf(b['item']);
    if (!item || !role || !Object.hasOwn(ROLES, role)) continue;
    const list: PersonCandidate[] = entry[ROLES[role as keyof typeof ROLES]];
    let cand = list.find((c) => c.qid === item && c.start === start && c.end === end);
    if (!cand) {
      const person: PersonCandidate = { qid: item, label: b['itemLabel']?.value ?? item, start, end, refs: [] };
      const p = role === 'capital' ? point(b['coord']) : undefined;
      const capital: CapitalCandidate = { ...person, lon: p?.lon ?? null, lat: p?.lat ?? null };
      const added: PersonCandidate = role === 'capital' ? capital : person;
      list.push(added);
      cand = added;
    }
    if (ref && !cand.refs.includes(ref)) cand.refs.push(ref);
  }
  return out;
}

/** SPARQL for heads of state, heads of government and capitals of `qids`, with qualifiers and references. */
export function buildQuery(qids: string[]): string {
  const values = qids.map((q) => `wd:${q}`).join(' ');
  const tail = () => `?st wikibase:rank ?rank . FILTER(?rank != wikibase:DeprecatedRank)
      OPTIONAL { ?st pq:P580 ?start } OPTIONAL { ?st pq:P582 ?end . ?st pqv:P582 ?endV . ?endV wikibase:timePrecision ?endPrecision } OPTIONAL { ?st prov:wasDerivedFrom/pr:P854 ?ref }
      FILTER(!BOUND(?end) || STR(?end) >= "1900") FILTER(!BOUND(?start) || STR(?start) <= "1960")`;
  return `SELECT ?polity ?role ?item ?itemLabel ?start ?end ?endPrecision ?ref ?coord WHERE {
  VALUES ?polity { ${values} }
  {
    { ?polity p:P35 ?st . ?st ps:P35 ?item . BIND("hos" AS ?role) ${tail()} }
    UNION { ?polity p:P6 ?st . ?st ps:P6 ?item . BIND("hog" AS ?role) ${tail()} }
    UNION { ?polity wdt:P1906 ?office . ?st ps:P39 ?office . ?item p:P39 ?st . BIND("hos" AS ?role) ${tail()} }
    UNION { ?polity wdt:P1313 ?office . ?st ps:P39 ?office . ?item p:P39 ?st . BIND("hog" AS ?role) ${tail()} }
    UNION { ?polity p:P1448 ?st . ?st ps:P1448 ?item . BIND("officialName" AS ?role) ${tail()} }
    UNION { ?polity p:P36 ?st . ?st ps:P36 ?item . BIND("capital" AS ?role) OPTIONAL { ?item wdt:P625 ?coord } ${tail()} }
  }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}`;
}

const ROOT = resolve(import.meta.dirname, '../..');
export const DAY = '1936-01-01';
export const CACHE_FILE = join(ROOT, 'data', 'research', `wikidata-${DAY}.json`);
const POLITY_DIR = join(ROOT, 'data', 'scenarios', DAY, 'polities');
const ENDPOINT = 'https://query.wikidata.org/sparql';

/**
 * Extra items queried for research only: modern or umbrella items for polities whose own item is
 * missing or carries no office data. They are never written into the polity files.
 */
export const RESEARCH_EXTRA_QIDS: Record<string, string[]> = JSON.parse(readFileSync(join(import.meta.dirname, 'wikidata-extra-qids.json'), 'utf8')) as Record<
  string,
  string[]
>;

/** POSTs one query; retries a failed request (HTTP 5xx, 429 or a network error) up to 3 times with a growing pause. */
async function queryWithRetry(query: string, label: string): Promise<{ results: { bindings: unknown[] } }> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/sparql-results+json', 'user-agent': 'ww2-spel-research/0.1' },
        body: new URLSearchParams({ query }).toString(),
      });
      if (res.ok) return (await res.json()) as { results: { bindings: unknown[] } };
      if (res.status < 500 && res.status !== 429) throw new Error(`research:wikidata: ${label} failed: HTTP ${res.status}`);
      if (attempt >= 4) throw new Error(`research:wikidata: ${label} failed after ${attempt} attempts: HTTP ${res.status}`);
    } catch (e) {
      if (attempt >= 4 || (e instanceof Error && e.message.startsWith('research:wikidata:'))) throw e;
    }
    await new Promise((r) => setTimeout(r, 5000 * attempt));
  }
}

async function main(): Promise<void> {
  const qids = new Set<string>();
  for (const f of readdirSync(POLITY_DIR).filter((n) => n.endsWith('.json')).sort()) {
    const p = JSON.parse(readFileSync(join(POLITY_DIR, f), 'utf8')) as { id: string; wikidata?: string };
    if (p.wikidata) qids.add(p.wikidata);
    for (const q of RESEARCH_EXTRA_QIDS[p.id] ?? []) qids.add(q);
  }
  const all = [...qids].sort();
  const batches: string[][] = [];
  for (let i = 0; i < all.length; i += 15) batches.push(all.slice(i, i + 15));

  const bindings: unknown[] = [];
  for (const [i, batch] of batches.entries()) {
    const json = await queryWithRetry(buildQuery(batch), `batch ${i + 1}/${batches.length}`);
    bindings.push(...json.results.bindings);
    bindings.sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
    console.log(`research:wikidata: batch ${i + 1}/${batches.length}: ${json.results.bindings.length} rows`);
  }
  mkdirSync(dirname(CACHE_FILE), { recursive: true });
  const cache = {
    endpoint: ENDPOINT,
    license: 'CC0 (Wikidata structured data)',
    fetchedOn: new Date().toISOString().slice(0, 10),
    items: all,
    queryTemplate: buildQuery(['QID']),
    head: { vars: ['polity', 'role', 'item', 'itemLabel', 'start', 'end', 'ref', 'coord'] },
    results: { bindings },
  };
  writeFileSync(CACHE_FILE, `${JSON.stringify(cache, null, 1)}\n`);
  const parsed = parseWikidataResults(cache, DAY);
  console.log(`research:wikidata: ${bindings.length} rows for ${all.length} items; ${Object.keys(parsed).length} items have candidates on ${DAY}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) void main();
