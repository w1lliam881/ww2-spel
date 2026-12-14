import { join } from 'node:path';
import { ROOT } from './root';
import { scanFiles, scanSource, type FileViolation, type Rule, type Violation } from './scan';

/**
 * Region ids must never be derived from polity ids (many regions per polity, occupation).
 * Regex limits: forms such as `['R', p].join('_')`, `'R' + '_' + p` or split literals are not detectable here.
 */
export const REGION_ID_RULES: readonly Rule[] = [
  { name: 'template region id', pattern: /R_\$\{/ },
  { name: 'concatenated region id', pattern: /(['"`])R_\1\s*(?:\+|\.concat\b)/ },
];

export const findRegionIdViolations = (source: string): Violation[] => scanSource(source, REGION_ID_RULES);

export const scanEngineForRegionIds = (dir: string = join(ROOT, 'src/engine')): FileViolation[] =>
  scanFiles(dir, /\.tsx?$/, REGION_ID_RULES);
