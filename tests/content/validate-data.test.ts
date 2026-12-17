import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ROOT } from '../guardrails/root';
import { checkTopology, loadDataBundle, validateDataDir } from '../../tools/data/validate-data';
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
  for (const id of ['AAA', 'BBB', 'CCC']) {
    const p = JSON.parse(JSON.stringify(pol(b, id))) as Record<string, unknown>;
    if (id === 'BBB') mutatePolity?.(p);
    writeFileSync(join(scenario, 'polities', `${id}.json`), JSON.stringify(p));
  }
  writeFileSync(join(scenario, 'map', 'regions.json'), JSON.stringify(b.regions));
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
    expect(issues.some((i) => i.severity === 'error' && i.path === 'polities.BBB.color')).toBe(true);
  });

  it('a cross-reference error in a polity file is reported', () => {
    const issues = validateDataDir(
      fixtureDir((p) => {
        p['relationships'] = [{ type: 'client_of', with: 'NOPE', fact: { value: true, confidence: 'estimated', sources: ['s1'], note: 'n' } }];
      }),
    );
    expect(issues.some((i) => i.severity === 'error' && i.path === 'polities.BBB.relationships.0')).toBe(true);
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

  it('a regions.json key that differs from its id is an error at regions.<key>.id', () => {
    const dir = fixtureDir();
    const file = join(dir, 'scenarios', '1936-01-01', 'map', 'regions.json');
    const regions = JSON.parse(readFileSync(file, 'utf8')) as Record<string, { id: string }>;
    regions['R_A']!.id = 'R_OTHER';
    writeFileSync(file, JSON.stringify(regions));
    const issues = validateDataDir(dir);
    expect(issues.some((i) => i.severity === 'error' && i.path === 'regions.R_A.id')).toBe(true);
  });

  it('regions.json that is not an object (e.g. an array) is an error', () => {
    const dir = fixtureDir();
    writeFileSync(join(dir, 'scenarios', '1936-01-01', 'map', 'regions.json'), '[]');
    const issues = validateDataDir(dir);
    expect(issues.some((i) => i.severity === 'error' && i.path.endsWith('regions.json'))).toBe(true);
  });

  it('a polity file whose name differs from its id is an error at polities.<file stem>', () => {
    const dir = fixtureDir();
    const polities = join(dir, 'scenarios', '1936-01-01', 'polities');
    const p = JSON.parse(readFileSync(join(polities, 'BBB.json'), 'utf8')) as Record<string, unknown>;
    p['id'] = 'XXX';
    writeFileSync(join(polities, 'BBB.json'), JSON.stringify(p));
    const issues = validateDataDir(dir);
    expect(issues.some((i) => i.severity === 'error' && i.path === 'polities.BBB' && i.message.includes('XXX'))).toBe(true);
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

/** A TopoJSON-like value with one object holding the given geometry ids (arcs are not needed here). */
const topo = (ids: string[], object = 'regions'): unknown => ({
  type: 'Topology',
  arcs: [],
  objects: { [object]: { type: 'GeometryCollection', geometries: ids.map((id) => ({ type: 'Polygon', id, arcs: [] })) } },
});
const REGIONS = { R_A: {}, R_B: {} };

describe('checkTopology (review I-1)', () => {
  const table: [string, unknown, { path: RegExp; message: RegExp }[]][] = [
    ['no topology yet (null)', null, []],
    ['matching ids', topo(['R_A', 'R_B']), []],
    ['a wrong object name', topo(['R_A', 'R_B'], 'shapes'), [{ path: /regions\.topo\.json$/, message: /expected exactly one TopoJSON object "regions".*found: shapes/ }]],
    [
      'an extra object',
      { type: 'Topology', arcs: [], objects: { regions: { type: 'GeometryCollection', geometries: [] }, extra: { type: 'GeometryCollection', geometries: [] } } },
      [{ path: /regions\.topo\.json$/, message: /found: regions, extra/ }],
    ],
    ['an object without geometries', { type: 'Topology', arcs: [], objects: { regions: { type: 'GeometryCollection' } } }, [{ path: /regions\.topo\.json$/, message: /with geometries/ }]],
    ['a duplicate id', topo(['R_A', 'R_B', 'R_A']), [{ path: /regions\.topo\.json$/, message: /region R_A has more than one shape/ }]],
    ['a shape with no region entry', topo(['R_A', 'R_B', 'R_X']), [{ path: /regions\.topo\.json$/, message: /shape R_X has no entry in regions\.json/ }]],
    ['a region with no shape', topo(['R_A']), [{ path: /^regions\.R_B$/, message: /region has no shape in regions\.topo\.json/ }]],
  ];
  it.each(table)('%s', (_name, topology, expected) => {
    const issues = checkTopology(topology, REGIONS);
    expect(issues).toHaveLength(expected.length);
    expected.forEach((e, i) => {
      expect(issues[i]!.severity).toBe('error');
      expect(issues[i]!.path).toMatch(e.path);
      expect(issues[i]!.message).toMatch(e.message);
    });
  });

  it('validateDataDir reports a regions.topo.json that does not match regions.json', () => {
    const dir = fixtureDir();
    writeFileSync(join(dir, 'scenarios', '1936-01-01', 'map', 'regions.topo.json'), JSON.stringify(topo(['R_A', 'R_B'])));
    const issues = validateDataDir(dir);
    expect(issues.some((i) => i.severity === 'error' && i.path === 'regions.R_C' && /no shape/.test(i.message))).toBe(true);
  });

  it('validateDataDir accepts a regions.topo.json that matches regions.json', () => {
    const dir = fixtureDir();
    writeFileSync(join(dir, 'scenarios', '1936-01-01', 'map', 'regions.topo.json'), JSON.stringify(topo(['R_A', 'R_B', 'R_C'])));
    expect(validateDataDir(dir)).toEqual([]);
  });
});

describe('loadDataBundle (review I-1)', () => {
  it('loads a valid directory', () => {
    expect(Object.keys(loadDataBundle(fixtureDir()).polities).sort()).toEqual(['AAA', 'BBB', 'CCC']);
  });

  it('throws, naming the file, for a malformed polity', () => {
    const dir = fixtureDir((p) => {
      p['relationships'] = 'none';
    });
    expect(() => loadDataBundle(dir)).toThrow(/loadDataBundle: .*polities\.BBB\.relationships/);
  });

  it('throws, naming the file, for a polity file that is not JSON', () => {
    const dir = fixtureDir();
    writeFileSync(join(dir, 'scenarios', '1936-01-01', 'polities', 'BBB.json'), '{ nope');
    expect(() => loadDataBundle(dir)).toThrow(/loadDataBundle: .*BBB\.json/);
  });
});
