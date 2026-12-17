import { normalizeForSearch, searchPolities } from '../../../src/ui/select/searchPolities';
import { realPolity } from '../realData';
import { minimalBundle, pol } from '../../content/fixtures/minimalBundle';
import type { PolityData } from '../../../src/content/schema';

const real = ['IRN', 'SIA', 'POL', 'CUR', 'DEN', 'GER'].map(realPolity);

describe('normalizeForSearch', () => {
  it('lower-cases and strips combining marks', () => {
    expect(normalizeForSearch('Curaçao')).toBe('curacao');
    expect(normalizeForSearch('  ŁÓDŹ ')).toBe('łodz');
  });
});

describe('searchPolities', () => {
  it('finds Iran by its alias "persia"', () => {
    expect(searchPolities(real, 'persia', 'en').map((p) => p.id)).toEqual(['IRN']);
  });

  it('finds Thailand (Siam in 1936) by "SIAM"', () => {
    expect(searchPolities(real, 'SIAM', 'en').map((p) => p.id)).toEqual(['SIA']);
    expect(searchPolities(real, 'thailand', 'en').map((p) => p.id)).toEqual(['SIA']);
  });

  it('finds Poland by an alias "polska"', () => {
    // The committed POL.json has no "Polska" alias (see the Task 12 report), so the alias match is
    // tested on a copy carrying one; data is not changed to fit the test.
    const poland: PolityData = { ...realPolity('POL'), aliases: ['Polska'] };
    expect(searchPolities([...real.filter((p) => p.id !== 'POL'), poland], 'polska', 'en').map((p) => p.id)).toEqual(['POL']);
  });

  it('finds "Curaçao" by "curacao"', () => {
    expect(searchPolities(real, 'curacao', 'en').map((p) => p.id)).toEqual(['CUR']);
  });

  it('matches the official name', () => {
    expect(searchPolities(real, 'polish republic', 'en').map((p) => p.id)).toEqual(['POL']);
  });

  it('returns every polity, sorted by localized name, for an empty or blank query', () => {
    const names = (ps: PolityData[]) => ps.map((p) => p.name.en);
    const sorted = [...real].sort((a, b) => a.name.en.localeCompare(b.name.en, 'en'));
    expect(names(searchPolities(real, '', 'en'))).toEqual(names(sorted));
    expect(names(searchPolities(real, '   ', 'en'))).toEqual(names(sorted));
  });

  it('sorts by the name in the requested language and does not mutate its input', () => {
    const b = minimalBundle();
    pol(b, 'AAA').name = { en: 'Zed', sv: 'Alfa' };
    pol(b, 'BBB').name = { en: 'Beta', sv: 'Beta' };
    const input = Object.values(b.polities);
    const before = input.map((p) => p.id);
    expect(searchPolities(input, '', 'sv').map((p) => p.id)).toEqual(['AAA', 'BBB', 'CCC']);
    expect(searchPolities(input, '', 'en').map((p) => p.id)).toEqual(['BBB', 'CCC', 'AAA']);
    expect(input.map((p) => p.id)).toEqual(before);
  });

  it('returns nothing when no name matches', () => {
    expect(searchPolities(real, 'atlantis', 'en')).toEqual([]);
  });
});
