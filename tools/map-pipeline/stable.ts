/** Byte-stable serialisation helpers for pinned pipeline files. */
import { gzipSync } from 'node:zlib';

/** OS byte written into every gzip header (255 = "unknown"), so output does not depend on the platform. */
export const GZIP_OS_BYTE = 255;

/**
 * JSON with object keys sorted recursively (arrays keep their order). The output is deterministic,
 * but note that JavaScript always enumerates integer-like keys ("2", "10") first and in numeric
 * order, so those keys are not sorted lexically.
 */
export function stableStringify(value: unknown, indent?: number): string {
  return JSON.stringify(value, (_key, v: unknown) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return v;
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort()) sorted[k] = (v as Record<string, unknown>)[k];
    return sorted;
  }, indent);
}

/**
 * Rewrites a gzip member header so it carries no platform or time information:
 * MTIME = 0, XFL = 2 (maximum compression, as written for level 9), OS = {@link GZIP_OS_BYTE}.
 * Headers with optional fields (FNAME, FEXTRA, FCOMMENT, FHCRC) are refused.
 */
export function normalizeGzipHeader(gz: Buffer): Buffer {
  if (gz.length < 18 || gz[0] !== 0x1f || gz[1] !== 0x8b || gz[2] !== 8) throw new Error('normalizeGzipHeader: not a deflate gzip stream');
  if (gz[3] !== 0) throw new Error(`normalizeGzipHeader: unexpected header flags 0x${gz[3]!.toString(16)} (file name or extra fields)`);
  const out = Buffer.from(gz);
  out.writeUInt32LE(0, 4);
  out[8] = 2;
  out[9] = GZIP_OS_BYTE;
  return out;
}

/** Gzip at level 9 with a normalised header: identical input gives identical bytes on every platform. */
export function gzipStable(data: Buffer | string): Buffer {
  return normalizeGzipHeader(gzipSync(typeof data === 'string' ? Buffer.from(data, 'utf8') : data, { level: 9 }));
}
