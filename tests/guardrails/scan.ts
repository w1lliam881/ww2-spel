import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ROOT } from './root';

export interface Violation {
  line: number;
  rule: string;
  text: string;
}

export type FileViolation = Violation & { file: string };

/** A named pattern. Group 1, when present, marks the offending token (used to de-duplicate). */
export interface Rule {
  name: string;
  pattern: RegExp;
}

/** Runs every rule over the whole source (so multi-line forms match); one violation per rule and position. */
export function scanSource(source: string, rules: readonly Rule[]): Violation[] {
  const found = new Map<string, Violation>();
  for (const { name, pattern } of rules) {
    const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
    for (const match of source.matchAll(new RegExp(pattern.source, flags))) {
      const at = match.indices?.[1]?.[0] ?? match.index;
      const line = source.slice(0, at).split('\n').length;
      const key = `${at}`;
      if (!found.has(key)) {
        found.set(key, { line, rule: name, text: match[0].replace(/\s+/g, ' ').trim() });
      }
    }
  }
  return [...found.values()].sort((a, b) => a.line - b.line);
}

/** Lists files below `dir` whose names match `extension`. Only a missing directory yields []; other errors propagate. */
export function listFiles(dir: string, extension: RegExp): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  return entries.flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return listFiles(path, extension);
    return extension.test(entry.name) ? [path] : [];
  });
}

export function scanFiles(dir: string, extension: RegExp, rules: readonly Rule[]): FileViolation[] {
  return listFiles(dir, extension).flatMap((file) =>
    scanSource(readFileSync(file, 'utf8'), rules).map((v) => ({
      file: relative(ROOT, file),
      ...v,
    })),
  );
}
