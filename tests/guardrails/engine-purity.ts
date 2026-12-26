import { join } from 'node:path';
import { ROOT } from './root';
import { scanFiles, scanSource, type FileViolation, type Rule, type Violation } from './scan';

export type { Violation };

const ENGINE_DIR = join(ROOT, 'src/engine');

// Module specifier prefix: `from 'x'`, side-effect `import 'x'`, `import('x')`, `require('x')`.
const SPECIFIER = String.raw`(?:from|import\s*\(?|require\s*\()\s*['"]`;

/**
 * Regex layer for `src/engine/**`: a fast, readable first line of defence. The ESLint AST rules in
 * eslint.config.js are the authoritative layer for forms a regex cannot see (aliases, dynamic access).
 */
export const FORBIDDEN_PATTERNS: readonly Rule[] = [
  { name: 'react/zustand import', pattern: new RegExp(`${SPECIFIER}(?:react(?:-[^'"/]*)?|zustand)(?=['"/])`) },
  {
    name: 'ui/store/content/persistence/worker import',
    pattern: new RegExp(`${SPECIFIER}[^'"]*\\/(?:ui|store|content|persistence|worker)(?:\\/|['"])`),
  },
  { name: 'i18n import', pattern: new RegExp(`${SPECIFIER}(?:i18next|[^'"]*\\/i18n)(?:\\/[^'"]*)?['"]`) },
  { name: 'node built-in import', pattern: new RegExp(`${SPECIFIER}node:`) },
  { name: 'window', pattern: /\bwindow\s*(?:\?\.|\.|\[)|\btypeof\s+window\b/ },
  { name: 'document', pattern: /\bdocument\s*(?:\?\.|\.|\[)|\btypeof\s+document\b/ },
  { name: 'globalThis', pattern: /\bglobalThis\b/ },
  { name: 'localStorage', pattern: /\blocalStorage\b/ },
  { name: 'indexedDB', pattern: /\bindexedDB\b/ },
  { name: 'Math.random', pattern: /\bMath\s*(?:\?\.\s*|\.\s*|\[\s*['"`])random\b/ },
  { name: 'Math.random (destructured)', pattern: /\brandom\b[^}]*\}\s*=\s*Math\b/ },
  { name: 'Date.now', pattern: /\bDate\s*(?:\?\.\s*|\.\s*|\[\s*['"`])now\b/ },
  { name: 'Date.now (destructured)', pattern: /\bnow\b[^}]*\}\s*=\s*Date\b/ },
  { name: 'new Date(', pattern: /\bnew\s+Date\s*\(/ },
];

export function findViolations(source: string): Violation[] {
  return scanSource(source, FORBIDDEN_PATTERNS);
}

/** A missing `dir` means there is nothing to scan yet; any other filesystem error is rethrown. */
export function scanEngineSources(dir: string = ENGINE_DIR): FileViolation[] {
  return scanFiles(dir, /\.tsx?$/, FORBIDDEN_PATTERNS);
}
