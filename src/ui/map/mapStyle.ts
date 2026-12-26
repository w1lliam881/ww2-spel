import type { PolityData, PolityId } from '../../content/schema';
import type { GameState, RegionState } from '../../engine/core/types';
import { topOverlord } from '../../engine/queries';

/** Fill of undefined zones and of territory without an owner. */
export const NO_OWNER_FILL = '#c8c4b8';
export const HATCH_ID = 'hatch-disputed';
export const DISPUTED_FILL = `url(#${HATCH_ID})`;
/** How far a dependency's colour moves from its top overlord's colour toward white. */
export const DEPENDENCY_TINT = 0.45;

/** Mixes a #rrggbb colour `amount` (0–1) of the way toward white, rounding each channel. */
export function mixTowardWhite(hex: string, amount: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number): string => {
    const c = (n >> shift) & 0xff;
    return Math.round(c + (255 - c) * amount)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(16)}${channel(8)}${channel(0)}`;
}

/**
 * The map fill of a region:
 * - disputed zone → hatch pattern; undefined zone or no owner → neutral grey;
 * - playable owner → its own colour;
 * - non-playable owner → its top overlord's colour, mixed 45% toward white.
 */
export function fillFor(region: RegionState, s: GameState, polities: Record<PolityId, PolityData>): string {
  if (region.kind === 'disputed_zone') return DISPUTED_FILL;
  if (region.kind === 'undefined_zone' || region.owner === null) return NO_OWNER_FILL;
  const owner = s.polities[region.owner];
  const own = Object.hasOwn(polities, region.owner) ? polities[region.owner] : undefined;
  if (!owner || !own) return NO_OWNER_FILL;
  if (owner.playable) return own.color;
  const top = topOverlord(s, region.owner);
  const topData = Object.hasOwn(polities, top) ? polities[top] : undefined;
  return mixTowardWhite(topData?.color ?? own.color, DEPENDENCY_TINT);
}
