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
