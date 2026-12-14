import type { GameState } from './core/types';

const has = (s: GameState, id: string): boolean => Object.hasOwn(s.polities, id);

/** Regions whose `owner` is `polity` (not the controller), sorted. Unknown polity yields []. */
export function regionsOwnedBy(s: GameState, polity: string): string[] {
  return s.regionIds.filter((id) => s.regions[id]?.owner === polity);
}

/** Follows overlords[0] until a polity with none. Throws on unknown ids and cycles. */
export function topOverlord(s: GameState, polity: string): string {
  const seen = new Set<string>();
  let current = polity;
  for (;;) {
    const p = has(s, current) ? s.polities[current] : undefined;
    if (!p) throw new Error(`unknown polity: ${current}`);
    if (seen.has(current)) throw new Error(`overlord cycle at ${current}`);
    seen.add(current);
    const next = p.overlords[0];
    if (next === undefined) return current;
    current = next;
  }
}

/** Polities that list `polity` among their overlords (direct only), sorted. */
export function dependenciesOf(s: GameState, polity: string): string[] {
  return s.polityIds.filter((id) => s.polities[id]?.overlords.includes(polity) === true);
}
