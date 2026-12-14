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

/** Asserts the mutation produces an error at exactly `path` (and nothing throws). */
export function expectError(mutate: (b: ScenarioBundle) => void, path: string): void {
  expect(errorPaths(mutate)).toContain(path);
}

export function expectValid(mutate: (b: ScenarioBundle) => void): void {
  expect(issuesFor(mutate)).toEqual([]);
}
