import type { PolityData } from '../../content/schema';
import { localize } from '../../i18n/localize';

/** Lower case, NFD, combining marks removed, trimmed: "Curaçao" → "curacao". */
export function normalizeForSearch(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

function haystack(p: PolityData, lang: string): string[] {
  const out = [localize(p.name, lang), p.name.en, ...p.aliases];
  if (p.officialName.value) out.push(localize(p.officialName.value, lang), p.officialName.value.en);
  return out.map(normalizeForSearch);
}

/**
 * Polities whose localized name, English name, official name or an alias contains `query`
 * (accent- and case-insensitive), sorted by localized name. An empty query returns all of them.
 */
export function searchPolities(ps: PolityData[], query: string, lang: string): PolityData[] {
  const q = normalizeForSearch(query);
  const hits = q === '' ? [...ps] : ps.filter((p) => haystack(p, lang).some((h) => h.includes(q)));
  const collator = new Intl.Collator(lang, { sensitivity: 'base' });
  return hits.sort((a, b) => collator.compare(localize(a.name, lang), localize(b.name, lang)) || a.id.localeCompare(b.id));
}
