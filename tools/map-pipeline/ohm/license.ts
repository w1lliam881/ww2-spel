/**
 * License policy for OpenHistoricalMap elements.
 *
 * OHM data is CC0 "except where otherwise noted … as noted in license=* tags on individual elements"
 * (https://www.openhistoricalmap.org/copyright). A missing `license` tag therefore means CC0. Any
 * other value is decided by the rules in `license-policy.json` (see its `description`): the value
 * is normalised, matched in rule order (first match wins), and yields a license decision with its
 * attribution and recorded evidence. A value no rule matches is not accepted, and the relations that
 * use it are excluded (fail closed). Rules with `verified: false` are accepted but listed, and they
 * block a release.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export type LicenseViolation = { type: 'relation' | 'way'; id: number; license: string };

export type LicenseEvidence = { url: string; checkedOn: string; quote: string | null; note?: string };
export type LicenseDecision = {
  licenseId: string;
  /** null: not established (unverified). */
  commercialUse: boolean | null;
  /** null: no attribution required. */
  attributionText: string | null;
  displayOnMap: boolean;
  verified: boolean;
  evidence: LicenseEvidence;
};
export type LicenseMatch = { license: string[]; sourceContains?: string; attributionContains?: string; noSource?: boolean };
export type LicenseRule = { id: string; match: LicenseMatch; decision: LicenseDecision };
export type LicensePolicy = { rules: LicenseRule[] };

export const LICENSE_POLICY_PATH = join(import.meta.dirname, 'license-policy.json');

/** Trims, lower-cases and collapses runs of whitespace, hyphens and underscores into one space. */
export function normaliseLicense(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const optString = (v: unknown): boolean => v === undefined || typeof v === 'string';

/** Validates a parsed policy file. Throws with the offending rule on any problem. */
export function parseLicensePolicy(json: unknown): LicensePolicy {
  if (!isObj(json) || !Array.isArray(json['rules'])) throw new Error('license policy: expected { rules: [...] }');
  const ids = new Set<string>();
  const rules = json['rules'].map((r: unknown, i: number): LicenseRule => {
    const where = `license policy rule ${i}`;
    if (!isObj(r) || typeof r['id'] !== 'string' || !isObj(r['match']) || !isObj(r['decision'])) throw new Error(`${where}: expected { id, match, decision }`);
    const { id, match, decision } = r as { id: string; match: Record<string, unknown>; decision: Record<string, unknown> };
    if (ids.has(id)) throw new Error(`${where}: duplicate id "${id}"`);
    ids.add(id);
    const license = match['license'];
    if (!Array.isArray(license) || license.length === 0 || !license.every((v) => typeof v === 'string')) throw new Error(`${where} (${id}): match.license must be a non-empty string array`);
    for (const v of license as string[]) if (normaliseLicense(v) !== v) throw new Error(`${where} (${id}): license value "${v}" is not normalised`);
    if (!optString(match['sourceContains']) || !optString(match['attributionContains']) || !(match['noSource'] === undefined || typeof match['noSource'] === 'boolean')) {
      throw new Error(`${where} (${id}): bad sourceContains / attributionContains / noSource`);
    }
    const ev = decision['evidence'];
    const ok =
      typeof decision['licenseId'] === 'string' &&
      (decision['commercialUse'] === null || typeof decision['commercialUse'] === 'boolean') &&
      (decision['attributionText'] === null || typeof decision['attributionText'] === 'string') &&
      typeof decision['displayOnMap'] === 'boolean' &&
      typeof decision['verified'] === 'boolean' &&
      isObj(ev) &&
      typeof ev['url'] === 'string' &&
      typeof ev['checkedOn'] === 'string' &&
      (ev['quote'] === null || typeof ev['quote'] === 'string') &&
      optString(ev['note']);
    if (!ok) throw new Error(`${where} (${id}): bad decision`);
    if (decision['verified'] === true && !(isObj(ev) && typeof ev['quote'] === 'string' && ev['quote'].length > 0)) {
      throw new Error(`${where} (${id}): a verified rule needs an evidence quote`);
    }
    return { id, match: match as LicenseMatch, decision: decision as LicenseDecision };
  });
  return { rules };
}

export const LICENSE_POLICY: LicensePolicy = parseLicensePolicy(JSON.parse(readFileSync(LICENSE_POLICY_PATH, 'utf8')));

const has = (tags: Record<string, string>, k: string): boolean => (tags[k] ?? '').trim() !== '';

/** The first rule matching an element's `license` tag (with its source/attribution tags), or null. */
export function matchLicenseRule(tags: Record<string, string>, policy: LicensePolicy = LICENSE_POLICY): LicenseRule | null {
  const value = tags['license'];
  if (value === undefined) return null;
  const norm = normaliseLicense(value);
  const source = `${tags['source'] ?? ''} ${tags['source:url'] ?? ''}`.toLowerCase();
  const attribution = (tags['attribution'] ?? '').toLowerCase();
  for (const rule of policy.rules) {
    const m = rule.match;
    if (!m.license.includes(norm)) continue;
    if (m.sourceContains !== undefined && !source.includes(m.sourceContains.toLowerCase())) continue;
    if (m.attributionContains !== undefined && !attribution.includes(m.attributionContains.toLowerCase())) continue;
    if (m.noSource && (has(tags, 'source') || has(tags, 'source:url') || has(tags, 'attribution'))) continue;
    return rule;
  }
  return null;
}

/** Relations and ways whose `license` tag no policy rule accepts (a missing tag is CC0 and accepted). */
export function checkLicenseTags(
  elements: { type: string; id: number; tags?: Record<string, string> }[],
  policy: LicensePolicy = LICENSE_POLICY,
): LicenseViolation[] {
  const violations: LicenseViolation[] = [];
  for (const el of elements) {
    if (el.type !== 'relation' && el.type !== 'way') continue;
    const license = el.tags?.['license'];
    if (license === undefined) continue;
    if (!matchLicenseRule(el.tags ?? {}, policy)) violations.push({ type: el.type, id: el.id, license });
  }
  return violations;
}

export type LicenseExclusion = { relationId: number; name: string; element: { type: 'relation' | 'way'; id: number }; license: string };
export type Attribution = {
  ruleId: string;
  licenseId: string;
  attributionText: string;
  commercialUse: boolean | null;
  verified: boolean;
  displayOnMap: boolean;
  /** Distinct member ways of included relations that this attribution covers. */
  ways: number;
  relations: string[];
};
export type UnverifiedLicense = { ruleId: string; licenseId: string; values: string[]; ways: number; relations: string[]; evidence: LicenseEvidence };
export type LicensePlan = { included: number[]; exclusions: LicenseExclusion[]; attributions: Attribution[]; unverifiedLicenses: UnverifiedLicense[] };

type PlanRelation = { id: number; tags?: Record<string, string>; members?: { type: string; ref: number }[] };
type PlanElement = { type: string; id: number; tags?: Record<string, string> };

const byString = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Decides, per relation, whether its license tags and those of all its member ways are accepted.
 * A relation is included only when every one of them is; each unaccepted element is listed as an
 * exclusion. Throws when a member way has no element in `wayTags` (an incomplete way-tags response
 * must not pass as "no license tag"). Attributions and unverified licenses cover included relations.
 */
export function planLicenses(input: { relations: PlanRelation[]; wayTags: PlanElement[]; policy?: LicensePolicy }): LicensePlan {
  const policy = input.policy ?? LICENSE_POLICY;
  const wayTags = new Map<number, Record<string, string>>();
  for (const w of input.wayTags) if (w.type === 'way') wayTags.set(w.id, w.tags ?? {});
  const relations = [...input.relations].sort((a, b) => a.id - b.id);

  const missing = new Set<number>();
  for (const r of relations) for (const m of r.members ?? []) if (m.type === 'way' && !wayTags.has(m.ref)) missing.add(m.ref);
  if (missing.size > 0) {
    const ids = [...missing].sort((a, b) => a - b);
    throw new Error(`license check: ${ids.length} member way(s) missing from the way-tags response: ${ids.join(', ')}`);
  }

  const included: number[] = [];
  const exclusions: LicenseExclusion[] = [];
  // Per accepted rule: ways covered, relations covered, raw values seen.
  const used = new Map<string, { rule: LicenseRule; ways: Set<number>; relations: Set<string>; values: Set<string> }>();
  for (const r of relations) {
    const name = r.tags?.['name'] ?? '';
    const elements: { type: 'relation' | 'way'; id: number; tags: Record<string, string> }[] = [{ type: 'relation', id: r.id, tags: r.tags ?? {} }];
    const wayIds = [...new Set((r.members ?? []).filter((m) => m.type === 'way').map((m) => m.ref))].sort((a, b) => a - b);
    for (const id of wayIds) elements.push({ type: 'way', id, tags: wayTags.get(id)! });
    const accepted: { rule: LicenseRule; type: string; id: number; value: string }[] = [];
    const rejected: LicenseExclusion[] = [];
    for (const el of elements) {
      const value = el.tags['license'];
      if (value === undefined) continue;
      const rule = matchLicenseRule(el.tags, policy);
      if (rule) accepted.push({ rule, type: el.type, id: el.id, value });
      else rejected.push({ relationId: r.id, name, element: { type: el.type, id: el.id }, license: value });
    }
    if (rejected.length > 0) {
      exclusions.push(...rejected);
      continue;
    }
    included.push(r.id);
    for (const a of accepted) {
      const u = used.get(a.rule.id) ?? { rule: a.rule, ways: new Set<number>(), relations: new Set<string>(), values: new Set<string>() };
      used.set(a.rule.id, u);
      if (a.type === 'way') u.ways.add(a.id);
      u.relations.add(name);
      u.values.add(a.value);
    }
  }

  const attributionsByKey = new Map<string, Attribution>();
  const wayKeys = new Map<string, Set<number>>();
  const relKeys = new Map<string, Set<string>>();
  for (const u of [...used.values()].sort((a, b) => byString(a.rule.id, b.rule.id))) {
    const d = u.rule.decision;
    if (d.attributionText === null) continue;
    const key = JSON.stringify([d.attributionText, d.licenseId, d.verified, d.displayOnMap, d.commercialUse]);
    if (!attributionsByKey.has(key)) {
      attributionsByKey.set(key, { ruleId: u.rule.id, licenseId: d.licenseId, attributionText: d.attributionText, commercialUse: d.commercialUse, verified: d.verified, displayOnMap: d.displayOnMap, ways: 0, relations: [] });
      wayKeys.set(key, new Set());
      relKeys.set(key, new Set());
    }
    for (const w of u.ways) wayKeys.get(key)!.add(w);
    for (const n of u.relations) relKeys.get(key)!.add(n);
  }
  const attributions = [...attributionsByKey.entries()]
    .map(([key, a]) => ({ ...a, ways: wayKeys.get(key)!.size, relations: [...relKeys.get(key)!].sort(byString) }))
    .sort((a, b) => byString(a.attributionText, b.attributionText) || byString(a.ruleId, b.ruleId));

  const unverifiedLicenses = [...used.values()]
    .filter((u) => !u.rule.decision.verified)
    .sort((a, b) => byString(a.rule.id, b.rule.id))
    .map((u) => ({
      ruleId: u.rule.id,
      licenseId: u.rule.decision.licenseId,
      values: [...u.values].sort(byString),
      ways: u.ways.size,
      relations: [...u.relations].sort(byString),
      evidence: u.rule.decision.evidence,
    }));

  exclusions.sort((a, b) => a.relationId - b.relationId || byString(a.element.type, b.element.type) || a.element.id - b.element.id);
  return { included, exclusions, attributions, unverifiedLicenses };
}
