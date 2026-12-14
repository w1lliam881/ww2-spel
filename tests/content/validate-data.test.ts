import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ROOT } from '../guardrails/root';
import { validateDataDir } from '../../tools/data/validate-data';
import { minimalBundle, pol } from './fixtures/minimalBundle';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function fixtureDir(mutatePolity?: (p: Record<string, unknown>) => void): string {
  const dir = mkdtempSync(join(tmpdir(), 'ww2-data-'));
  dirs.push(dir);
  const b = minimalBundle();
  const scenario = join(dir, 'scenarios', '1936-01-01');
  mkdirSync(join(scenario, 'polities'), { recursive: true });
  mkdirSync(join(scenario, 'map'), { recursive: true });
  writeFileSync(join(dir, 'sources.json'), JSON.stringify(b.sources));
  writeFileSync(join(scenario, 'scenario.json'), JSON.stringify(b.manifest));
  for (const id of ['A', 'B', 'C']) {
    const p = JSON.parse(JSON.stringify(pol(b, id))) as Record<string, unknown>;
    if (id === 'B') mutatePolity?.(p);
    writeFileSync(join(scenario, 'polities', `${id}.json`), JSON.stringify(p));
  }
  writeFileSync(join(scenario, 'map', 'regions.json'), JSON.stringify(Object.values(b.regions)));
  return dir;
}

describe('validateDataDir', () => {
  it('a valid fixture directory has no issues', () => {
    expect(validateDataDir(fixtureDir())).toEqual([]);
  });

  it('one invalid polity file makes it report an error', () => {
    const issues = validateDataDir(
      fixtureDir((p) => {
        p['color'] = 'not-a-colour';
      }),
    );
    expect(issues.some((i) => i.severity === 'error' && i.path === 'polities.B.color')).toBe(true);
  });

  it('a cross-reference error in a polity file is reported', () => {
    const issues = validateDataDir(
      fixtureDir((p) => {
        p['relationships'] = [{ type: 'client_of', with: 'NOPE', fact: { value: true, confidence: 'estimated', sources: ['s1'], note: 'n' } }];
      }),
    );
    expect(issues.some((i) => i.severity === 'error' && i.path === 'polities.B.relationships.0')).toBe(true);
  });

  it('a polity file that is not valid JSON is reported, not thrown', () => {
    const dir = fixtureDir();
    writeFileSync(join(dir, 'scenarios', '1936-01-01', 'polities', 'B.json'), '{ nope');
    const issues = validateDataDir(dir);
    expect(issues.some((i) => i.severity === 'error' && i.path.includes('B.json'))).toBe(true);
  });

  it('missing polities directory and regions file are allowed', () => {
    const dir = fixtureDir();
    rmSync(join(dir, 'scenarios', '1936-01-01', 'polities'), { recursive: true });
    rmSync(join(dir, 'scenarios', '1936-01-01', 'map'), { recursive: true });
    expect(validateDataDir(dir)).toEqual([]);
  });

  it('a missing sources.json is an error', () => {
    const dir = fixtureDir();
    rmSync(join(dir, 'sources.json'));
    expect(validateDataDir(dir).some((i) => i.severity === 'error')).toBe(true);
  });

  it('the real data/ directory has zero errors', () => {
    const errors = validateDataDir(join(ROOT, 'data')).filter((i) => i.severity === 'error');
    expect(errors).toEqual([]);
  });
});
