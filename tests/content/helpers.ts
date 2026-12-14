import { validateBundle } from '../../src/content/validate';
import type { ScenarioBundle, ValidationIssue } from '../../src/content/schema';
import { minimalBundle } from './fixtures/minimalBundle';

export function issuesFor(mutate: (b: ScenarioBundle) => void): ValidationIssue[] {
  const b = minimalBundle();
  mutate(b);
  return validateBundle(b);
}

export function errorPaths(mutate: (b: ScenarioBundle) => void): string[] {
  return issuesFor(mutate)
    .filter((i) => i.severity === 'error')
    .map((i) => i.path);
}

/**
 * Asserts the mutation produces an issue with severity 'error' at exactly `path`
 * (and, when given, whose message contains `fragment`).
 */
export function expectError(mutate: (b: ScenarioBundle) => void, path: string, fragment?: string): void {
  const hits = issuesFor(mutate).filter((i) => i.severity === 'error' && i.path === path);
  expect(hits.length, `expected an error at ${path}`).toBeGreaterThan(0);
  if (fragment !== undefined) expect(hits.map((i) => i.message).join(' | ')).toContain(fragment);
}

export function expectValid(mutate: (b: ScenarioBundle) => void): void {
  expect(issuesFor(mutate)).toEqual([]);
}
