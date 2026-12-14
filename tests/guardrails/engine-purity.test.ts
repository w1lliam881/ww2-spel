import { findViolations, scanEngineSources } from './engine-purity';

it('engine sources contain no forbidden imports or globals', () => {
  const offenders = scanEngineSources();
  expect(offenders).toEqual([]);
});

it('detects a planted violation', () => {
  expect(findViolations('const x = Math.random();')).toHaveLength(1);
});

it('detects each forbidden pattern', () => {
  const planted = [
    "import React from 'react';",
    "import { x } from '../ui/App';",
    "import { s } from '../store/game';",
    "import { c } from '../content/data';",
    "import { p } from '../persistence/save';",
    'window.alert(1);',
    'document.body;',
    'localStorage.getItem("a");',
    'indexedDB.open("a");',
    'Date.now();',
    'const d = new Date(0);',
  ];
  for (const line of planted) {
    expect(findViolations(line), line).toHaveLength(1);
  }
});

it('accepts clean engine code', () => {
  expect(findViolations("import { a } from './rng';\nexport const b = a + 1;")).toEqual([]);
});
