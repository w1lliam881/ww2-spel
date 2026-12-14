import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './root';
import { checkDependencyLicenses, type PackageLock } from '../../tools/check-dep-licenses';

const readLock = (): PackageLock =>
  JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8')) as PackageLock;

it('flags a GPL production dependency', () => {
  const lock = { packages: { 'node_modules/x': { version: '1.0.0', license: 'GPL-3.0' } } };
  expect(checkDependencyLicenses(lock).violations).toEqual([
    { name: 'x', version: '1.0.0', license: 'GPL-3.0' },
  ]);
});

it('ignores GPL in dev dependencies but reports it', () => {
  const lock = {
    packages: { 'node_modules/y': { version: '2.0.0', license: 'GPL-3.0', dev: true } },
  };
  const result = checkDependencyLicenses(lock);
  expect(result.violations).toEqual([]);
  expect(result.devReport).toEqual([{ name: 'y', version: '2.0.0', license: 'GPL-3.0' }]);
});

it('accepts allow-listed production licenses and SPDX OR expressions', () => {
  const lock = {
    packages: {
      '': { name: 'root', version: '0.0.0' },
      'node_modules/a': { version: '1.0.0', license: 'MIT' },
      'node_modules/b': { version: '1.0.0', license: '(MIT OR GPL-3.0)' },
      'node_modules/@s/c': { version: '1.0.0', license: 'Apache-2.0' },
    },
  };
  expect(checkDependencyLicenses(lock).violations).toEqual([]);
});

it('flags a missing license on a production dependency, using the nested package name', () => {
  const lock = { packages: { 'node_modules/a/node_modules/@s/z': { version: '3.0.0' } } };
  expect(checkDependencyLicenses(lock).violations).toEqual([
    { name: '@s/z', version: '3.0.0', license: 'UNKNOWN' },
  ]);
});

it('treats devOptional and peer entries as production (fail-safe)', () => {
  const lock = {
    packages: {
      'node_modules/d': { version: '1.0.0', license: 'GPL-3.0', devOptional: true },
      'node_modules/p': { version: '1.0.0', license: 'GPL-3.0', peer: true },
    },
  };
  const result = checkDependencyLicenses(lock);
  expect(result.violations.map((v) => v.name)).toEqual(['d', 'p']);
  expect(result.devReport).toEqual([]);
});

it('current lockfile has no production violations', () => {
  expect(checkDependencyLicenses(readLock()).violations).toEqual([]);
});
