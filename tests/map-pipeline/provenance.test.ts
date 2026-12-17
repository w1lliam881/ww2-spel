// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { ROOT } from '../guardrails/root';
import { digest, fileDigest, findProvenanceDirs, findUncoveredFiles, gzDigest, verifyProvenance } from '../../tools/map-pipeline/provenance';
import { GZIP_OS_BYTE, gzipStable, normalizeGzipHeader, stableStringify } from '../../tools/map-pipeline/stable';
import { validateDataDir } from '../../tools/data/validate-data';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ww2-prov-'));
  dirs.push(dir);
  return dir;
}

/** Writes two files and a provenance.json that pins them. */
function pinnedDir(dir: string): string {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'a.bin'), Buffer.from([1, 2, 3, 4]));
  writeFileSync(join(dir, 'b.txt'), 'hello');
  const files = { 'a.bin': fileDigest(join(dir, 'a.bin')), 'b.txt': fileDigest(join(dir, 'b.txt')) };
  writeFileSync(join(dir, 'provenance.json'), JSON.stringify({ files }));
  return dir;
}

describe('verifyProvenance', () => {
  it('an untouched pinned directory has no mismatches', () => {
    expect(verifyProvenance(pinnedDir(tempDir()))).toEqual([]);
  });

  it('a fixture dir with one byte changed returns 1 mismatch', () => {
    const dir = pinnedDir(tempDir());
    const expected = fileDigest(join(dir, 'a.bin')).sha256;
    writeFileSync(join(dir, 'a.bin'), Buffer.from([1, 2, 3, 5]));
    const mismatches = verifyProvenance(dir);
    expect(mismatches).toHaveLength(1);
    expect(mismatches[0]).toEqual({ file: 'a.bin', expected, actual: fileDigest(join(dir, 'a.bin')).sha256 });
  });

  it('a missing pinned file is a mismatch', () => {
    const dir = pinnedDir(tempDir());
    rmSync(join(dir, 'b.txt'));
    expect(verifyProvenance(dir)).toEqual([{ file: 'b.txt', expected: expect.any(String), actual: 'missing' }]);
  });

  it('a recorded byte count that disagrees is a mismatch', () => {
    const dir = pinnedDir(tempDir());
    const prov = JSON.parse(readFileSync(join(dir, 'provenance.json'), 'utf8')) as { files: Record<string, { bytes: number }> };
    prov.files['b.txt']!.bytes = 99;
    writeFileSync(join(dir, 'provenance.json'), JSON.stringify(prov));
    expect(verifyProvenance(dir)).toEqual([{ file: 'b.txt', expected: '99 bytes', actual: '5 bytes' }]);
  });

  it('a file name that escapes the directory is rejected', () => {
    const dir = pinnedDir(tempDir());
    writeFileSync(join(dir, 'provenance.json'), JSON.stringify({ files: { '../x': { sha256: 'a', bytes: 1 } } }));
    // The two real files are no longer listed, so they are reported as unlisted too (review I-3).
    expect(verifyProvenance(dir)).toEqual([
      { file: '../x', expected: 'a', actual: 'invalid file name' },
      { file: 'a.bin', expected: 'listed in provenance.json', actual: 'unlisted file' },
      { file: 'b.txt', expected: 'listed in provenance.json', actual: 'unlisted file' },
    ]);
  });

  it('a missing or empty files map is a mismatch (review I-3)', () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'provenance.json'), '{}');
    expect(verifyProvenance(dir)).toEqual([{ file: 'provenance.json', expected: 'a non-empty "files" map', actual: 'no "files" map' }]);
    writeFileSync(join(dir, 'provenance.json'), '{"files":{}}');
    expect(verifyProvenance(dir)).toEqual([{ file: 'provenance.json', expected: 'a non-empty "files" map', actual: 'empty "files" map' }]);
  });

  it('an empty files map does not hide a changed snapshot', () => {
    const dir = pinnedDir(tempDir());
    writeFileSync(join(dir, 'provenance.json'), '{"files":{}}');
    writeFileSync(join(dir, 'a.bin'), 'changed');
    expect(verifyProvenance(dir).map((m) => m.actual).sort()).toEqual(['empty "files" map', 'unlisted file', 'unlisted file']);
  });

  it('a file in the directory that the map does not list is a mismatch (review I-3)', () => {
    const dir = pinnedDir(tempDir());
    writeFileSync(join(dir, 'rogue.gz'), 'x');
    mkdirSync(join(dir, 'subdir'));
    expect(verifyProvenance(dir)).toEqual([{ file: 'rogue.gz', expected: 'listed in provenance.json', actual: 'unlisted file' }]);
  });

  it('a missing or unparseable provenance.json is a mismatch, not a throw', () => {
    const dir = tempDir();
    expect(verifyProvenance(dir)).toEqual([{ file: 'provenance.json', expected: 'present', actual: 'missing' }]);
    writeFileSync(join(dir, 'provenance.json'), '{ nope');
    expect(verifyProvenance(dir)).toEqual([{ file: 'provenance.json', expected: 'valid JSON', actual: expect.stringMatching(/JSON/) }]);
  });

  it('an empty name, a directory name and a provenance.json self-entry return mismatches instead of throwing (m10)', () => {
    const dir = pinnedDir(tempDir());
    mkdirSync(join(dir, 'sub'));
    const prov = JSON.parse(readFileSync(join(dir, 'provenance.json'), 'utf8')) as { files: Record<string, unknown> };
    prov.files[''] = { sha256: 'e', bytes: 0 };
    prov.files['sub'] = { sha256: 's', bytes: 0 };
    prov.files['provenance.json'] = { sha256: 'p', bytes: 0 };
    prov.files['a\\b'] = { sha256: 'b', bytes: 0 };
    writeFileSync(join(dir, 'provenance.json'), JSON.stringify(prov));
    expect(verifyProvenance(dir)).toEqual([
      { file: '', expected: 'e', actual: 'invalid file name' },
      { file: 'a\\b', expected: 'b', actual: 'invalid file name' },
      { file: 'provenance.json', expected: 'p', actual: 'invalid file name' },
      { file: 'sub', expected: 's', actual: 'not a regular file' },
    ]);
  });

  it('findUncoveredFiles lists files in raw dirs that have no provenance.json (m11)', () => {
    const root = tempDir();
    pinnedDir(join(root, 'ohm', '1936-01-01'));
    mkdirSync(join(root, 'stray', 'deep'), { recursive: true });
    writeFileSync(join(root, 'stray', 'deep', 'x.gz'), 'x');
    writeFileSync(join(root, 'top.txt'), 'y');
    expect(findUncoveredFiles(root)).toEqual([join(root, 'stray', 'deep', 'x.gz'), join(root, 'top.txt')]);
    expect(findUncoveredFiles(join(root, 'nope'))).toEqual([]);
  });

  it('findProvenanceDirs finds every nested dir with a provenance.json, sorted', () => {
    const root = tempDir();
    pinnedDir(join(root, 'ohm', '1936-01-01'));
    pinnedDir(join(root, 'naturalearth'));
    mkdirSync(join(root, 'empty'));
    expect(findProvenanceDirs(root)).toEqual([join(root, 'naturalearth'), join(root, 'ohm', '1936-01-01')]);
    expect(findProvenanceDirs(join(root, 'does-not-exist'))).toEqual([]);
  });

  it('the committed data/raw snapshots verify, and pin exactly the expected files', () => {
    const raw = join(ROOT, 'data', 'raw');
    const found = findProvenanceDirs(raw);
    expect(found.map((d) => d.slice(raw.length + 1).replaceAll('\\', '/'))).toEqual(['maddison', 'naturalearth', 'ohm/1936-01-01']);
    for (const dir of found) expect(verifyProvenance(dir), dir).toEqual([]);
    const keys = (dir: string) => Object.keys((JSON.parse(readFileSync(join(raw, dir, 'provenance.json'), 'utf8')) as { files: object }).files).sort();
    expect(keys('maddison')).toEqual(['mpd2023.xlsx']);
    expect(keys('ohm/1936-01-01')).toEqual(['snapshot.topo.json.gz']);
    expect(keys('naturalearth')).toEqual(['ne_10m_admin_0_aus_nam_png_sau_tgo_yem.geojson.gz', 'ne_10m_admin_1_chn_mng_omn_png_twn.geojson.gz', 'ne_10m_land.geojson.gz', 'ne_50m_lakes_min5000km2.geojson.gz']);
    expect(findUncoveredFiles(raw)).toEqual([]);
  });

  it('the committed .gz files record the sha256 of their uncompressed content (m9)', () => {
    const raw = join(ROOT, 'data', 'raw');
    for (const dir of findProvenanceDirs(raw)) {
      const files = (JSON.parse(readFileSync(join(dir, 'provenance.json'), 'utf8')) as { files: Record<string, { contentSha256?: string }> }).files;
      for (const [name, entry] of Object.entries(files).filter(([, e]) => 'contentSha256' in e)) {
        expect(entry.contentSha256, name).toBe(digest(gunzipSync(readFileSync(join(dir, name)))).sha256);
      }
    }
  });

  it('gzDigest records sha256 and bytes of the gzip and the sha256 of the content', () => {
    const content = Buffer.from('hello');
    const gz = gzipStable(content);
    expect(gzDigest(gz, content)).toEqual({ sha256: digest(gz).sha256, bytes: gz.length, contentSha256: digest(content).sha256 });
  });
});

describe('validate:data wiring', () => {
  function dataDirWithRaw(): string {
    const dataDir = tempDir();
    // Copy the real data content so only the raw provenance differs.
    for (const rel of ['sources.json', join('scenarios', '1936-01-01', 'scenario.json')]) {
      mkdirSync(join(dataDir, rel, '..'), { recursive: true });
      writeFileSync(join(dataDir, rel), readFileSync(join(ROOT, 'data', rel)));
    }
    pinnedDir(join(dataDir, 'raw', 'ohm', '1936-01-01'));
    return dataDir;
  }

  it('a data dir whose raw snapshot matches its provenance has no errors', () => {
    expect(validateDataDir(dataDirWithRaw()).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('a raw file that no longer matches its provenance is a validate:data error', () => {
    const dataDir = dataDirWithRaw();
    writeFileSync(join(dataDir, 'raw', 'ohm', '1936-01-01', 'a.bin'), Buffer.from([9]));
    const errors = validateDataDir(dataDir).filter((i) => i.severity === 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0]!.path.replaceAll('\\', '/')).toBe('raw/ohm/1936-01-01/a.bin');
    expect(errors[0]!.message).toMatch(/sha256|provenance/);
  });

  it('a provenance mismatch does not hide content errors (both are reported)', () => {
    const dataDir = dataDirWithRaw();
    writeFileSync(join(dataDir, 'raw', 'ohm', '1936-01-01', 'a.bin'), Buffer.from([9]));
    // Valid JSON with an invalid shape: only the schema check (which runs after file loading) sees it.
    writeFileSync(join(dataDir, 'sources.json'), JSON.stringify({ s1: { nope: true } }));
    const paths = validateDataDir(dataDir)
      .filter((i) => i.severity === 'error')
      .map((i) => i.path.replaceAll('\\', '/'));
    expect(paths).toContain('raw/ohm/1936-01-01/a.bin');
    expect(paths.some((p) => !p.startsWith('raw/'))).toBe(true);
  });

  it('a file under data/raw that no provenance.json covers is a validate:data error (m11)', () => {
    const dataDir = dataDirWithRaw();
    mkdirSync(join(dataDir, 'raw', 'other'));
    writeFileSync(join(dataDir, 'raw', 'other', 'x.json'), '{}');
    const errors = validateDataDir(dataDir).filter((i) => i.severity === 'error');
    expect(errors.map((e) => e.path.replaceAll('\\', '/'))).toEqual(['raw/other/x.json']);
  });

  it('each unverified license in a provenance.json is a validate:data warning, not an error', () => {
    const dataDir = dataDirWithRaw();
    const file = join(dataDir, 'raw', 'ohm', '1936-01-01', 'provenance.json');
    const prov = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    prov['unverifiedLicenses'] = [
      { ruleId: 'cc-by-4.0-no-source', licenseId: 'CC-BY-4.0', values: ['CC BY 4.0'], ways: 26, relations: ['Polska'] },
      { ruleId: 'cco-4.0-no-source', licenseId: 'unknown', values: ['CCO 4.0'], ways: 11, relations: ['Perú'] },
    ];
    writeFileSync(file, JSON.stringify(prov));
    const issues = validateDataDir(dataDir);
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
    const warnings = issues.filter((i) => i.severity === 'warning');
    expect(warnings).toHaveLength(2);
    expect(warnings[0]!.path.replaceAll('\\', '/')).toBe('raw/ohm/1936-01-01/provenance.json');
    expect(warnings[0]!.message).toMatch(/unverified license.*cc-by-4\.0-no-source.*26 way.*Polska/);
  });

  it('release mode turns each unverified license into an error; normal mode still only warns', () => {
    const dataDir = dataDirWithRaw();
    const file = join(dataDir, 'raw', 'ohm', '1936-01-01', 'provenance.json');
    const prov = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    prov['unverifiedLicenses'] = [
      { ruleId: 'cc-by-4.0-no-source', licenseId: 'CC-BY-4.0', values: ['CC BY 4.0'], ways: 26, relations: ['Polska'] },
    ];
    writeFileSync(file, JSON.stringify(prov));
    const normal = validateDataDir(dataDir);
    expect(normal.filter((i) => i.severity === 'error')).toEqual([]);
    expect(normal.filter((i) => i.severity === 'warning')).toHaveLength(1);
    const release = validateDataDir(dataDir, { release: true });
    expect(release.filter((i) => i.severity === 'warning')).toEqual([]);
    const errors = release.filter((i) => i.severity === 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0]!.message).toMatch(/unverified license.*cc-by-4\.0-no-source.*26 way.*Polska/);
  });

  it('release mode adds no errors when nothing is unverified', () => {
    const dataDir = dataDirWithRaw();
    expect(validateDataDir(dataDir, { release: true }).filter((i) => i.severity === 'error')).toEqual(validateDataDir(dataDir).filter((i) => i.severity === 'error'));
  });

  it('an unreadable provenance.json is a validate:data error, not a crash', () => {
    const dataDir = dataDirWithRaw();
    writeFileSync(join(dataDir, 'raw', 'ohm', '1936-01-01', 'provenance.json'), '{ nope');
    const errors = validateDataDir(dataDir).filter((i) => i.severity === 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0]!.path.replaceAll('\\', '/')).toBe('raw/ohm/1936-01-01/provenance.json');
  });
});

describe('gzipStable', () => {
  const payload = Buffer.from(stableStringify({ b: [3, 2, 1], a: { y: 'x', x: null } }));

  it('gives identical bytes twice', () => {
    expect(gzipStable(payload).equals(gzipStable(payload))).toBe(true);
  });

  it('round-trips through gunzip', () => {
    expect(gunzipSync(gzipStable(payload)).equals(payload)).toBe(true);
  });

  it('writes a normalised header: mtime 0, no flags (no file name), fixed OS byte', () => {
    const gz = gzipStable(payload);
    expect([gz[0], gz[1], gz[2]]).toEqual([0x1f, 0x8b, 8]);
    expect(gz[3]).toBe(0);
    expect(gz.readUInt32LE(4)).toBe(0);
    expect(gz[9]).toBe(GZIP_OS_BYTE);
  });

  it('normalises a header written with a different mtime and OS byte to the same bytes', () => {
    const foreign = Buffer.from(gzipSync(payload, { level: 9 }));
    foreign.writeUInt32LE(1_700_000_000, 4);
    foreign[9] = 0x0b; // NTFS/Windows
    expect(normalizeGzipHeader(foreign).equals(gzipStable(payload))).toBe(true);
  });

  it('refuses a gzip header that carries optional fields', () => {
    const named = Buffer.from(gzipSync(payload));
    named[3] = 0x08; // FNAME
    expect(() => normalizeGzipHeader(named)).toThrow(/flags/);
  });
});

describe('stableStringify', () => {
  it('sorts object keys recursively and keeps array order', () => {
    expect(stableStringify({ b: 1, a: [{ d: 1, c: 2 }, 3] })).toBe('{"a":[{"c":2,"d":1},3],"b":1}');
  });

  it('is independent of insertion order', () => {
    expect(stableStringify({ x: 1, y: { p: 1, q: 2 } })).toBe(stableStringify({ y: { q: 2, p: 1 }, x: 1 }));
  });
});
