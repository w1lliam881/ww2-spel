import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ROOT } from './root';
import { listFiles, scanSource, type FileViolation, type Rule, type Violation } from './scan';

export type { Violation };

const ENGINE_DIR = join(ROOT, 'src/engine');

/** The calendar is the one place allowed to know concrete dates (its epoch). Paths are relative to the scanned dir. */
const EXEMPT = new Set(['core/calendar.ts']);

/**
 * D9 (open simulation): engine code must not test the game date against a historical date. Flagged:
 * any string literal holding a `YYYY-MM-DD` date, and any numeric literal whose value lies from 1900
 * up to (not including) 2000 (ruling R2: the era D9 protects; 2000 and the like stay usable as
 * gameplay constants). Numeric literals are normalised first, so `1939.0`, `1939e0`, `1_939`,
 * `0x793` and `1939n` are all caught, while `12e6` and `0.1936` are not. Cadence checks such as
 * `isFirstOfMonth(date)` pass. Comments are blanked first, so prose may mention dates and years.
 * Regex limits: a date built at runtime (`'19' + '36'`, `y * 100`) and a year inside a template
 * placeholder (`${1939}`) are not detectable here.
 */
export const DATE_STRING_RULES: readonly Rule[] = [
  { name: 'date string literal', pattern: /(['"`])(?:\\.|(?!\1)[^\\\n])*?\d{4}-\d{2}-\d{2}/ },
];

const YEAR_RULE = 'historical year literal';
/** Every numeric literal token (decimal with optional fraction/exponent, hex/binary/octal, BigInt), separators allowed. */
const NUMERIC_LITERAL = /(?<![\w$.])(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?)n?(?![\w$.])/g;

/** The value of a numeric literal token, with separators and a BigInt suffix removed. */
export function numericLiteralValue(token: string): number {
  return Number(token.replace(/_/g, '').replace(/n$/, ''));
}

const isHistoricalYear = (value: number): boolean => value >= 1900 && value < 2000;

/** Run on source whose comments and string literals are blanked, so only numeric literals can match. */
function findYearLiterals(code: string): Violation[] {
  const out: Violation[] = [];
  for (const match of code.matchAll(NUMERIC_LITERAL)) {
    if (!isHistoricalYear(numericLiteralValue(match[0]))) continue;
    out.push({ line: code.slice(0, match.index).split('\n').length, rule: YEAR_RULE, text: match[0] });
  }
  return out;
}

// Strings first so that `//` or `/*` inside a string literal is not taken for a comment.
const TOKENS = /('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`)|(\/\*[\s\S]*?\*\/|\/\/[^\n]*)/g;

const blank = (text: string): string => text.replace(/[^\n]/g, ' ');

/** Replaces every comment (and, with `strings`, every string literal's contents) with spaces, keeping newlines. */
export function blankComments(source: string, strings = false): string {
  return source.replace(TOKENS, (match, str: string | undefined) => {
    if (str === undefined) return blank(match);
    return strings ? `${match[0]}${blank(match.slice(1, -1))}${match.at(-1)}` : match;
  });
}

export function findHistoricalDates(source: string): Violation[] {
  return [
    ...scanSource(blankComments(source), DATE_STRING_RULES),
    ...findYearLiterals(blankComments(source, true)),
  ].sort((a, b) => a.line - b.line);
}

export function scanEngineForHistoricalDates(dir: string = ENGINE_DIR): FileViolation[] {
  return listFiles(dir, /\.tsx?$/)
    .filter((file) => !EXEMPT.has(relative(dir, file).split('\\').join('/')))
    .flatMap((file) => findHistoricalDates(readFileSync(file, 'utf8')).map((v) => ({ file: relative(ROOT, file), ...v })));
}
