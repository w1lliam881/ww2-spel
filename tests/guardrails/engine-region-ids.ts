import { scanFiles, scanSource, type FileViolation, type Rule, type Violation } from './scan';
import { join } from 'node:path';
import { ROOT } from './root';

/** Region ids must never be derived from polity ids (many regions per polity, occupation). */
export const REGION_ID_RULES: readonly Rule[] = [
  { name: 'template region id', pattern: /`R_\$\{/ },
  { name: 'concatenated region id', pattern: /(['"])R_\1\s*\+/ },
];

export const findRegionIdViolations = (source: string): Violation[] => scanSource(source, REGION_ID_RULES);

export const scanEngineForRegionIds = (dir: string = join(ROOT, 'src/engine')): FileViolation[] =>
  scanFiles(dir, /\.tsx?$/, REGION_ID_RULES);
