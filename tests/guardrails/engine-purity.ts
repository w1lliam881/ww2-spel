import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const ENGINE_DIR = join(ROOT, 'src/engine');

/** Patterns that must never appear in `src/engine/**` (it must stay pure and deterministic). */
export const FORBIDDEN_PATTERNS: readonly { name: string; pattern: RegExp }[] = [
  { name: 'react import', pattern: /(?:from|import\s*\()\s*['"]react(?:-dom)?(?:['"/])/ },
  {
    name: 'ui/store/content/persistence import',
    pattern: /(?:from|import\s*\()\s*['"][^'"]*\/(?:ui|store|content|persistence)(?:\/|['"])/,
  },
  { name: 'window', pattern: /\bwindow\./ },
  { name: 'document', pattern: /\bdocument\./ },
  { name: 'localStorage', pattern: /\blocalStorage\b/ },
  { name: 'indexedDB', pattern: /\bindexedDB\b/ },
  { name: 'Math.random', pattern: /Math\.random/ },
  { name: 'Date.now', pattern: /Date\.now/ },
  { name: 'new Date(', pattern: /new Date\(/ },
];

export interface Violation {
  line: number;
  rule: string;
  text: string;
}

export function findViolations(source: string): Violation[] {
  const found: Violation[] = [];
  source.split('\n').forEach((text, index) => {
    for (const { name, pattern } of FORBIDDEN_PATTERNS) {
      if (pattern.test(text)) found.push({ line: index + 1, rule: name, text: text.trim() });
    }
  });
  return found;
}

function listSources(dir: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return []; // src/engine does not exist yet
  }
  return entries.flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return listSources(path);
    return /\.tsx?$/.test(entry) ? [path] : [];
  });
}

export function scanEngineSources(): (Violation & { file: string })[] {
  return listSources(ENGINE_DIR).flatMap((file) =>
    findViolations(readFileSync(file, 'utf8')).map((v) => ({
      file: relative(ROOT, file),
      ...v,
    })),
  );
}
