import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findHistoricalDates, scanEngineForHistoricalDates } from './historical-dates';

it('engine code never compares against a historical date', () => {
  expect(scanEngineForHistoricalDates()).toEqual([]);
});

it.each([
  "if (date === '1936-03-07') war();",
  'if (date === "1939-09-01") war();',
  'if (date === `1939-09-01`) war();',
  "const when = 'from 1939-09-01 on';",
  'if (year >= 1939) war();',
  'const y = 1900;',
  'const y = 1999;',
  'if (parseIsoDate(d).y === 1936) x();',
  'if (year >= 1939.0) war();',
  'if (year >= 1939e0) war();',
  'if (year >= 1_939) war();',
  'if (year >= 19_39) war();',
  'if (year >= 1.939e3) war();',
  'if (year >= 1938.5) war();',
  'if (year >= 0x793) war();',
  'if (big >= 1939n) war();',
])('flags %s', (line) => {
  expect(findHistoricalDates(line), line).toHaveLength(1);
});

it.each([
  'if (isFirstOfMonth(date)) run();',
  'if (dayOfWeek(date) === 0) run();',
  'const VARIATION_PPM_GAMEPLAY = 2000;',
  'const a = 1899; const b = 2000;',
  'const ratio = 0.1936;',
  'const id = R_1936;',
  'const big = 19360;',
  'const scale = 12e6;',
  'const DIVISOR = 12_000_000;',
  'const y = 2000.0;',
  'const tiny = 1.939;',
  'const v = randInt(id, 0, -2000, 2000);',
  '// The scenario starts on 1936-01-01, in 1936.',
  '/* 1939-09-01\n   1939 */ const x = 1;',
  "const url = 'https://example.org/a'; // 1936",
])('does not flag %s', (line) => {
  expect(findHistoricalDates(line), line).toEqual([]);
});

it('reports the line of a match after a multi-line comment', () => {
  expect(findHistoricalDates('/* a\n b */\nconst y = 1936;')[0]?.line).toBe(3);
});

it('exempts only core/calendar.ts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ww2-dates-'));
  mkdirSync(join(dir, 'core'));
  mkdirSync(join(dir, 'sim'));
  writeFileSync(join(dir, 'core', 'calendar.ts'), "const EPOCH = '1970-01-01';\n");
  writeFileSync(join(dir, 'sim', 'calendar.ts'), "const EPOCH = '1970-01-01';\n");
  writeFileSync(join(dir, 'sim', 'war.ts'), 'export const go = (y: number) => y >= 1939;\n');
  const found = scanEngineForHistoricalDates(dir).map((v) => [v.file.split('/').slice(-2).join('/'), v.line]);
  expect(found.sort()).toEqual([
    ['sim/calendar.ts', 1],
    ['sim/war.ts', 1],
  ]);
});

it('does not take a year inside a string for a numeric literal', () => {
  expect(findHistoricalDates("const s = 'population 1936';")).toEqual([]);
});

it('reports a normalised year literal with its line and token', () => {
  expect(findHistoricalDates('const a = 1;\nif (y > 1_939) x();')).toEqual([{ line: 2, rule: 'historical year literal', text: '1_939' }]);
});
