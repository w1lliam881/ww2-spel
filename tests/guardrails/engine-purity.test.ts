import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { findViolations, scanEngineSources } from './engine-purity';
import { ROOT } from './root';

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
    "import { SimHost } from '../worker/simHost';",
    "import type { ToWorker } from '../../worker';",
    "import i18n from 'i18next';",
    "import { t } from '../i18n';",
    "import { useTranslation } from 'react-i18next';",
    'window.alert(1);',
    'document.body;',
    'localStorage.getItem("a");',
    'indexedDB.open("a");',
    'Date.now();',
    'const d = new Date(0);',
    "import { createHash } from 'node:crypto';",
  ];
  for (const line of planted) {
    expect(findViolations(line), line).toHaveLength(1);
  }
});

it('accepts clean engine code', () => {
  expect(findViolations("import { a } from './rng';\nexport const b = a + 1;")).toEqual([]);
});

it('detects spacing, bracket, alias and multi-line variants', () => {
  const planted = [
    'Math .random();',
    "Math['random']();",
    'const { random } = Math;',
    'const {\n  random,\n} = Math;',
    'const n = Date.now;',
    "Date['now']();",
    'const { now } = Date;',
    'new  Date (0);',
    "import 'react';",
    "const r = require('react');",
    "import { useTranslation } from 'react-i18next';",
    "import { Link } from 'react-router';",
    "import { createRoot } from 'react-dom/client';",
    "import { create } from 'zustand';",
    "import { create } from 'zustand/vanilla';",
    "const m = await import('react');",
    "import 'zustand';",
    "import 'node:fs';",
    "const c = await import('node:crypto');",
    "export { readFile } from 'node:fs/promises';",
    'const w = globalThis.window;',
    'const t = typeof window;',
    'const t = typeof document;',
    'window[0];',
    'document\n  .body;',
  ];
  for (const line of planted) {
    expect(findViolations(line), line).toHaveLength(1);
  }
});

it('does not flag similarly named packages or modules', () => {
  expect(findViolations("import { x } from 'reactive-thing';\nimport { y } from './reaction';")).toEqual([]);
});

it('reports the line number of a multi-line match', () => {
  expect(findViolations('const a = 1;\nconst b = 2;\nMath\n  .random();')[0]?.line).toBe(3);
});

describe('scanEngineSources root handling', () => {
  it('resolves the repository root independent of the cwd', () => {
    expect(existsSync(join(ROOT, 'package.json'))).toBe(true);
  });

  it('returns nothing when the engine directory does not exist', () => {
    expect(scanEngineSources(join(tmpdir(), 'ww2-spel-does-not-exist'))).toEqual([]);
  });

  it('scans nested engine files in the given directory', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ww2-engine-'));
    mkdirSync(join(dir, 'sub'));
    writeFileSync(join(dir, 'sub', 'bad.ts'), 'export const r = Math.random();\n');
    const offenders = scanEngineSources(dir);
    expect(offenders).toHaveLength(1);
    expect(offenders[0]?.line).toBe(1);
  });

  it('rethrows errors other than a missing directory instead of passing vacuously', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ww2-engine-'));
    const file = join(dir, 'not-a-dir');
    writeFileSync(file, '');
    expect(() => scanEngineSources(file)).toThrow();
  });
});
