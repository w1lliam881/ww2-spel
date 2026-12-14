import { ESLint } from 'eslint';
import { ROOT } from './root';

const eslint = new ESLint({ cwd: ROOT });

async function ruleIds(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: `${ROOT}/${filePath}` });
  return (result?.messages ?? []).map((m) => m.ruleId ?? 'parse-error');
}

// Planted samples are assembled at runtime so this file never matches its own scanners.
const dotted = (...parts: string[]) => parts.join('.');

describe('ESLint backup for banned test modifiers (AST, authoritative)', () => {
  const planted = [
    dotted('it', 'skip') + "('x', () => {});",
    'it\n.' + 'only' + "('x', () => {});",
    'it' + "['" + 'skip' + "']('x', () => {});",
    'it' + '?.' + 'todo' + "('x');",
    'x' + 'it' + "('x', () => {});",
    'x' + 'describe' + "('x', () => {});",
    'x' + 'test' + "('x', () => {});",
    "it('x', (ctx) => { ctx" + '.skip' + '(); });',
    "it('x', (ctx) => { ctx" + "['skip']" + '(); });',
    'const { ' + 'skip' + ' } = it;',
  ];
  for (const code of planted) {
    it(`flags: ${code.replace(/\n/g, '\\n')}`, async () => {
      expect(await ruleIds(code, 'tests/unit/sample.test.ts')).toContain('no-restricted-syntax');
    });
  }

  it('accepts an ordinary test', async () => {
    expect(await ruleIds("it('works', () => { expect(1).toBe(1); });", 'tests/unit/sample.test.ts')).toEqual([]);
  });
});

describe('ESLint engine purity (AST, authoritative)', () => {
  const planted = [
    'const { random } = Math;',
    'const M = Math; M.random();',
    "Math['random']();",
    'const n = Date.now;',
    'const { now } = Date;',
    'new Date(0);',
    'Date.UTC(1936, 0, 1);',
    "const r = require('react');",
    "import 'react';",
    "import 'react-i18next';",
    "import { create } from 'zustand';",
    "const m = import('./x');",
    'const w = globalThis.window;',
    'const t = typeof window;',
    'self.postMessage(1);',
  ];
  for (const code of planted) {
    it(`flags: ${code}`, async () => {
      expect((await ruleIds(code, 'src/engine/sample.ts')).length).toBeGreaterThan(0);
    });
  }

  it('accepts pure engine code', async () => {
    expect(await ruleIds('export const f = (a: number) => Math.floor(a) + 1;', 'src/engine/sample.ts')).toEqual([]);
  });
});
