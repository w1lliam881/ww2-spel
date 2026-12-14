import { resolve } from 'node:path';

/** Repository root, derived from this file's location so it never depends on the cwd. */
export const ROOT = resolve(import.meta.dirname, '../..');
