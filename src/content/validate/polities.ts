import type { Fact, LegalStatus, PolityData, PolityId, ScenarioBundle } from '../schema';
import { POLITY_ID_PATTERN, QID_PATTERN } from '../schema';
import { checkFact, checkText } from './facts';
import { blank, hasKey, type Issues } from './issues';

const NEEDS_OVERLORD = new Set<LegalStatus>(['colony', 'protectorate', 'mandate', 'condominium', 'leased_territory', 'integral_part']);
const NO_OVERLORD = new Set<LegalStatus>(['sovereign_state', 'partially_recognised_state', 'unrecognised_state', 'protected_state']);

export function checkPolities(out: Issues, b: ScenarioBundle): void {
  for (const [key, p] of Object.entries(b.polities)) {
    const base = `polities.${key}`;
    if (p.id !== key) out.error(`${base}.id`, `polity key "${key}" differs from its id "${p.id}"`);
    if (!POLITY_ID_PATTERN.test(key)) out.error(`${base}.id`, `polity id "${key}" must match ${POLITY_ID_PATTERN}`);
    checkPolity(out, b, key, p);
  }
  checkOverlordCycles(out, b);
}

function checkPolity(out: Issues, b: ScenarioBundle, key: PolityId, p: PolityData): void {
  const base = `polities.${key}`;
  const facts: [string, Fact<unknown>][] = [
    ['officialName', p.officialName],
    ['legalStatus', p.legalStatus],
    ['deFactoStatus', p.deFactoStatus],
    ['recognition', p.recognition],
    ['capital', p.capital],
    ['headOfState', p.headOfState],
    ['headOfGovernment', p.headOfGovernment],
    ['governmentDescription', p.governmentDescription],
    ['regimeCategory', p.regimeCategory],
    ['population', p.population],
    ['populationGrowth', p.populationGrowth],
    ['gdpPerCapita', p.gdpPerCapita],
  ];
  for (const [name, fact] of facts) checkFact(out, `${base}.${name}`, fact, b.sources, name === 'regimeCategory');

  checkText(out, `${base}.name`, p.name);
  checkText(out, `${base}.officialName.value`, p.officialName.value);
  checkText(out, `${base}.recognition.value`, p.recognition.value);
  checkText(out, `${base}.governmentDescription.value`, p.governmentDescription.value);
  checkText(out, `${base}.capital.value.name`, p.capital.value?.name);
  checkText(out, `${base}.headOfState.value.title`, p.headOfState.value?.title);
  checkText(out, `${base}.headOfGovernment.value.title`, p.headOfGovernment.value?.title);

  for (const role of ['headOfState', 'headOfGovernment'] as const) {
    const person = p[role].value;
    if (person && (typeof person.name !== 'string' || blank(person.name))) out.error(`${base}.${role}.value.name`, 'person name must be non-blank');
  }

  if (p.regimeCategory.confidence !== 'gameplay' && p.regimeCategory.confidence !== 'unknown') {
    out.error(`${base}.regimeCategory`, "regimeCategory is a gameplay classification: confidence must be 'gameplay' or 'unknown'");
  }
  if (p.legalStatus.value === null) out.error(`${base}.legalStatus`, 'legalStatus must be known (it may not be unknown or null)');
  if (blank(p.playability.rationale)) out.error(`${base}.playability.rationale`, 'playability.rationale must be non-empty');
  if (!/^#[0-9a-fA-F]{6}$/.test(p.color)) out.error(`${base}.color`, 'color must be #rrggbb');
  if (p.wikidata !== undefined && !QID_PATTERN.test(p.wikidata)) out.error(`${base}.wikidata`, 'wikidata must be a QID such as Q183');

  const cap = p.capital.value;
  if (cap && !(Math.abs(cap.lon) <= 180 && Math.abs(cap.lat) <= 90)) out.error(`${base}.capital`, 'capital lon/lat out of range');
  const pop = p.population.value;
  if (pop !== null && !(Number.isFinite(pop) && pop >= 0)) out.error(`${base}.population`, 'population must be a non-negative number');

  p.relationships.forEach((rel, i) => {
    const path = `${base}.relationships.${i}`;
    checkFact(out, path, rel.fact, b.sources);
    if (rel.fact.value !== true) out.error(path, 'relationship fact value must be true');
    if (rel.fact.confidence !== 'verified' && rel.fact.confidence !== 'estimated') {
      out.error(path, "relationship fact confidence must be 'verified' or 'estimated'");
    }
    if (rel.with === key) out.error(path, 'a polity cannot have a relationship to itself');
    else if (!hasKey(b.polities, rel.with)) out.error(path, `relationship target "${rel.with}" does not exist`);
  });

  checkStatusRules(out, base, p);
}

function checkStatusRules(out: Issues, base: string, p: PolityData): void {
  const status = p.legalStatus.value;
  if (status === null) return;
  const has = (...types: string[]) => p.relationships.some((r) => types.includes(r.type));
  const path = `${base}.legalStatus`;
  if (NEEDS_OVERLORD.has(status) && !has('overlord')) out.error(path, `${status} needs at least one 'overlord' relationship`);
  if (NO_OVERLORD.has(status) && has('overlord')) out.error(path, `${status} must not have an 'overlord' relationship`);
  if (status === 'protected_state' && !has('external_relations_guided_by', 'external_relations_conducted_by')) {
    out.error(path, "protected_state needs an 'external_relations_guided_by' or 'external_relations_conducted_by' relationship");
  }
  if (status === 'autonomous_regime' && !has('nominal_authority_of')) {
    out.error(path, "autonomous_regime needs a 'nominal_authority_of' relationship");
  }
}

/** Flags every overlord edge whose target can reach back to its source. Self-edges are reported elsewhere. */
function checkOverlordCycles(out: Issues, b: ScenarioBundle): void {
  const edges = new Map<PolityId, PolityId[]>();
  for (const [key, p] of Object.entries(b.polities)) {
    edges.set(key, p.relationships.filter((r) => r.type === 'overlord' && r.with !== key && hasKey(b.polities, r.with)).map((r) => r.with));
  }
  const reaches = (from: PolityId, goal: PolityId): boolean => {
    const seen = new Set<PolityId>();
    const stack = [from];
    while (stack.length > 0) {
      const cur = stack.pop() as PolityId;
      if (cur === goal) return true;
      if (seen.has(cur)) continue;
      seen.add(cur);
      stack.push(...(edges.get(cur) ?? []));
    }
    return false;
  };
  for (const [key, p] of Object.entries(b.polities)) {
    p.relationships.forEach((rel, i) => {
      if (rel.type === 'overlord' && rel.with !== key && hasKey(b.polities, rel.with) && reaches(rel.with, key)) {
        out.error(`polities.${key}.relationships.${i}`, `overlord relationships form a cycle through "${rel.with}"`);
      }
    });
  }
}
