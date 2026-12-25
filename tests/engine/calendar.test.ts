import { addDays, dayOfWeek, daysBetween, isFirstOfMonth, parseIsoDate } from '../../src/engine/core/calendar';

describe('addDays', () => {
  it.each([
    ['1936-02-28', 1, '1936-02-29'],
    ['1936-02-29', 1, '1936-03-01'],
    ['1937-02-28', 1, '1937-03-01'],
    ['1936-12-31', 1, '1937-01-01'],
    ['1936-01-01', 366, '1937-01-01'],
    ['1937-01-01', -1, '1936-12-31'],
    ['1936-03-15', 0, '1936-03-15'],
  ])('%s + %i = %s', (date, days, expected) => {
    expect(addDays(date, days)).toBe(expected);
  });

  it('matches n single-day steps for n = 0..800', () => {
    let stepped = '1936-01-01';
    for (let n = 0; n <= 800; n++) {
      expect(addDays('1936-01-01', n)).toBe(stepped);
      stepped = addDays(stepped, 1);
    }
  });

  it('throws on a non-integer number of days', () => {
    expect(() => addDays('1936-01-01', 0.5)).toThrow();
    expect(() => addDays('1936-01-01', Number.NaN)).toThrow();
  });
});

it('dayOfWeek counts from Monday = 0', () => {
  expect(dayOfWeek('1936-01-01')).toBe(2);
  expect(dayOfWeek('1936-01-06')).toBe(0);
  expect(dayOfWeek('1936-01-05')).toBe(6);
  expect(dayOfWeek('1969-12-31')).toBe(2);
});

it('isFirstOfMonth', () => {
  expect(isFirstOfMonth('1936-03-01')).toBe(true);
  expect(isFirstOfMonth('1936-03-02')).toBe(false);
  expect(isFirstOfMonth('1936-02-29')).toBe(false);
});

it('daysBetween is signed b - a', () => {
  expect(daysBetween('1936-01-01', '1940-01-01')).toBe(1461);
  expect(daysBetween('1940-01-01', '1936-01-01')).toBe(-1461);
});

describe('parseIsoDate', () => {
  it('returns the parts of a valid date', () => {
    expect(parseIsoDate('1936-02-29')).toEqual({ y: 1936, m: 2, d: 29 });
  });

  it.each(['1936-02-30', '1937-02-29', '1900-02-29', '1936-13-01', '1936-00-10', '1936-04-31', '1936-01-00', '1936-1-1', '1936-01-01T00:00', ''])(
    'throws on %j',
    (bad) => {
      expect(() => parseIsoDate(bad)).toThrow();
    },
  );
});
