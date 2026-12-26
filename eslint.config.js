import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import i18next from 'eslint-plugin-i18next';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'public/generated', 'playwright-report', 'test-results'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
  {
    files: ['src/**/*.{ts,tsx}', 'tests/**/*.tsx'],
    plugins: { react, 'react-hooks': reactHooks },
    settings: { react: { version: 'detect' } },
    rules: {
      ...react.configs.recommended.rules,
      ...react.configs['jsx-runtime'].rules,
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    files: ['src/ui/**/*.{ts,tsx}'],
    plugins: { i18next },
    rules: {
      'i18next/no-literal-string': [
        'error',
        {
          mode: 'jsx-only',
          'jsx-attributes': { exclude: ['className', 'data-testid', 'id', 'key', 'type', 'role', 'href', 'src', 'viewBox', 'd', 'fill', 'stroke', 'transform', 'width', 'height', 'xmlns'] },
        },
      ],
    },
  },
  {
    // Worker globals belong to the sim worker only.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/worker/**'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...['self', 'postMessage', 'importScripts', 'onmessage'].map((name) => ({ name, message: 'Worker globals are allowed only in src/worker.' })),
      ],
    },
  },
  {
    files: ['src/worker/**/*.ts'],
    languageOptions: { globals: { ...globals.browser, ...globals.worker } },
  },
  {
    // SimHost gets time injected: the wall clock and timers live in sim.worker.ts and the client/store defaults.
    files: ['src/worker/simHost.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...[
          'performance', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'setImmediate', 'queueMicrotask',
          'requestAnimationFrame', 'MessageChannel', 'Date', 'self', 'postMessage',
        ].map(
          (name) => ({ name, message: 'SimHost must not read the clock or schedule by itself; use its injected now() and schedule().' }),
        ),
      ],
    },
  },
  {
    // Engine purity: pure, deterministic TypeScript with no UI, storage or browser dependencies.
    files: ['src/engine/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.node } },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['react', 'react/*', 'react-*', 'react-*/*', 'zustand', 'zustand/*'], message: 'Engine must not depend on React or the store library.' },
            { group: ['node:*'], message: 'Engine must not depend on Node built-ins.' },
            {
              group: [
                'i18next', 'i18next/*', '**/i18n', '**/i18n/*', '**/ui', '**/ui/*', '**/store', '**/store/*',
                '**/content', '**/content/*', '**/persistence', '**/persistence/*', '**/worker', '**/worker/*',
              ],
              message: 'Engine must not import ui, store, content, persistence, worker or i18n.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        ...['window', 'document', 'localStorage', 'indexedDB', 'navigator', 'self', 'postMessage', 'importScripts', 'onmessage', 'globalThis', 'global'].map((name) => ({
          name,
          message: 'Engine must not touch browser globals.',
        })),
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded RNG; the engine must be deterministic.' },
        { object: 'Date', property: 'now', message: 'The engine must not read the clock.' },
      ],
      'no-restricted-syntax': [
        'error',
        { selector: "NewExpression[callee.name='Date']", message: 'The engine must not read the clock.' },
        { selector: "MemberExpression[object.name='Date']", message: 'The engine must not use Date.' },
        {
          selector: "VariableDeclarator[init.name=/^(Math|Date)$/]",
          message: 'Do not alias or destructure Math/Date in the engine.',
        },
        {
          selector: "AssignmentExpression[right.name=/^(Math|Date)$/]",
          message: 'Do not alias or destructure Math/Date in the engine.',
        },
        { selector: "CallExpression[callee.name='require']", message: 'Use static ES imports in the engine.' },
        { selector: 'ImportExpression', message: 'Dynamic import is not allowed in the engine.' },
      ],
    },
  },
  {
    // Test integrity (AST backup for the regex scanner in tests/guardrails/test-integrity.ts).
    files: ['tests/**/*.{js,jsx,mjs,cjs,ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[property.name=/^(skip|only|todo|skipIf)$/]",
          message: 'Skipped, focused and todo tests are banned.',
        },
        {
          selector: "MemberExpression[computed=true][property.value=/^(skip|only|todo|skipIf)$/]",
          message: 'Skipped, focused and todo tests are banned.',
        },
        {
          selector: "Identifier[name=/^(xit|xtest|xdescribe|skip|skipIf)$/]",
          message: 'Skipped, focused and todo tests are banned.',
        },
      ],
    },
  },
);
