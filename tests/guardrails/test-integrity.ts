import { join } from 'node:path';
import { ROOT } from './root';
import { scanFiles, scanSource, type FileViolation, type Rule, type Violation } from './scan';

export type { Violation };

const TESTS_DIR = join(ROOT, 'tests');

// Member-access separators: `.`, `?.`, `[` + quote, each allowing whitespace/newlines around it.
const SEP = String.raw`(?:\s*\?\.\s*|\s*\.\s*|\s*\[\s*['"\`])`;

/**
 * Regex layer for banned test modifiers. Group 1 marks the modifier token so that overlapping rules
 * report once. The patterns are written so their own source text does not match them (alternations
 * and escapes break the literal tokens), so this helper is scanned like every other test file.
 * The ESLint AST rules for `tests/**` are the authoritative layer for forms regexes cannot see.
 */
export const BANNED_MODIFIER_PATTERNS: readonly Rule[] = [
  {
    name: 'test modifier',
    pattern: new RegExp(
      `\\b(?:it|test|describe|suite)(?:${SEP}(?:concurrent|sequential|each|fails)['"\`\\]]?)*${SEP}(skip|only|todo|skipIf)\\b`,
      'd',
    ),
  },
  { name: 'x-prefixed test', pattern: /\b(xit|xtest|xdescribe)\s*\(/d },
  { name: 'runtime skip', pattern: /(?:\?\.|\.)\s*(skip)\s*\(/d },
];

export function findBannedTestModifiers(source: string): Violation[] {
  return scanSource(source, BANNED_MODIFIER_PATTERNS);
}

/** Scans every JS/TS test-side file (ts, tsx, js, jsx, mjs, cjs, mts, cts) below `dir`. */
export function scanTestSources(dir: string = TESTS_DIR): FileViolation[] {
  return scanFiles(dir, /\.[cm]?[jt]sx?$/, BANNED_MODIFIER_PATTERNS);
}
