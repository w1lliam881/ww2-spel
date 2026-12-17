/** Pure steps of fetch-ohm between the network calls: date selection, timestamp check, provenance record. */
import { isReadableDate, isValidOn } from './dates';
import type { OverpassElement } from './overpass';
import { SIMPLIFY_COMMAND } from './simplify';
import type { AssemblyFailure, AssemblyWarning } from './assemble';
import type { Attribution, LicenseExclusion, UnverifiedLicense } from './license';
import type { GzFileDigest } from '../provenance';

/** A 1–3 digit year (e.g. `-771`, `909`) padded to the 4 digits ISO 8601 requires; null if not that form. */
function padShortYear(value: string): string | null {
  const m = /^(-?)(\d{1,3})((?:-\d{2}){0,2})$/.exec(value.trim());
  return m ? `${m[1]}${m[2]!.padStart(4, '0')}${m[3]}` : null;
}

export type DateEntry = { id: number; name: string; start_date: string | null; end_date: string | null };
export type UnparseableDateEntry = DateEntry & { couldBeValid: boolean };

/**
 * Relations valid on `isoDay` (sorted by id), the ambiguous ones among them, and every relation with a
 * date that cannot be read. `couldBeValid` marks those that might be valid on the day: a 1–3 digit
 * year is read leniently (padded to 4 digits), and any other unreadable date is given the benefit of
 * the doubt. The fetch warns loudly about these.
 */
export function selectValidRelations(
  elements: OverpassElement[],
  isoDay: string,
): { valid: OverpassElement[]; ambiguousDates: DateEntry[]; unparseableDates: UnparseableDateEntry[] } {
  const relations = elements.filter((e) => e.type === 'relation').sort((a, b) => a.id - b.id);
  const valid: OverpassElement[] = [];
  const ambiguousDates: DateEntry[] = [];
  const unparseableDates: UnparseableDateEntry[] = [];
  for (const rel of relations) {
    const tags = rel.tags ?? {};
    const entry: DateEntry = { id: rel.id, name: tags['name'] ?? '', start_date: tags['start_date'] ?? null, end_date: tags['end_date'] ?? null };
    const badStart = entry.start_date !== null && !isReadableDate(entry.start_date);
    const badEnd = entry.end_date !== null && !isReadableDate(entry.end_date);
    if (badStart || badEnd) {
      // Read short years leniently; otherwise replace an unreadable start with the earliest possible
      // one and drop an unreadable end. The relation itself stays excluded either way.
      const relaxed: Record<string, string> = { ...tags };
      if (badStart) relaxed['start_date'] = padShortYear(entry.start_date!) ?? '-9999';
      if (badEnd) {
        const padded = padShortYear(entry.end_date!);
        if (padded) relaxed['end_date'] = padded;
        else delete relaxed['end_date'];
      }
      unparseableDates.push({ ...entry, couldBeValid: isValidOn(relaxed, isoDay).valid });
    }
    const check = isValidOn(tags, isoDay);
    if (!check.valid) continue;
    valid.push(rel);
    if (check.ambiguous) ambiguousDates.push(entry);
  }
  return { valid, ambiguousDates, unparseableDates };
}

/** The one `osm3s.timestamp_osm_base` of all responses. Throws if any is missing or they differ. */
export function singleTimestamp(timestamps: (string | undefined)[]): string {
  if (timestamps.length === 0 || timestamps.some((t) => t === undefined || t === '')) {
    throw new Error('an Overpass response has no osm3s.timestamp_osm_base; cannot prove a consistent snapshot');
  }
  const distinct = [...new Set(timestamps)].sort();
  if (distinct.length > 1) throw new Error(`OHM data changed during the fetch (timestamps ${distinct.join(', ')}); re-run map:fetch`);
  return distinct[0]!;
}

export type OhmProvenanceInput = {
  date: string;
  fetchedAt: string;
  overpassTimestamp: string;
  queries: string[];
  relationIds: number[];
  ambiguousDates: DateEntry[];
  unparseableDates: UnparseableDateEntry[];
  licensePolicy: { path: string; sha256: string };
  licenseExclusions: LicenseExclusion[];
  attributions: Attribution[];
  unverifiedLicenses: UnverifiedLicense[];
  assemblyFailures: AssemblyFailure[];
  assemblyWarnings: AssemblyWarning[];
  simplifier: string;
  assembler: string;
  featureCount: number;
  /** Relations kept as linework because assembly failed (the snapshot's `ohmFailed` object). */
  lineworkCount: number;
  files: Record<string, GzFileDigest>;
};

/** The provenance.json record, with a fixed key order and the exact simplification command. */
export function buildOhmProvenance(i: OhmProvenanceInput): Record<string, unknown> {
  return {
    source: 'OpenHistoricalMap (CC0 unless a license=* tag says otherwise; see licensePolicy)',
    date: i.date,
    fetchedAt: i.fetchedAt,
    overpassTimestamp: i.overpassTimestamp,
    queries: i.queries,
    relationIds: i.relationIds,
    ambiguousDates: i.ambiguousDates,
    unparseableDates: i.unparseableDates,
    licensePolicy: i.licensePolicy,
    licenseExclusions: i.licenseExclusions,
    attributions: i.attributions,
    unverifiedLicenses: i.unverifiedLicenses,
    assemblyFailures: i.assemblyFailures,
    assemblyWarnings: i.assemblyWarnings,
    simplification: SIMPLIFY_COMMAND,
    simplifier: i.simplifier,
    assembler: i.assembler,
    featureCount: i.featureCount,
    lineworkCount: i.lineworkCount,
    files: i.files,
  };
}
