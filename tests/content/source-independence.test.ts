import { describe, expect, it } from 'vitest';
import type { Source } from '../../src/content/schema';
import { independentSourceCount, sourceGroup } from '../../src/content/validate/facts';

const src = (id: string, kind: Source['kind'], publisher?: string): Source => ({
  id,
  title: id,
  kind,
  redistributed: false,
  ...(publisher ? { publisher } : {}),
});

const wsA = src('ws-russia', 'reference', 'WorldStatesmen.org');
const wsB = src('ws-tuva', 'reference', 'WorldStatesmen.org');
const ru = src('rulers-rulr', 'reference', 'Rulers.org');
const wd = src('wikidata', 'wikimedia');
const wp = src('wp-tuva', 'wikimedia', 'Wikipedia');
const ohm = src('openhistoricalmap', 'dataset');
const ne = src('natural-earth', 'dataset');

describe('independentSourceCount (ruling R46: publisher groups)', () => {
  it('counts two pages of one publisher as one source', () => {
    expect(independentSourceCount([wsA, wsB])).toBe(1);
  });
  it('counts WorldStatesmen and Rulers.org as one group (shared lineage)', () => {
    expect(independentSourceCount([wsA, ru])).toBe(1);
    expect(sourceGroup(wsA)).toBe(sourceGroup(ru));
  });
  it('counts all Wikimedia sources as one group', () => {
    expect(independentSourceCount([wd, wp])).toBe(1);
  });
  it('counts Wikimedia plus WorldStatesmen/Rulers.org as two', () => {
    expect(independentSourceCount([wd, wsA, ru])).toBe(2);
  });
  it('counts sources without a publisher by id', () => {
    expect(independentSourceCount([ohm, ne, wd])).toBe(3);
    expect(independentSourceCount([ohm, ohm])).toBe(1);
  });
});
