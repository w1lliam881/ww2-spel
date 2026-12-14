import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findBannedTestModifiers, scanTestSources } from './test-integrity';

// Planted samples are assembled at runtime so this file's own text never matches the scanner.
const dotted = (...parts: string[]) => parts.join('.');
const plant = (head: string, tail = "('x', () => {})") => `${head}${tail}`;

it('no test file uses skip/only/todo/xit/xdescribe', () => {
  expect(scanTestSources()).toEqual([]);
});

it('detects a planted skipped test', () => {
  expect(findBannedTestModifiers(plant(dotted('it', 'skip')))).toHaveLength(1);
});

it('detects each banned modifier', () => {
  const planted = [
    plant(dotted('it', 'only')),
    plant(dotted('test', 'skip')),
    plant(dotted('describe', 'only')),
    plant(dotted('it', 'todo'), "('x')"),
    plant('x' + 'it'),
    plant('x' + 'describe'),
    plant(dotted('it', 'skipIf') + '(true)'),
    plant(dotted('describe', 'skip', 'each') + '([1])'),
  ];
  for (const line of planted) {
    expect(findBannedTestModifiers(line), line).toHaveLength(1);
  }
});

it('accepts ordinary tests and unrelated words', () => {
  expect(findBannedTestModifiers("it('skips nothing', () => {}); const only = 1;")).toEqual([]);
});

it('detects split chains, bracket access, optional chaining and runtime skips', () => {
  const planted = [
    plant('it\n  ' + '.' + 'skip'),
    plant('it' + "['" + 'skip' + "']"),
    plant('it' + '?.' + 'only'),
    plant('describe' + '\n.' + 'only'),
    plant('test.concurrent.' + 'skip'),
    'ctx' + '.skip' + '();',
    'context' + '?.skip' + '(true);',
  ];
  for (const line of planted) {
    expect(findBannedTestModifiers(line), line).toHaveLength(1);
  }
});

it('reports a split chain on the line of the modifier', () => {
  const source = 'const a = 1;\n' + plant('it\n.' + 'skip');
  expect(findBannedTestModifiers(source)[0]?.line).toBeGreaterThanOrEqual(2);
});

it('scans js, jsx, mjs and cjs test files too', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ww2-tests-'));
  mkdirSync(join(dir, 'nested'));
  for (const ext of ['js', 'jsx', 'mjs', 'cjs', 'ts', 'tsx']) {
    writeFileSync(join(dir, 'nested', `a.test.${ext}`), plant(dotted('it', 'skip')) + '\n');
  }
  writeFileSync(join(dir, 'notes.md'), plant(dotted('it', 'skip')));
  expect(scanTestSources(dir)).toHaveLength(6);
});
