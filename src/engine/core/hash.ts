import { compareIds } from './ids';

/**
 * JSON with object keys in code-unit order, so equal data always gives the same text. Throws on
 * anything JSON would silently drop or distort (undefined, NaN, Infinity, functions, Map, Set, ...).
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  // Array.from visits holes as undefined, so sparse arrays are rejected too.
  if (Array.isArray(value)) return `[${Array.from(value, canonicalJson).join(',')}]`;
  if (typeof value === 'object') {
    const proto: unknown = Object.getPrototypeOf(value);
    // Plain objects only; comparing by depth also accepts objects from another JS realm.
    if (proto === null || Object.getPrototypeOf(proto) === null) {
      const record = value as Record<string, unknown>;
      const members = Object.keys(record)
        .sort(compareIds)
        .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`);
      return `{${members.join(',')}}`;
    }
  }
  throw new Error(`value cannot be written as canonical JSON: ${String(value)}`);
}

const FNV64_OFFSET = 0xcbf29ce484222325n;
const FNV64_PRIME = 0x100000001b3n;

/** FNV-1a 64 of the UTF-8 bytes of `canonicalJson(value)`, as 16 lowercase hex characters. */
export function stateHash(value: unknown): string {
  let h = FNV64_OFFSET;
  for (const byte of new TextEncoder().encode(canonicalJson(value))) {
    h = BigInt.asUintN(64, (h ^ BigInt(byte)) * FNV64_PRIME);
  }
  return h.toString(16).padStart(16, '0');
}
