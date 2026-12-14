import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const TESTS_DIR = join(ROOT, 'tests');

/**
 * Matches focused/skipped/todo test modifiers. The patterns are written so that their own
 * source text does not match them (alternations and escapes break the literal tokens), which
 * lets this helper be scanned like every other test file without an exclusion.
 */
export const BANNED_MODIFIER_PATTERNS: readonly RegExp[] = [
  /\b(?:it|test|describe|suite)(?:\s*\.\s*(?:concurrent|sequential|each|fails))*\s*\.\s*(?:skip|only|todo|skipIf)\b/,
  /\b(?:xit|xtest|xdescribe)\s*\(/,
];

export interface Violation {
  line: number;
  text: string;
}

export function findBannedTestModifiers(source: string): Violation[] {
  const found: Violation[] = [];
  source.split('\n').forEach((text, index) => {
    if (BANNED_MODIFIER_PATTERNS.some((p) => p.test(text))) {
      found.push({ line: index + 1, text: text.trim() });
    }
  });
  return found;
}

function listTestFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return listTestFiles(path);
    return /\.tsx?$/.test(entry) ? [path] : [];
  });
}

export function scanTestSources(): (Violation & { file: string })[] {
  return listTestFiles(TESTS_DIR).flatMap((file) =>
    findBannedTestModifiers(readFileSync(file, 'utf8')).map((v) => ({
      file: relative(ROOT, file),
      ...v,
    })),
  );
}
