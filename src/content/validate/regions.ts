import type { PolityId, ScenarioBundle } from '../schema';
import { REGION_ID_PATTERN } from '../schema';
import { checkText } from './facts';
import { hasKey, type Issues } from './issues';

export function checkRegions(out: Issues, b: ScenarioBundle): void {
  const owners = new Set<PolityId>();
  for (const [key, r] of Object.entries(b.regions)) {
    const base = `regions.${key}`;
    if (r.id !== key) out.error(`${base}.id`, `region key "${key}" differs from its id "${r.id}"`);
    if (!REGION_ID_PATTERN.test(key)) out.error(`${base}.id`, `region id "${key}" must match ${REGION_ID_PATTERN}`);
    checkText(out, `${base}.geoName`, r.geoName);
    for (const field of ['owner', 'controller'] as const) {
      const ref = r[field];
      if (ref !== null && !hasKey(b.polities, ref)) out.error(`${base}.${field}`, `${field} "${ref}" is not a polity`);
    }
    r.claims.forEach((c, i) => {
      if (!hasKey(b.polities, c)) out.error(`${base}.claims.${i}`, `claim by "${c}" which is not a polity`);
    });
    for (const id of new Set(r.sources)) {
      if (!hasKey(b.sources, id)) out.error(`${base}.sources`, `unknown source "${id}"`);
    }
    if (r.owner !== null) owners.add(r.owner);
  }

  const polityIds = Object.keys(b.polities);
  if (Object.keys(b.regions).length === 0) {
    if (polityIds.length > 0) out.warn('regions', 'no regions defined yet; cannot check that every polity owns a region');
    return;
  }
  for (const id of polityIds) {
    if (!owners.has(id)) out.error(`polities.${id}`, 'polity owns no region');
  }
}
