import type { ScenarioBundle } from '../../content/schema';

/** Sources of the map geometry that are credited on the map itself, in this order. */
export const MAP_DATA_SOURCES = ['openhistoricalmap', 'natural-earth'] as const;

export type AttributionItem = { key: string; text: string; url?: string };

/**
 * The compact map attribution line: the map data sources (by their title) followed by every
 * attribution the license policy requires to be shown with the map (`displayOnMap`).
 */
export function mapAttributionItems(bundle: ScenarioBundle): AttributionItem[] {
  const items: AttributionItem[] = [];
  for (const id of MAP_DATA_SOURCES) {
    const s = Object.hasOwn(bundle.sources, id) ? bundle.sources[id] : undefined;
    if (s) items.push({ key: `source:${id}`, text: s.title, ...(s.url ? { url: s.url } : {}) });
  }
  for (const a of bundle.attributions ?? []) {
    if (a.displayOnMap) items.push({ key: `rule:${a.ruleId}`, text: a.text });
  }
  return items;
}
