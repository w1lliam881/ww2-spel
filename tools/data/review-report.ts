/**
 * Writes the Stage 1 data review report (docs/reports/stage1-data-review.md) for the owner:
 * fact counts per confidence level, a per-polity fact table, every map zone, every flagged
 * (non-`assign`) curation rule and the unresolved items. Run with `npm run report:data`.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CONFIDENCES, type Confidence, type Fact, type PolityData, type ScenarioBundle } from '../../src/content/schema';
import { independentSourceCount } from '../../src/content/validate/facts';
import { REPORT_FILE } from '../map-pipeline/build/files';
import type { ValidationReport } from '../map-pipeline/build/buildMap';
import { DATA_DIR, loadDataBundle } from './validate-data';

const ROOT = resolve(import.meta.dirname, '../..');
export const REPORT_OUT = join(ROOT, 'docs', 'reports', 'stage1-data-review.md');
const MAP_DIR = join(DATA_DIR, 'scenarios', '1936-01-01', 'map');
const RULES_FILE = join(ROOT, 'tools', 'map-pipeline', 'rules', '1936-01-01.json');

/** The polity fields that hold a Fact, in report order. */
export const FACT_FIELDS = [
  'officialName',
  'legalStatus',
  'deFactoStatus',
  'recognition',
  'capital',
  'headOfState',
  'headOfGovernment',
  'governmentDescription',
  'regimeCategory',
  'population',
  'populationGrowth',
  'gdpPerCapita',
] as const satisfies readonly (keyof PolityData)[];
export type FactField = (typeof FACT_FIELDS)[number];

export type FactRow = { polity: string; field: string; fact: Fact<unknown> };

export type BundleReview = {
  /** Facts per confidence level, over every polity fact and relationship fact. */
  counts: Record<Confidence, number>;
  /** Counts per field (relationships under 'relationships'). */
  byField: Record<string, Record<Confidence, number>>;
  rows: FactRow[];
  /** `polity.field` paths marked verified without two independent sources. */
  weakVerified: string[];
  /** Unknown facts on playable polities. */
  unknownPlayable: FactRow[];
};

const zero = (): Record<Confidence, number> => Object.fromEntries(CONFIDENCES.map((c) => [c, 0])) as Record<Confidence, number>;

/** Collects every polity fact of `bundle` and checks the verified ones. */
export function reviewBundle(bundle: ScenarioBundle): BundleReview {
  const counts = zero();
  const byField: Record<string, Record<Confidence, number>> = {};
  const rows: FactRow[] = [];
  const weakVerified: string[] = [];
  const unknownPlayable: FactRow[] = [];
  for (const id of Object.keys(bundle.polities).sort()) {
    const p = bundle.polities[id]!;
    const facts: [string, Fact<unknown>][] = FACT_FIELDS.map((f) => [f, p[f] as Fact<unknown>]);
    p.relationships.forEach((r) => facts.push([`relationships.${r.type}:${r.with}`, r.fact]));
    for (const [field, fact] of facts) {
      const key = field.startsWith('relationships.') ? 'relationships' : field;
      counts[fact.confidence] += 1;
      (byField[key] ??= zero())[fact.confidence] += 1;
      const row = { polity: id, field, fact };
      rows.push(row);
      if (fact.confidence === 'verified') {
        const known = [...new Set(fact.sources)].flatMap((s) => (bundle.sources[s] ? [bundle.sources[s]] : []));
        if (independentSourceCount(known) < 2) weakVerified.push(`${id}.${field}`);
      }
      if (fact.confidence === 'unknown' && p.playability.playable && !field.startsWith('relationships.')) unknownPlayable.push(row);
    }
  }
  return { counts, byField, rows, weakVerified, unknownPlayable };
}

/** A markdown table cell: no pipes or line breaks. */
export function cell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ').trim();
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** A short text for a fact value. */
export function showValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (isRecord(value)) {
    if (typeof value['en'] === 'string') return value['en'];
    if (typeof value['name'] === 'string' && isRecord(value['title'])) {
      const qid = typeof value['wikidata'] === 'string' ? `, ${value['wikidata']}` : '';
      return `${value['name']} (${String(value['title']['en'])}${qid})`;
    }
    if (isRecord(value['name']) && typeof value['lon'] === 'number' && typeof value['lat'] === 'number') {
      return `${String(value['name']['en'])} (${value['lon'].toFixed(3)}, ${value['lat'].toFixed(3)})`;
    }
    if (typeof value['amount'] === 'number') return `${value['amount']} ${String(value['unit'])}`;
  }
  return JSON.stringify(value);
}

type Rule = Record<string, unknown> & { op: string };

function ruleTarget(r: Rule): string {
  const parts: string[] = [];
  for (const k of ['polity', 'newPolity', 'id', 'from', 'minus', 'ohmRelation', 'admin1', 'admin0']) {
    const v = r[k];
    if (v !== undefined && v !== null) parts.push(`${k}=${Array.isArray(v) ? v.join(',') : String(v)}`);
  }
  return parts.join(' ');
}

const table = (head: string[], body: string[][]): string[] => [
  `| ${head.join(' | ')} |`,
  `| ${head.map(() => '---').join(' | ')} |`,
  ...body.map((r) => `| ${r.map(cell).join(' | ')} |`),
];

/** The report markdown. */
export function renderReport(bundle: ScenarioBundle, review: BundleReview, mapReport: ValidationReport, rules: Rule[]): string {
  const out: string[] = [];
  const polities = Object.values(bundle.polities);
  const playable = polities.filter((p) => p.playability.playable).length;
  out.push('# Stage 1 data review: 1 January 1936', '');
  out.push('Generated by `npm run report:data` (tools/data/review-report.ts) from data/. Do not edit by hand.', '');
  out.push(`Polities: ${polities.length} (${playable} playable). Regions: ${Object.keys(bundle.regions).length}. Sources: ${Object.keys(bundle.sources).length}.`, '');

  out.push('## 1. Facts per confidence level', '');
  out.push('Every polity fact and every relationship fact is counted.', '');
  out.push(...table(['Confidence', 'Facts'], CONFIDENCES.map((c) => [c, String(review.counts[c])])), '');
  out.push(...table(['Field', ...CONFIDENCES], Object.entries(review.byField).map(([f, c]) => [f, ...CONFIDENCES.map((k) => String(c[k]))])), '');
  out.push(`Verified facts without two independent sources: ${review.weakVerified.length === 0 ? 'none' : review.weakVerified.join(', ')}.`, '');

  out.push('## 2. Unresolved items', '');
  out.push(`### 2.1 Unknown facts on playable polities (${review.unknownPlayable.length})`, '');
  out.push(...table(['Polity', 'Field', 'Note'], review.unknownPlayable.map((r) => [r.polity, r.field, r.fact.note ?? ''])), '');
  const unresolved = mapReport.gaps.filter((g) => g.resolved === 'unresolved');
  const area = unresolved.reduce((s, g) => s + g.areaKm2, 0);
  out.push(`### 2.2 Map gaps and overlaps`, '');
  out.push(`${mapReport.gaps.length} gaps: ${mapReport.gaps.filter((g) => g.resolved === 'auto').length} resolved automatically, ${mapReport.gaps.filter((g) => g.resolved === 'rule').length} by rule, ${mapReport.unresolvedCount} unresolved (${area.toFixed(1)} km² in total). The unresolved gaps of 10 km² or more:`, '');
  const big = unresolved.filter((g) => g.areaKm2 >= 10).sort((a, b) => b.areaKm2 - a.areaKm2);
  out.push(...table(['Area (km²)', 'Near (lon, lat)'], big.map((g) => [g.areaKm2.toFixed(1), `${g.near[0].toFixed(3)}, ${g.near[1].toFixed(3)}`])), '');
  out.push(`${mapReport.overlaps.length} overlaps:`, '');
  out.push(...table(['Region A', 'Region B', 'Area (km²)'], mapReport.overlaps.map((o) => [o.a, o.b, o.areaKm2.toFixed(2)])), '');

  out.push('## 3. Map zones and approximate boundaries', '');
  const zones = Object.values(bundle.regions)
    .filter((r) => r.kind !== 'territory' || r.boundaryBasis !== 'historical')
    .sort((a, b) => a.id.localeCompare(b.id));
  out.push(
    ...table(
      ['Region', 'Kind', 'Boundary', 'Owner', 'Controller', 'Claims', 'Sources', 'Note'],
      zones.map((r) => [r.id, r.kind, r.boundaryBasis, r.owner ?? '—', r.controller ?? '—', r.claims.join(', ') || '—', r.sources.join(', '), r.note ?? '']),
    ),
    '',
  );

  const flagged = rules.map((r, i) => [i, r] as const).filter(([, r]) => r.op !== 'assign');
  out.push(`## 4. Flagged curation rules (${flagged.length} of ${rules.length})`, '');
  out.push('Every rule other than a plain `assign` of an OpenHistoricalMap relation to a polity. Index = position in tools/map-pipeline/rules/1936-01-01.json.', '');
  out.push(
    ...table(
      ['#', 'Op', 'Target', 'Sources', 'Reason or note'],
      flagged.map(([i, r]) => [String(i), r.op, ruleTarget(r), Array.isArray(r['sources']) ? r['sources'].join(', ') : '', String(r['reason'] ?? r['note'] ?? '')]),
    ),
    '',
  );

  out.push('## 5. Polity facts', '');
  out.push('Value, confidence and sources of every fact; notes give the reason for estimated and unknown values.', '');
  for (const p of [...polities].sort((a, b) => a.id.localeCompare(b.id))) {
    const status = `${p.legalStatus.value ?? 'unknown'}${p.playability.playable ? ', playable' : ''}`;
    out.push(`### ${p.id}: ${p.name.en} (${status})`, '');
    const rows = review.rows.filter((r) => r.polity === p.id);
    out.push(...table(['Field', 'Value', 'Confidence', 'Sources', 'Note'], rows.map((r) => [r.field, showValue(r.fact.value), r.fact.confidence, r.fact.sources.join(', '), r.fact.note ?? ''])), '');
  }
  return `${out.join('\n').trimEnd()}\n`;
}

function main(): void {
  const bundle = loadDataBundle();
  const mapReport = JSON.parse(readFileSync(join(MAP_DIR, REPORT_FILE), 'utf8')) as ValidationReport;
  const rules = JSON.parse(readFileSync(RULES_FILE, 'utf8')) as Rule[];
  const review = reviewBundle(bundle);
  mkdirSync(dirname(REPORT_OUT), { recursive: true });
  writeFileSync(REPORT_OUT, renderReport(bundle, review, mapReport, rules));
  console.log(`report:data: wrote ${REPORT_OUT}`);
  console.log(`report:data: ${CONFIDENCES.map((c) => `${review.counts[c]} ${c}`).join(', ')}; ${review.weakVerified.length} weak verified`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
