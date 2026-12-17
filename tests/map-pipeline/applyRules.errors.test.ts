// @vitest-environment node
import type { Feature, GeoJSON } from 'geojson';
import { describe, expect, it } from 'vitest';
import { applyRules, type ApplyRulesOptions } from '../../tools/map-pipeline/curate/applyRules';
import type { Rule } from '../../tools/map-pipeline/rules/schema';
import { A, B, LAND, failedFeature, multi, ohmFeature, polygon, square } from './fixtures/curation';

const S = ['test-source'];
const assign = (ohmRelation: number, polity: string): Rule => ({ op: 'assign', ohmRelation, polity, sources: S });
const zoneFile = (id: string, file: string): Rule => ({ op: 'zone', id, kind: 'undefined_zone', geometry: { file }, owner: null, controller: null, claims: [], sources: S, note: 'n' });
const carve = (from: string, polity: string): Rule => ({ op: 'carve', from, polity, admin1: ['XX-1'], boundaryBasis: 'approximate', sources: S, note: 'n' });
const admin1 = (...gs: ReturnType<typeof polygon>[]): Feature[] => gs.map((geometry) => ({ type: 'Feature', properties: { adm1_code: 'XX-1' }, geometry }));
const loading = (g: GeoJSON): ApplyRulesOptions => ({ loadFile: () => g });
const SMALL_LAND: Feature = { type: 'Feature', properties: {}, geometry: polygon(square(-1, -1, 9, 9)) };

type Case = {
  name: string;
  features: Feature[];
  rules: Rule[];
  land?: Feature;
  lakes?: Feature[];
  admin1?: Feature[];
  options?: ApplyRulesOptions;
  error: RegExp;
};

const cases: Case[] = [
  // ---- inputs ----
  { name: 'a feature without a valid ohmRelation', features: [{ ...ohmFeature(1, A), properties: { ohmRelation: 'x' } }], rules: [], error: /applyRules: input feature 0 has no valid ohmRelation/ },
  { name: 'a non-integer ohmRelation', features: [{ ...ohmFeature(1, A), properties: { ohmRelation: 1.5 } }], rules: [], error: /input feature 0 has no valid ohmRelation/ },
  { name: 'a failed relation whose geometry is not linework', features: [{ ...failedFeature(7, []), geometry: A }], rules: [], error: /applyRules: relation 7 failed assembly but has Polygon geometry, not linework/ },
  { name: 'a relation with no polygon geometry', features: [ohmFeature(1, multi())], rules: [assign(1, 'AAA')], error: /rule 0 \(assign\): relation 1 \(Relation 1\) has no polygon geometry/ },
  {
    name: 'a relation with an edge across the antimeridian (m4)',
    features: [ohmFeature(1, polygon([[179, 0], [-179, 0], [-179, 1], [179, 1], [179, 0]]))],
    rules: [assign(1, 'AAA')],
    error: /applyRules: relation 1: the edge from \[179, 0\] to \[-179, 0\] spans more than 180° of longitude/,
  },
  { name: 'a relation with a vertex out of range (m4)', features: [ohmFeature(1, polygon([[0, 0], [1, 0], [1, 95], [0, 0]]))], rules: [assign(1, 'AAA')], error: /relation 1: \[1, 95\] is not a valid \[lon, lat\]/ },
  {
    name: 'land with an edge across the antimeridian (m4)',
    features: [ohmFeature(1, A)],
    rules: [assign(1, 'AAA')],
    land: { type: 'Feature', properties: {}, geometry: polygon([[170, 0], [-170, 0], [-170, 10], [170, 10], [170, 0]]) },
    error: /applyRules: land: the edge from \[170, 0\] to \[-170, 0\]/,
  },
  {
    name: 'a lake with an edge across the antimeridian (m4)',
    features: [ohmFeature(1, A)],
    rules: [assign(1, 'AAA')],
    lakes: [{ type: 'Feature', properties: {}, geometry: polygon([[170, 0], [-170, 0], [-170, 10], [170, 10], [170, 0]]) }],
    error: /applyRules: lake 0: the edge from \[170, 0\]/,
  },
  // ---- closeRings ----
  {
    name: 'two closeRings rules for one relation',
    features: [failedFeature(7, [square(0, 0, 1, 1)])],
    rules: [assign(7, 'AAA'), { op: 'closeRings', ohmRelation: 7, maxGapKm: 1, maxSpurKm: 1, sources: S, note: 'n' }, { op: 'closeRings', ohmRelation: 7, maxGapKm: 1, maxSpurKm: 1, sources: S, note: 'n' }],
    error: /rule 2 \(closeRings\): relation 7 has more than one closeRings rule/,
  },
  // ---- splitParts ----
  { name: 'splitParts naming a polity with no geometry', features: [ohmFeature(1, A)], rules: [assign(1, 'AAA'), { op: 'splitParts', polity: 'ZZZ', bbox: [0, 0, 1, 1], newPolity: 'DDD', sources: S }], error: /rule 1 \(splitParts\): ZZZ has no geometry/ },
  { name: 'splitParts with no part in the bbox', features: [ohmFeature(1, A)], rules: [assign(1, 'AAA'), { op: 'splitParts', polity: 'AAA', bbox: [5, 5, 6, 6], newPolity: 'DDD', sources: S }], error: /rule 1 \(splitParts\): no part of AAA has its centroid inside bbox \[5,5,6,6\]/ },
  { name: 'splitParts moving every part', features: [ohmFeature(1, A)], rules: [assign(1, 'AAA'), { op: 'splitParts', polity: 'AAA', bbox: [0, 0, 2, 2], newPolity: 'DDD', sources: S }], error: /rule 1 \(splitParts\): splitParts would leave R_AAA with no territory/ },
  // ---- carve ----
  { name: 'an admin-1 code that matches two features', features: [ohmFeature(1, A)], rules: [assign(1, 'AAA'), carve('AAA', 'DDD')], admin1: admin1(A, A), error: /rule 1 \(carve\): admin-1 XX-1 matches 2 features/ },
  { name: 'a carve area that misses the region', features: [ohmFeature(1, A)], rules: [assign(1, 'AAA'), carve('AAA', 'DDD')], admin1: admin1(polygon(square(5, 5, 6, 6))), error: /rule 1 \(carve\): the carve area does not intersect AAA/ },
  {
    name: 'an admin-1 feature with an edge across the antimeridian (m4)',
    features: [ohmFeature(1, A)],
    rules: [assign(1, 'AAA'), carve('AAA', 'DDD')],
    admin1: admin1(polygon([[170, 0], [-170, 0], [-170, 10], [170, 10], [170, 0]])),
    error: /rule 1 \(carve\): admin-1 XX-1: the edge from \[170, 0\] to \[-170, 0\]/,
  },
  // ---- zone ----
  {
    name: 'a zone id that already exists',
    features: [ohmFeature(1, A)],
    rules: [assign(1, 'AAA'), zoneFile('R_AAA', 'z.geojson')],
    options: loading(polygon(square(0, 0, 1, 1))),
    error: /rule 1 \(zone\): region R_AAA already exists/,
  },
  {
    name: 'zone overlapOf two polities that do not overlap',
    features: [ohmFeature(1, polygon(square(0, 0, 1, 1))), ohmFeature(2, polygon(square(2, 0, 3, 1)))],
    rules: [assign(1, 'AAA'), assign(2, 'BBB'), { op: 'zone', id: 'R_Z', kind: 'disputed_zone', geometry: { overlapOf: ['AAA', 'BBB'] }, owner: null, controller: null, claims: [], sources: S, note: 'n' }],
    error: /rule 2 \(zone\): AAA and BBB do not overlap/,
  },
  { name: 'a file with no polygons', features: [ohmFeature(1, A)], rules: [assign(1, 'AAA'), zoneFile('R_Z', 'e.geojson')], options: loading({ type: 'FeatureCollection', features: [] }), error: /rule 1 \(zone\): e\.geojson holds no polygons/ },
  { name: 'a file with non-polygon geometry', features: [ohmFeature(1, A)], rules: [assign(1, 'AAA'), zoneFile('R_Z', 'p.geojson')], options: loading({ type: 'Point', coordinates: [0, 0] }), error: /rule 1 \(zone\): p\.geojson: expected polygons, found Point/ },
  {
    name: 'a file with an edge across the antimeridian (m4)',
    features: [ohmFeature(1, A)],
    rules: [assign(1, 'AAA'), zoneFile('R_Z', 'w.geojson')],
    options: loading(polygon([[170, 0], [-170, 0], [-170, 10], [170, 10], [170, 0]])),
    error: /rule 1 \(zone\): w\.geojson: the edge from \[170, 0\] to \[-170, 0\]/,
  },
  {
    name: 'assignGap to a polity whose region id is already a zone',
    features: [ohmFeature(1, A)],
    rules: [assign(1, 'AAA'), zoneFile('R_PPP', 'z.geojson'), { op: 'assignGap', near: [5, 5], polity: 'PPP', sources: S, note: 'n' }],
    land: SMALL_LAND,
    options: loading(polygon(square(-1, -1, 0, 0))),
    error: /rule 2 \(assignGap\): R_PPP is already a zone/,
  },
  // ---- output ----
  {
    name: 'a region that vanishes when rounded to the output grid',
    features: [ohmFeature(1, A), ohmFeature(2, polygon(square(5, 5, 5 + 3e-7, 5 + 3e-7)))],
    rules: [assign(1, 'AAA'), assign(2, 'BBB')],
    error: /applyRules: region R_BBB vanished when rounded to the output precision/,
  },
];

describe('applyRules: every error path names its cause (review I-5)', () => {
  it.each(cases)('$name', async (c) => {
    await expect(applyRules(c.features, c.rules, c.land ?? LAND, c.lakes ?? [], c.admin1, c.options ?? {})).rejects.toThrow(c.error);
  });
});

describe('rules schema refinements (review I-5)', () => {
  const bad = (rule: unknown) => applyRules([ohmFeature(1, A), ohmFeature(2, B)], [assign(1, 'AAA'), rule as Rule], LAND, []);
  const table: [string, unknown, RegExp][] = [
    ['splitParts bbox with min > max', { op: 'splitParts', polity: 'AAA', bbox: [1, 0, 0, 1], newPolity: 'DDD', sources: S }, /rules\[1\]\.bbox: bbox must be \[minLon, minLat, maxLon, maxLat\] with min < max/],
    ['splitParts bbox with equal min and max', { op: 'splitParts', polity: 'AAA', bbox: [0, 1, 1, 1], newPolity: 'DDD', sources: S }, /rules\[1\]\.bbox: bbox must be/],
    ['splitParts bbox out of lon range (m4)', { op: 'splitParts', polity: 'AAA', bbox: [-200, 0, 0, 1], newPolity: 'DDD', sources: S }, /rules\[1\]\.bbox\[0\]/],
    ['splitParts bbox out of lat range (m4)', { op: 'splitParts', polity: 'AAA', bbox: [0, 0, 1, 91], newPolity: 'DDD', sources: S }, /rules\[1\]\.bbox\[3\]/],
    ['splitParts to the same polity', { op: 'splitParts', polity: 'AAA', bbox: [0, 0, 1, 1], newPolity: 'AAA', sources: S }, /rules\[1\]\.newPolity: newPolity must differ from polity/],
    ['subtract a polity from itself', { op: 'subtract', from: 'AAA', minus: ['BBB', 'AAA'], reason: 'r' }, /rules\[1\]\.minus: a polity cannot be subtracted from itself/],
    ['subtract nothing', { op: 'subtract', from: 'AAA', minus: [], reason: 'r' }, /rules\[1\]\.minus/],
    [
      'zone overlapOf the same polity twice',
      { op: 'zone', id: 'R_Z', kind: 'disputed_zone', geometry: { overlapOf: ['AAA', 'AAA'] }, owner: null, controller: null, claims: [], sources: S, note: 'n' },
      /rules\[1\]\.geometry\.overlapOf: overlapOf needs two different polities/,
    ],
    ['carve into the polity it carves from', { op: 'carve', from: 'AAA', polity: 'AAA', admin1: ['XX-1'], boundaryBasis: 'approximate', sources: S, note: 'n' }, /rules\[1\]\.polity: polity must differ from from/],
    ['carve with a boundaryBasis other than approximate', { op: 'carve', from: 'AAA', polity: 'DDD', admin1: ['XX-1'], boundaryBasis: 'historical', sources: S, note: 'n' }, /rules\[1\]\.boundaryBasis/],
    ['an unknown key', { op: 'assign', ohmRelation: 2, polity: 'BBB', sources: S, extra: 1 }, /rules\[1\]: Unrecognized key: "extra"/],
    ['an unknown op', { op: 'paint', ohmRelation: 2 }, /rules\[1\]\.op/],
    ['assignGap near a longitude out of range', { op: 'assignGap', near: [181, 0], polity: 'AAA', sources: S, note: 'n' }, /rules\[1\]\.near\[0\]/],
    ['assignGap near a latitude out of range', { op: 'assignGap', near: [0, -91], polity: 'AAA', sources: S, note: 'n' }, /rules\[1\]\.near\[1\]/],
    [
      'zone gapNear out of range',
      { op: 'zone', id: 'R_Z', kind: 'undefined_zone', geometry: { gapNear: [0, 100] }, owner: null, controller: null, claims: [], sources: S, note: 'n' },
      /rules\[1\]\.geometry\.gapNear\[1\]/,
    ],
    ['an ohmRelation that is not a positive integer', { op: 'assign', ohmRelation: 0, polity: 'BBB', sources: S }, /rules\[1\]\.ohmRelation/],
  ];
  it.each(table)('rejects %s', async (_name, rule, error) => {
    await expect(bad(rule)).rejects.toThrow(error);
  });

  it('accepts a bbox on the lon/lat limits', async () => {
    await expect(
      applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), { op: 'splitParts', polity: 'AAA', bbox: [-180, -90, 180, 90], newPolity: 'DDD', sources: S }], LAND, []),
    ).rejects.toThrow(/would leave R_AAA with no territory/); // valid rule; it moves every part
  });
});
