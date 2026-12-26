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

/**
 * UTF-8 bytes of `text`, written in plain TypeScript so the engine needs no host encoding API.
 * Like `TextEncoder`, a lone surrogate is encoded as U+FFFD.
 */
export function utf8Bytes(text: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let cp = text.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdfff) {
      const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
      if (cp <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (next - 0xdc00);
        i++;
      } else {
        cp = 0xfffd;
      }
    }
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  }
  return Uint8Array.from(out);
}

/** FNV-1a 64 of the UTF-8 bytes of `canonicalJson(value)`, as 16 lowercase hex characters. */
export function stateHash(value: unknown): string {
  let h = FNV64_OFFSET;
  for (const byte of utf8Bytes(canonicalJson(value))) {
    h = BigInt.asUintN(64, (h ^ BigInt(byte)) * FNV64_PRIME);
  }
  return h.toString(16).padStart(16, '0');
}
