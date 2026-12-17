// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isValidOn, parseOhmDate } from '../../tools/map-pipeline/ohm/dates';

const DAY = '1936-01-01';

describe('isValidOn', () => {
  it('a full-precision range around the day is valid and unambiguous', () => {
    expect(isValidOn({ start_date: '1932-03-01', end_date: '1945-08-18' }, DAY)).toEqual({ valid: true, ambiguous: false });
  });

  it('a year-only start touching the day is valid but ambiguous', () => {
    expect(isValidOn({ start_date: '1936' }, DAY)).toEqual({ valid: true, ambiguous: true });
  });

  it('end_date is exclusive: ending on the day is invalid', () => {
    expect(isValidOn({ start_date: '1920', end_date: '1936-01-01' }, DAY).valid).toBe(false);
  });

  it('a missing start_date is invalid', () => {
    expect(isValidOn({ end_date: '1940' }, DAY).valid).toBe(false);
  });

  it('a missing end_date means still valid', () => {
    expect(isValidOn({ start_date: '1918-11-11' }, DAY)).toEqual({ valid: true, ambiguous: false });
  });

  it('starting on the day itself is valid', () => {
    expect(isValidOn({ start_date: '1936-01-01' }, DAY)).toEqual({ valid: true, ambiguous: false });
  });

  it('a start after the day is invalid, also when month-only', () => {
    expect(isValidOn({ start_date: '1936-01-02' }, DAY).valid).toBe(false);
    expect(isValidOn({ start_date: '1936-02' }, DAY)).toEqual({ valid: false, ambiguous: false });
  });

  it('a month-only start touching the day is ambiguous', () => {
    expect(isValidOn({ start_date: '1936-01' }, DAY)).toEqual({ valid: true, ambiguous: true });
  });

  it('a year-only end touching the day is included as ambiguous', () => {
    expect(isValidOn({ start_date: '1920', end_date: '1936' }, DAY)).toEqual({ valid: true, ambiguous: true });
  });

  it('an imprecise end that does not touch the day is decided normally', () => {
    expect(isValidOn({ start_date: '1920', end_date: '1935' }, DAY).valid).toBe(false);
    expect(isValidOn({ start_date: '1920', end_date: '1936-02' }, DAY)).toEqual({ valid: true, ambiguous: false });
  });

  it('an unparseable date is invalid', () => {
    expect(isValidOn({ start_date: 'circa 1920' }, DAY).valid).toBe(false);
    expect(isValidOn({ start_date: '1920', end_date: 'unknown' }, DAY).valid).toBe(false);
  });

  it('an impossible day (30 February, 31 April) is unparseable, so invalid', () => {
    expect(isValidOn({ start_date: '1920', end_date: '1936-02-30' }, DAY)).toEqual({ valid: false, ambiguous: false });
    expect(isValidOn({ start_date: '1920-04-31' }, DAY).valid).toBe(false);
  });

  it('a year must have four digits', () => {
    expect(isValidOn({ start_date: '936' }, DAY).valid).toBe(false);
  });

  it('surrounding whitespace is trimmed', () => {
    expect(isValidOn({ start_date: ' 1932-03-01 ', end_date: '1945-08-18\t' }, DAY)).toEqual({ valid: true, ambiguous: false });
  });

  it('an EDTF qualified date (~ ? %) is decided on its base date and is always ambiguous', () => {
    expect(isValidOn({ start_date: '~1920' }, DAY)).toEqual({ valid: true, ambiguous: true });
    expect(isValidOn({ start_date: '1920?', end_date: '1950-05~' }, DAY)).toEqual({ valid: true, ambiguous: true });
    expect(isValidOn({ start_date: '1930', end_date: '1936-01-01%' }, DAY)).toEqual({ valid: true, ambiguous: true });
    expect(isValidOn({ start_date: '~1950' }, DAY)).toEqual({ valid: false, ambiguous: false });
  });

  it('EDTF forms without a single base date (.., [..], {..}, intervals) are included as ambiguous', () => {
    for (const start_date of ['..1920', '[1920,1921]', '{1920..1925}', '1920/1925', '19XX']) {
      expect(isValidOn({ start_date }, DAY), start_date).toEqual({ valid: true, ambiguous: true });
    }
    expect(isValidOn({ start_date: '1920', end_date: '1940..' }, DAY)).toEqual({ valid: true, ambiguous: true });
  });

  it('negative (BCE) years compare correctly', () => {
    expect(isValidOn({ start_date: '-0500', end_date: '-0499' }, '-0500-06-01').valid).toBe(true);
    expect(isValidOn({ start_date: '-0500' }, DAY).valid).toBe(true);
  });

  it('rejects a target day that is not a full, real YYYY-MM-DD date', () => {
    expect(() => isValidOn({ start_date: '1920' }, '1936')).toThrow();
    expect(() => isValidOn({ start_date: '1920' }, '1936-02-30')).toThrow();
  });
});

describe('parseOhmDate', () => {
  it('parses year, month and day precision', () => {
    expect(parseOhmDate('1936')).toMatchObject({ precise: false });
    expect(parseOhmDate('1936-05')).toMatchObject({ precise: false });
    expect(parseOhmDate('1936-05-07')).toMatchObject({ precise: true });
  });

  it('rejects malformed dates and impossible months/days', () => {
    for (const s of ['', '1936-13', '1936-02-32', '1936-02-30', '1935-02-29', '1900-02-29', '1936-04-31', '1936-1-1', '1936-01-01T00:00', '~1936', '936', '36']) {
      expect(parseOhmDate(s), s).toBeNull();
    }
  });

  it('knows leap years, including centuries and BCE years', () => {
    for (const s of ['1936-02-29', '2000-02-29', '-0004-02-29', '0000-02-29']) expect(parseOhmDate(s), s).not.toBeNull();
  });

  it('trims surrounding whitespace', () => {
    expect(parseOhmDate(' 1936-05-07 ')).toMatchObject({ precise: true });
  });
});
