/**
 * Counter-based random numbers: each draw is a pure function of (seed, systemId, tick, entityId, k),
 * so there is no generator state to save and systems cannot disturb each other's sequences.
 * Changing any constant or mixing step here breaks replay of existing games.
 */

/** FNV-1a 32 over UTF-16 code units (ids are ASCII). */
function fnv1a32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** murmur3 32-bit finaliser: a bijective avalanche over uint32. */
function fmix32(value: number): number {
  let h = value >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function requireSafeInteger(name: string, value: number): void {
  if (!Number.isSafeInteger(value)) throw new Error(`${name} must be a safe integer: ${value}`);
}

/** Uniform in [0, 1). `seed`, `tick` and `k` must be safe integers; they are mixed as 32-bit integers. */
export function rand(seed: number, systemId: string, tick: number, entityId: string, k: number): number {
  requireSafeInteger('seed', seed);
  requireSafeInteger('tick', tick);
  requireSafeInteger('k', k);
  let h = 0;
  for (const part of [seed, fnv1a32(systemId), tick, fnv1a32(entityId), k]) {
    // The golden-ratio offset keeps all-zero input away from fmix32's fixed point at 0.
    h = fmix32((h ^ part) + 0x9e3779b9);
  }
  return h / 2 ** 32;
}

/** Uniform integer in [min, max], both inclusive; throws unless both are integers with min <= max. */
export function randInt(
  seed: number,
  systemId: string,
  tick: number,
  entityId: string,
  k: number,
  min: number,
  max: number,
): number {
  if (!Number.isInteger(min) || !Number.isInteger(max)) throw new Error(`randInt bounds must be integers: ${min}, ${max}`);
  if (min > max) throw new Error(`randInt min exceeds max: ${min} > ${max}`);
  return min + Math.floor(rand(seed, systemId, tick, entityId, k) * (max - min + 1));
}
