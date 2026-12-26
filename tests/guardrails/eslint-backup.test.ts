import { ESLint } from 'eslint';
import { ROOT } from './root';

// Loading typescript-eslint is slow on a cold CI runner, so build the instance once with generous timeouts.
const HOOK_TIMEOUT = 60_000;
const LINT_TIMEOUT = 30_000;

let eslint: ESLint;
beforeAll(() => {
  eslint = new ESLint({ cwd: ROOT });
}, HOOK_TIMEOUT);

/** Lints `code` as `filePath`. Fails loudly if the file was ignored or unmatched, so checks cannot pass vacuously. */
export async function ruleIds(code: string, filePath: string): Promise<string[]> {
  const results = await eslint.lintText(code, { filePath: `${ROOT}/${filePath}` });
  expect(results, `expected exactly one lint result for ${filePath}`).toHaveLength(1);
  const messages = results[0]?.messages ?? [];
  const ignored = messages.find((m) => /ignored/i.test(m.message));
  expect(ignored?.message, `${filePath} was not linted`).toBeUndefined();
  return messages.map((m) => m.ruleId ?? 'parse-error');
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
    }, LINT_TIMEOUT);
  }

  it('accepts an ordinary test', async () => {
    expect(await ruleIds("it('works', () => { expect(1).toBe(1); });", 'tests/unit/sample.test.ts')).toEqual([]);
  }, LINT_TIMEOUT);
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
    'postMessage(1);',
    "import { SimHost } from '../worker/simHost';\nexport const h = SimHost;",
    "import { createHash } from 'node:crypto';\nexport const h = createHash;",
    "export { readFile } from 'node:fs/promises';",
  ];
  for (const code of planted) {
    it(`flags: ${code}`, async () => {
      expect((await ruleIds(code, 'src/engine/sample.ts')).length).toBeGreaterThan(0);
    }, LINT_TIMEOUT);
  }

  it('accepts pure engine code', async () => {
    expect(await ruleIds('export const f = (a: number) => Math.floor(a) + 1;', 'src/engine/sample.ts')).toEqual([]);
  }, LINT_TIMEOUT);
});

describe('ruleIds helper', () => {
  it('fails for an ignored path', async () => {
    await expect(ruleIds('const a = 1;', 'dist/sample.ts')).rejects.toThrow();
  }, LINT_TIMEOUT);

  it('fails for a path no config block matches', async () => {
    await expect(ruleIds('const a = 1;', 'docs/sample.xyz')).rejects.toThrow();
  }, LINT_TIMEOUT);
});

describe('i18n lint rules', () => {
  it('flags literal UI strings in attributes and expressions, but not class names', async () => {
    const ids = await ruleIds("function A() { return <button aria-label=\"Close\" className=\"x\">{'Hi there'}</button>; }\nconsole.log(A);", 'src/ui/Probe.tsx');
    expect(ids).toContain('i18next/no-literal-string');
    const clean = await ruleIds('function B() { return <div className="x y" data-testid="some-id" />; }\nconsole.log(B);', 'src/ui/Probe.tsx');
    expect(clean).not.toContain('i18next/no-literal-string');
  });

  it('forbids i18n imports in the engine', async () => {
    const ids = await ruleIds("import i18n from 'i18next';\nexport const x = i18n;", 'src/engine/probe.ts');
    expect(ids).toContain('no-restricted-imports');
  });
});

describe('ESLint worker globals and the SimHost clock (AST, authoritative)', () => {
  for (const file of ['src/store/sample.ts', 'src/ui/sample.tsx', 'src/persistence/sample.ts']) {
    for (const code of ['self.postMessage(1);', 'postMessage(1);', 'onmessage = null;']) {
      it(`flags ${code} in ${file}`, async () => {
        expect(await ruleIds(code, file)).toContain('no-restricted-globals');
      }, LINT_TIMEOUT);
    }
  }

  it('allows worker globals in src/worker', async () => {
    expect(await ruleIds('self.postMessage(1);\npostMessage(2);', 'src/worker/sample.worker.ts')).toEqual([]);
  }, LINT_TIMEOUT);

  for (const code of ['performance.now();', 'setTimeout(() => {}, 16);', 'Date.now();', 'requestAnimationFrame(() => {});', 'queueMicrotask(() => {});', 'new MessageChannel();']) {
    it(`flags ${code} in SimHost`, async () => {
      expect(await ruleIds(code, 'src/worker/simHost.ts')).toContain('no-restricted-globals');
    }, LINT_TIMEOUT);
  }

  it('allows the wall clock in the worker file', async () => {
    expect(await ruleIds('setTimeout(() => performance.now(), 16);', 'src/worker/sim.worker.ts')).toEqual([]);
  }, LINT_TIMEOUT);
});
